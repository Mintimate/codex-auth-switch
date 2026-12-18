//! 公开价格文档的兼容层。只下载固定 URL，不携带账号凭据或本地用量。
//! Markdown 结构不是稳定 API；解析失败保留上次价格，不猜测价格或模型别名。
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs::File, io::Read, path::Path, time::Duration};

const DOCUMENT_URL: &str = "https://developers.openai.com/api/docs/pricing.md";
pub const SOURCE_URL: &str = "https://developers.openai.com/api/docs/pricing";
const CACHE_FILE: &str = "model-prices.v1.json";
const MAX_BYTES: usize = 2 * 1024 * 1024;
static PRICE_GATE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelPrice {
    model: String,
    input: f64,
    cached_input: Option<f64>,
    cache_write: Option<f64>,
    output: f64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PriceSnapshot {
    updated_at: u64,
    prices: Vec<ModelPrice>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelPrices {
    #[serde(flatten)]
    snapshot: PriceSnapshot,
    source_url: &'static str,
    source: &'static str,
    warning: Option<&'static str>,
}

fn valid_rate(rate: f64) -> bool {
    rate.is_finite() && (0.0..1_000_000.0).contains(&rate)
}

fn valid_price(price: &ModelPrice) -> bool {
    !price.model.is_empty()
        && price.model.len() <= 128
        && price
            .model
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
        && valid_rate(price.input)
        && price.input > 0.0
        && valid_rate(price.output)
        && price.output > 0.0
        && price
            .cached_input
            .is_none_or(|rate| valid_rate(rate) && rate <= price.input)
        && price.cache_write.is_none_or(valid_rate)
}

fn decode_snapshot(bytes: &[u8]) -> Option<PriceSnapshot> {
    let snapshot: PriceSnapshot = serde_json::from_slice(bytes).ok()?;
    let now = chrono::Utc::now().timestamp().max(0) as u64;
    let mut models = std::collections::HashSet::new();
    (snapshot.updated_at > 0
        && snapshot.updated_at <= now.saturating_add(300)
        && !snapshot.prices.is_empty()
        && snapshot.prices.len() <= 1000
        && snapshot
            .prices
            .iter()
            .all(|price| valid_price(price) && models.insert(&price.model)))
    .then_some(snapshot)
}

fn read_snapshot(path: &Path) -> Option<PriceSnapshot> {
    let mut bytes = Vec::new();
    File::open(path)
        .ok()?
        .take(MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() <= MAX_BYTES)
        .then(|| decode_snapshot(&bytes))
        .flatten()
}

fn dollars(cell: &str) -> Result<Option<f64>, ()> {
    if cell == "-" {
        return Ok(None);
    }
    let rate = cell
        .strip_prefix('$')
        .ok_or(())?
        .parse::<f64>()
        .map_err(|_| ())?;
    valid_rate(rate).then_some(Some(rate)).ok_or(())
}

#[derive(Clone, Copy)]
enum PriceTable {
    LegacyText,
    ContextText,
    Text,
    LegacyCodex,
    Codex,
}

// 仅读取 Standard 文本表及 Standard 的 Codex 分类。
fn parse_prices(markdown: &str) -> Result<Vec<ModelPrice>, ()> {
    let mut prices = BTreeMap::new();
    let mut standard_label = false;
    let mut heading = "";
    let mut table = None;
    let mut primary_count = 0;
    for line in markdown.lines().map(str::trim) {
        if !line.starts_with('|') {
            if !line.is_empty() {
                heading = if standard_label { line } else { "" };
                standard_label = line == "Standard";
                table = None;
            }
            continue;
        }
        standard_label = false;
        let primary = heading == "### Standard pricing data";
        let cells: Vec<_> = line.trim_matches('|').split('|').map(str::trim).collect();
        let header = match cells.as_slice() {
            ["Model", "Short context input", "Short context cached input", "Short context cache writes", "Short context output", "Long context input", "Long context cached input", "Long context cache writes", "Long context output"]
                if primary =>
            {
                Some(PriceTable::LegacyText)
            }
            ["Model", "Short context input", "Short context output", "Short context cached input", "Short context 30m write", "Short context 12h write", "Long context input", "Long context output", "Long context cached input", "Long context 30m write", "Long context 12h write"]
                if primary =>
            {
                Some(PriceTable::ContextText)
            }
            ["Model", "Input", "Output", "Cached input"] if primary => Some(PriceTable::Text),
            ["Category", "Model", "Input", "Cached input", "Output"]
                if heading == "### Grouped Pricing Table data" =>
            {
                Some(PriceTable::LegacyCodex)
            }
            ["Category", "Model", "Input", "Output", "Cached input", "30m write", "12h write"]
                if heading == "### Grouped Pricing Table data" =>
            {
                Some(PriceTable::Codex)
            }
            _ => None,
        };
        if header.is_some() {
            table = header;
            continue;
        }
        if cells.first().is_some_and(|cell| cell.starts_with("---")) {
            continue;
        }
        let (model, input, cached, write, output) = match (table, cells.as_slice()) {
            (Some(PriceTable::LegacyText), [model, input, cached, write, output, _, _, _, _]) => {
                (model, input, cached, *write, output)
            }
            (
                Some(PriceTable::ContextText),
                [model, input, output, cached, write, _, _, _, _, _, _],
            ) => (model, input, cached, *write, output),
            (Some(PriceTable::Text), [model, input, output, cached])
            | (Some(PriceTable::LegacyCodex), ["Codex", model, input, cached, output]) => {
                (model, input, cached, "-", output)
            }
            (Some(PriceTable::Codex), ["Codex", model, input, output, cached, write, _]) => {
                (model, input, cached, *write, output)
            }
            (Some(PriceTable::LegacyCodex | PriceTable::Codex), ["Codex", ..]) => return Err(()),
            _ if primary => return Err(()),
            _ => continue,
        };
        let model = if primary {
            primary_count += 1;
            model.split(" (").next().ok_or(())?
        } else {
            model
        };
        let price = ModelPrice {
            model: model.to_string(),
            input: dollars(input)?.ok_or(())?,
            cached_input: dollars(cached)?,
            cache_write: dollars(write)?,
            output: dollars(output)?.ok_or(())?,
        };
        if !valid_price(&price) || prices.insert(price.model.clone(), price).is_some() {
            return Err(());
        }
    }
    if primary_count < 5 || prices.len() > 1000 {
        return Err(());
    }
    Ok(prices.into_values().collect())
}

async fn fetch_snapshot() -> Result<PriceSnapshot, ()> {
    let client =
        crate::proxy::cached_client("codex-auth-switch-pricing", Duration::from_secs(20), || {
            "无法初始化价格查询".to_string()
        })
        .map_err(|_| ())?;
    let mut response = client
        .get(DOCUMENT_URL)
        .send()
        .await
        .map_err(|_| ())?
        .error_for_status()
        .map_err(|_| ())?;
    if response.url().scheme() != "https"
        || response.url().host_str() != Some("developers.openai.com")
        || response
            .content_length()
            .is_some_and(|size| size > MAX_BYTES as u64)
    {
        return Err(());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| ())? {
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err(());
        }
        bytes.extend_from_slice(&chunk);
    }
    let prices = parse_prices(std::str::from_utf8(&bytes).map_err(|_| ())?)?;
    Ok(PriceSnapshot {
        updated_at: chrono::Utc::now().timestamp().max(0) as u64,
        prices,
    })
}

pub async fn get_prices(app_data: &Path, refresh: bool) -> Result<ModelPrices, String> {
    let _guard = PRICE_GATE.lock().await;
    let path = app_data.join(CACHE_FILE);
    let bundled = decode_snapshot(include_bytes!("../../src/pricing-snapshot.json"));
    let (snapshot, source) = match (read_snapshot(&path), bundled) {
        (Some(cached), Some(bundled)) if cached.updated_at < bundled.updated_at => {
            (bundled, "bundled")
        }
        (Some(cached), _) => (cached, "cache"),
        (None, Some(bundled)) => (bundled, "bundled"),
        (None, None) => return Err("无法读取模型价格".to_string()),
    };
    let mut result = ModelPrices {
        snapshot,
        source_url: SOURCE_URL,
        source,
        warning: None,
    };
    if refresh {
        match fetch_snapshot().await {
            Ok(snapshot) => {
                let bytes =
                    serde_json::to_vec(&snapshot).map_err(|_| "无法保存模型价格".to_string())?;
                if crate::storage::atomic_write(&path, &bytes).is_err() {
                    result.warning = Some("cacheWriteFailed");
                }
                result.snapshot = snapshot;
                result.source = "live";
            }
            Err(()) => result.warning = Some("fetchFailed"),
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    // 独立运行：cargo test pricing::tests::refreshes_public_prices -- --ignored
    #[test]
    #[ignore = "requires access to the public OpenAI pricing document"]
    fn refreshes_public_prices() {
        let root = tempfile::tempdir().unwrap();
        crate::proxy::init(root.path().to_path_buf());
        tauri::async_runtime::block_on(async {
            let fetched = get_prices(root.path(), true).await.unwrap();
            assert_eq!(fetched.source, "live");
            assert!(fetched.warning.is_none());
            for model in ["gpt-6.3-astra", "gpt-5.3-codex"] {
                assert!(fetched
                    .snapshot
                    .prices
                    .iter()
                    .any(|price| price.model == model));
            }
            let cached = get_prices(root.path(), false).await.unwrap();
            assert_eq!(cached.source, "cache");
            assert_eq!(cached.snapshot.updated_at, fetched.snapshot.updated_at);
            assert_eq!(cached.snapshot.prices.len(), fetched.snapshot.prices.len());
        });
    }

    #[test]
    fn parses_standard_prices_without_overwriting_with_fast_or_multimodal() {
        let markdown = include_str!("../tests/fixtures/pricing.md");
        let prices = parse_prices(markdown).unwrap();
        let astra = prices.iter().find(|p| p.model == "gpt-6-astra").unwrap();
        assert_eq!(
            (
                astra.input,
                astra.cached_input,
                astra.cache_write,
                astra.output
            ),
            (10.0, Some(1.0), Some(12.5), 50.0)
        );
        assert_eq!(
            prices
                .iter()
                .find(|p| p.model == "gpt-5.3-codex")
                .unwrap()
                .input,
            1.75
        );
        assert!(prices.iter().any(|p| p.model == "gpt-5.5"));
        assert!(!prices.iter().any(|p| p.model == "image-model"));
        assert!(parse_prices(&markdown.replace("$10.00", "$NaN")).is_err());
        assert!(parse_prices(&markdown.replace("Short context input", "New column")).is_err());
        assert!(parse_prices("<html>service unavailable</html>").is_err());
    }

    #[test]
    fn parses_current_standard_short_context_and_flat_prices() {
        let markdown = include_str!("../tests/fixtures/pricing-current.md");
        let prices = parse_prices(markdown).unwrap();
        let rates = |model| {
            let price = prices.iter().find(|price| price.model == model).unwrap();
            (
                price.input,
                price.cached_input,
                price.cache_write,
                price.output,
            )
        };
        assert_eq!(rates("gpt-6.3-astra"), (8.0, Some(0.4), Some(10.0), 40.0));
        assert_eq!(rates("gpt-6.2-astra"), (8.0, Some(0.4), Some(10.0), 40.0));
        assert_eq!(rates("gpt-6.2-sol"), (2.0, Some(0.1), Some(2.5), 10.0));
        assert_eq!(rates("gpt-5.5"), (5.0, Some(0.5), None, 30.0));
        assert_eq!(rates("gpt-5.4-mini"), (0.75, Some(0.075), None, 4.5));
        assert_eq!(rates("gpt-5.2-pro"), (21.0, None, None, 168.0));
        assert_eq!(rates("gpt-5.3-codex"), (1.75, Some(0.175), None, 14.0));
        assert_eq!(prices.len(), 8);

        assert!(parse_prices(&markdown.replace("Short context 30m write", "New column")).is_err());
        assert!(parse_prices(&markdown.replace("$0.75 | $4.50", "$0.75 | bad")).is_err());
    }

    #[test]
    fn validates_bundled_and_cached_prices() {
        let bytes = include_bytes!("../../src/pricing-snapshot.json");
        assert!(decode_snapshot(bytes).unwrap().prices.len() > 5);
        assert!(decode_snapshot(b"{}").is_none());
        let mut snapshot: PriceSnapshot = serde_json::from_slice(bytes).unwrap();
        snapshot.prices[0].input = -1.0;
        assert!(decode_snapshot(&serde_json::to_vec(&snapshot).unwrap()).is_none());
    }

    #[test]
    fn offline_load_uses_valid_cache_and_recovers_from_corruption() {
        tauri::async_runtime::block_on(async {
            let root = tempfile::tempdir().unwrap();
            let bundled = get_prices(root.path(), false).await.unwrap();
            assert_eq!(bundled.source, "bundled");
            let path = root.path().join(CACHE_FILE);
            std::fs::write(&path, serde_json::to_vec(&bundled.snapshot).unwrap()).unwrap();
            assert_eq!(
                get_prices(root.path(), false).await.unwrap().source,
                "cache"
            );
            std::fs::write(&path, "broken cache").unwrap();
            assert_eq!(
                get_prices(root.path(), false).await.unwrap().source,
                "bundled"
            );
        });
    }

    #[test]
    fn offline_load_prefers_newer_prices() {
        tauri::async_runtime::block_on(async {
            let root = tempfile::tempdir().unwrap();
            let path = root.path().join(CACHE_FILE);
            let bundled = get_prices(root.path(), false).await.unwrap().snapshot;
            let new_models = ["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol"];
            let mut cached = bundled.clone();
            cached.updated_at -= 1;
            cached
                .prices
                .retain(|price| !new_models.contains(&price.model.as_str()));
            std::fs::write(&path, serde_json::to_vec(&cached).unwrap()).unwrap();

            let updated = get_prices(root.path(), false).await.unwrap();
            assert_eq!(updated.source, "bundled");
            for model in new_models {
                assert!(updated
                    .snapshot
                    .prices
                    .iter()
                    .any(|price| price.model == model));
            }

            cached = bundled;
            cached.updated_at += 1;
            std::fs::write(&path, serde_json::to_vec(&cached).unwrap()).unwrap();
            let updated = get_prices(root.path(), false).await.unwrap();
            assert_eq!(updated.source, "cache");
            assert_eq!(updated.snapshot.updated_at, cached.updated_at);
        });
    }
}
