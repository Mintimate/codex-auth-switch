use crate::diagnostic_log::{Operation, Outcome, Trace};
use crate::proxy;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use reqwest::StatusCode;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    env,
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{LazyLock, Mutex},
    time::{Duration, Instant},
};
use tokio::{
    io::{AsyncBufRead, AsyncBufReadExt, AsyncWrite, AsyncWriteExt, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
    time::timeout,
};

const AUTH_STATUS_ID: u64 = 4;
const MAX_REFRESH_LEAD_SECONDS: i64 = 24 * 60 * 60;
const QUERY_TIMEOUT: Duration = Duration::from_secs(30);
const RENEWAL_COOLDOWN: Duration = Duration::from_secs(30 * 60);

// 仅限制额外的强制续期。不同工作区成员、重新登录和已轮换的会话互不阻塞。
// 进程内只保留访问凭据的摘要和尝试时间，不写入日志或账号库。
#[derive(Default)]
struct RenewalAttempts(Mutex<HashMap<[u8; 32], Instant>>);

impl RenewalAttempts {
    fn reserve(&self, auth: &Value, now: Instant) -> bool {
        let Some(token) = auth.pointer("/tokens/access_token").and_then(Value::as_str) else {
            return false;
        };
        let key = Sha256::digest(token.as_bytes()).into();
        let mut attempts = self.0.lock().unwrap_or_else(|error| error.into_inner());
        attempts.retain(|_, started| now.saturating_duration_since(*started) < RENEWAL_COOLDOWN);
        // 先登记，确保 RPC 超时、CLI 不支持及未轮换时也不会反复发起请求。
        if let std::collections::hash_map::Entry::Vacant(entry) = attempts.entry(key) {
            entry.insert(now);
            true
        } else {
            false
        }
    }
}

static RENEWAL_ATTEMPTS: LazyLock<RenewalAttempts> = LazyLock::new(RenewalAttempts::default);

// 到期时间仅用于刷新调度，身份验证由服务端完成。
fn refresh_deadline(auth: &Value) -> Option<i64> {
    let tokens = auth.get("tokens")?;
    if tokens.get("refresh_token")?.as_str()?.trim().is_empty() {
        return None;
    }
    let token = tokens.get("access_token")?.as_str()?;
    let mut parts = token.split('.');
    let (header, payload, signature) = (parts.next()?, parts.next()?, parts.next()?);
    if header.is_empty() || signature.is_empty() || parts.next().is_some() {
        return None;
    }
    let claims: Value = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(payload).ok()?).ok()?;
    let exp = claims.get("exp")?.as_i64()?;
    // 长期凭据最多提前一天，短期凭据仅在最后 10% 的有效期内续期。
    // 缺少签发时间时只在过期后尝试，避免每次查询都轮换短期凭据。
    let lead = match claims.get("iat") {
        Some(iat) => {
            let lifetime = exp.checked_sub(iat.as_i64()?)?;
            if lifetime <= 0 {
                return None;
            }
            (lifetime / 10).min(MAX_REFRESH_LEAD_SECONDS)
        }
        None => 0,
    };
    exp.checked_sub(lead)
}

fn auth_status_request() -> Value {
    json!({"method":"getAuthStatus","id":AUTH_STATUS_ID,"params":{"includeToken":false,"refreshToken":true}})
}

fn needs_force(original: &Value, current: &Value, now: i64) -> bool {
    original.get("tokens") == current.get("tokens")
        && refresh_deadline(current).is_some_and(|t| t <= now)
}

#[derive(Debug)]
pub enum AppServerError {
    Unavailable,
    QueryFailed,
    RateLimited,
    Timeout,
}

#[derive(Debug)]
pub struct AccountSnapshot {
    pub plan_type: Option<String>,
    pub rate_limits: RateLimitsResponse,
    pub usage: Option<AccountUsage>,
}

// 凭据轮换与额度 RPC 的成败无关，不能让错误分支丢掉临时目录里的新凭据。
pub struct AccountQueryOutcome {
    pub result: Result<AccountSnapshot, AppServerError>,
    pub refreshed_auth: Option<Value>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimitWindow {
    pub used_percent: f64,
    pub window_duration_mins: Option<u64>,
    pub resets_at: Option<u64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimitSnapshot {
    pub limit_id: Option<String>,
    pub limit_name: Option<String>,
    pub primary: Option<RateLimitWindow>,
    pub secondary: Option<RateLimitWindow>,
    pub plan_type: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimitResetCredit {
    pub status: String,
    pub expires_at: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimitResetCredits {
    pub available_count: u64,
    pub credits: Option<Vec<RateLimitResetCredit>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimitsResponse {
    pub rate_limits: RateLimitSnapshot,
    pub rate_limits_by_limit_id: Option<HashMap<String, RateLimitSnapshot>>,
    pub rate_limit_reset_credits: Option<RateLimitResetCredits>,
    pub account_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountUsageSummary {
    pub lifetime_tokens: Option<u64>,
    pub peak_daily_tokens: Option<u64>,
    pub longest_running_turn_sec: Option<u64>,
    pub current_streak_days: Option<u64>,
    pub longest_streak_days: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountUsageDailyBucket {
    pub start_date: String,
    pub tokens: u64,
}

#[derive(Debug, Clone)]
pub struct AccountUsage {
    pub summary: AccountUsageSummary,
    pub daily_usage_buckets: Vec<AccountUsageDailyBucket>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountUsageResponse {
    summary: AccountUsageSummary,
    daily_usage_buckets: Option<Vec<AccountUsageDailyBucket>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountResponse {
    account: Option<Account>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Account {
    #[serde(rename = "chatgpt")]
    ChatGpt {
        #[serde(default, rename = "planType")]
        plan_type: Option<String>,
    },
    #[serde(other)]
    Other,
}

pub async fn query_account(auth: &Value) -> AccountQueryOutcome {
    let mut trace = Trace::start(Operation::AppServerQuery);
    let outcome = query_account_inner(auth).await;
    trace.finish(
        match &outcome.result {
            Ok(_) => Outcome::Success,
            Err(AppServerError::Unavailable) => Outcome::Unavailable,
            Err(AppServerError::RateLimited) => Outcome::RateLimited,
            Err(AppServerError::Timeout) => Outcome::Timeout,
            Err(AppServerError::QueryFailed) => Outcome::RpcError,
        },
        None,
    );
    outcome
}

async fn query_account_inner(auth: &Value) -> AccountQueryOutcome {
    let temp_home = match tempfile::Builder::new()
        .prefix("codex-auth-switch-")
        .tempdir()
    {
        Ok(home) => home,
        Err(_) => {
            return AccountQueryOutcome {
                result: Err(AppServerError::Unavailable),
                refreshed_auth: None,
            }
        }
    };
    let result = match write_private_json(&temp_home.path().join("auth.json"), auth) {
        Ok(()) => query_account_in_home(temp_home.path(), auth).await,
        Err(_) => Err(AppServerError::Unavailable),
    };
    finish_query(temp_home.path(), auth, result)
}

fn finish_query(
    home: &Path,
    original: &Value,
    result: Result<AccountSnapshot, AppServerError>,
) -> AccountQueryOutcome {
    AccountQueryOutcome {
        result,
        refreshed_auth: read_refreshed_auth(home, original),
    }
}

async fn query_account_in_home(
    home: &Path,
    original: &Value,
) -> Result<AccountSnapshot, AppServerError> {
    let mut child = spawn_app_server(home)?;
    let mut stdin = child.stdin.take().ok_or(AppServerError::Unavailable)?;
    let stdout = child.stdout.take().ok_or(AppServerError::Unavailable)?;

    let mut lines = BufReader::new(stdout).lines();
    let responses = timeout(QUERY_TIMEOUT, async {
        request_rpc(
            &mut stdin,
            &mut lines,
            json!({
                "method": "initialize",
                "id": 0,
                "params": {
                    "clientInfo": {
                        "name": "codex_auth_switch",
                        "title": "Codex Auth Switch",
                        "version": env!("CARGO_PKG_VERSION")
                    }
                }
            }),
            0,
            false,
        )
        .await?;
        write_rpc(
            &mut stdin,
            &json!({ "method": "initialized", "params": {} }),
        )
        .await?;
        let account = request_rpc(
            &mut stdin,
            &mut lines,
            json!({ "method": "account/read", "id": 1, "params": { "refreshToken": false } }),
            1,
            false,
        )
        .await?;
        // 常规读取可能已完成轮换；额外续期失败时仍可使用有效凭据查询额度。
        renew_if_due(&mut stdin, &mut lines, home, original, &RENEWAL_ATTEMPTS).await?;
        let rate_limits = request_rpc(
            &mut stdin,
            &mut lines,
            json!({ "method": "account/rateLimits/read", "id": 2, "params": {} }),
            2,
            false,
        )
        .await?;
        let usage = request_rpc(
            &mut stdin,
            &mut lines,
            json!({ "method": "account/usage/read", "id": 3, "params": {} }),
            3,
            true,
        )
        .await?;
        Ok::<_, AppServerError>(RpcResponses {
            account,
            rate_limits,
            usage,
        })
    })
    .await;
    drop(stdin);
    let _ = child.start_kill();
    let _ = child.wait().await;
    let responses = responses.map_err(|_| AppServerError::Timeout)??;

    let account: AccountResponse = parse_result(responses.account)?;
    let rate_limits: RateLimitsResponse = parse_result(responses.rate_limits)?;
    let usage = responses
        .usage
        .and_then(|value| parse_result::<AccountUsageResponse>(Some(value)).ok())
        .map(|response| AccountUsage {
            summary: response.summary,
            daily_usage_buckets: response.daily_usage_buckets.unwrap_or_default(),
        });
    let plan_type = match account.account {
        Some(Account::ChatGpt { plan_type }) => plan_type,
        _ => None,
    }
    .or_else(|| rate_limits.rate_limits.plan_type.clone());

    Ok(AccountSnapshot {
        plan_type,
        rate_limits,
        usage,
    })
}

struct RpcResponses {
    account: Option<Value>,
    rate_limits: Option<Value>,
    usage: Option<Value>,
}

fn read_home_auth(home: &Path) -> Option<Value> {
    let bytes = fs::read(home.join("auth.json")).ok()?;
    serde_json::from_slice(&bytes).ok()
}

// 部分 CLI 会把续期端点的 429 等失败包装在正常的状态响应中。
// 只把文件里的实际访问凭据变化视为续期成功，未轮换时不能推断具体错误码。
async fn renew_if_due<W: AsyncWrite + Unpin, R: AsyncBufRead + Unpin>(
    stdin: &mut W,
    lines: &mut Lines<R>,
    home: &Path,
    original: &Value,
    attempts: &RenewalAttempts,
) -> Result<Option<Outcome>, AppServerError> {
    let now = chrono::Utc::now().timestamp();
    if original["auth_mode"] != "chatgpt"
        || refresh_deadline(original).is_none_or(|deadline| deadline > now)
        || !read_home_auth(home).is_some_and(|auth| needs_force(original, &auth, now))
        || !attempts.reserve(original, Instant::now())
    {
        return Ok(None);
    }

    let mut trace = Trace::start(Operation::RpcAuthStatus);
    let reply = exchange_rpc(
        stdin,
        lines,
        auth_status_request(),
        AUTH_STATUS_ID,
        true,
        &mut trace,
    )
    .await?;
    if reply.is_none() {
        return Ok(None);
    }
    let rotated = read_home_auth(home).is_some_and(|new| {
        new["auth_mode"] == "chatgpt"
            && new["tokens"]["account_id"] == original["tokens"]["account_id"]
            && new["tokens"]["access_token"]
                .as_str()
                .is_some_and(|token| !token.trim().is_empty())
            && new["tokens"]["access_token"] != original["tokens"]["access_token"]
    });
    let outcome = if rotated {
        Outcome::Success
    } else {
        Outcome::RenewalUnconfirmed
    };
    trace.finish(outcome, None);
    Ok(Some(outcome))
}

async fn read_rpc_result<R: AsyncBufRead + Unpin>(
    lines: &mut Lines<R>,
    expected_id: u64,
    optional: bool,
    trace: &mut Trace,
) -> Result<Option<Value>, AppServerError> {
    while let Some(line) = lines
        .next_line()
        .await
        .map_err(|_| AppServerError::QueryFailed)?
    {
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let Some(id) = message.get("id").and_then(Value::as_u64) else {
            continue;
        };
        if id != expected_id {
            continue;
        }
        if let Some(error) = message.get("error") {
            let failure = classify_rpc_error(error);
            let limited = matches!(failure, AppServerError::RateLimited);
            trace.finish(
                if limited {
                    Outcome::RateLimited
                } else {
                    Outcome::RpcError
                },
                Some(&json!({"error": error})),
            );
            // 续期限流时沿用额度查询的退避策略，不立即走兼容请求。
            if optional && !(expected_id == AUTH_STATUS_ID && limited) {
                return Ok(None);
            }
            return Err(failure);
        }
        let Some(result) = message.get("result") else {
            trace.finish(Outcome::InvalidResponse, None);
            return Err(AppServerError::QueryFailed);
        };
        // 续期只读取本地缓存，不让状态响应进入诊断数据。
        if expected_id == AUTH_STATUS_ID {
            return Ok(Some(Value::Null));
        }
        trace.finish(Outcome::Success, Some(result));
        return Ok(Some(result.clone()));
    }
    Err(AppServerError::QueryFailed)
}

fn classify_rpc_error(error: &Value) -> AppServerError {
    let code_is_rate_limited = error
        .get("code")
        .and_then(Value::as_i64)
        .is_some_and(|code| code == i64::from(StatusCode::TOO_MANY_REQUESTS.as_u16()));
    let message_is_rate_limited = error
        .get("message")
        .and_then(Value::as_str)
        .map(str::to_ascii_lowercase)
        .is_some_and(|message| message.contains("rate limit") || message.contains("http 429"));
    if code_is_rate_limited || message_is_rate_limited {
        AppServerError::RateLimited
    } else {
        AppServerError::QueryFailed
    }
}

async fn write_rpc<W: AsyncWrite + Unpin>(
    stdin: &mut W,
    message: &Value,
) -> Result<(), AppServerError> {
    let mut line = serde_json::to_vec(message).map_err(|_| AppServerError::QueryFailed)?;
    line.push(b'\n');
    stdin
        .write_all(&line)
        .await
        .map_err(|_| AppServerError::QueryFailed)
}

async fn request_rpc(
    stdin: &mut ChildStdin,
    lines: &mut Lines<BufReader<ChildStdout>>,
    message: Value,
    expected_id: u64,
    optional: bool,
) -> Result<Option<Value>, AppServerError> {
    let mut trace = Trace::start(match expected_id {
        0 => Operation::RpcInitialize,
        1 => Operation::RpcAccount,
        2 => Operation::RpcLimits,
        _ => Operation::RpcUsage,
    });
    exchange_rpc(stdin, lines, message, expected_id, optional, &mut trace).await
}

async fn exchange_rpc<W: AsyncWrite + Unpin, R: AsyncBufRead + Unpin>(
    stdin: &mut W,
    lines: &mut Lines<R>,
    message: Value,
    expected_id: u64,
    optional: bool,
    trace: &mut Trace,
) -> Result<Option<Value>, AppServerError> {
    let result = async {
        write_rpc(stdin, &message).await?;
        stdin
            .flush()
            .await
            .map_err(|_| AppServerError::QueryFailed)?;
        read_rpc_result(lines, expected_id, optional, trace).await
    }
    .await;
    if result.is_err() {
        trace.finish(Outcome::RpcError, None);
    }
    result
}

fn parse_result<T: for<'de> Deserialize<'de>>(value: Option<Value>) -> Result<T, AppServerError> {
    serde_json::from_value(value.ok_or(AppServerError::QueryFailed)?)
        .map_err(|_| AppServerError::QueryFailed)
}

fn spawn_app_server(codex_home: &Path) -> Result<Child, AppServerError> {
    let proxy_settings = proxy::get().map_err(|_| AppServerError::QueryFailed)?;
    spawn_app_server_from(codex_home, &proxy_settings, codex_executables())
}

fn spawn_app_server_from(
    codex_home: &Path,
    proxy_settings: &proxy::ProxySettings,
    executables: impl IntoIterator<Item = PathBuf>,
) -> Result<Child, AppServerError> {
    for executable in executables {
        let mut command = Command::new(executable);
        command
            .args(["app-server", "--listen", "stdio://"])
            .env("CODEX_HOME", codex_home)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        apply_proxy_env(&mut command, proxy_settings);
        // 旧安装残留可能存在但无法执行，继续探测其余安装位置。
        if let Ok(child) = command.spawn() {
            return Ok(child);
        }
    }
    Err(AppServerError::Unavailable)
}

// codex app-server 通过网络访问官方接口，代理模式需同步到其环境。
// 使用配置覆盖兼容旧版 Codex：未知 feature 键会被忽略，--enable 则可能报错。
pub(crate) fn apply_proxy_env(command: &mut Command, settings: &proxy::ProxySettings) {
    use proxy::{ChildProxyEnv, PROXY_VARS_FOR_REMOVE};
    command.args([
        "-c",
        if settings.mode == proxy::ProxyMode::System {
            "features.respect_system_proxy=true"
        } else {
            "features.respect_system_proxy=false"
        },
    ]);
    match proxy::child_proxy_env(settings) {
        ChildProxyEnv::Inherit => {}
        ChildProxyEnv::Remove => {
            for name in PROXY_VARS_FOR_REMOVE {
                command.env_remove(name);
            }
        }
        ChildProxyEnv::Inject {
            http_proxy,
            no_proxy,
        } => {
            command
                .env("HTTP_PROXY", &http_proxy)
                .env("http_proxy", &http_proxy)
                .env("HTTPS_PROXY", &http_proxy)
                .env("https_proxy", &http_proxy)
                .env("ALL_PROXY", &http_proxy)
                .env("all_proxy", &http_proxy);
            // 留空时也要移除父进程继承的 NO_PROXY，避免旧的绕过规则继续生效。
            if no_proxy.is_empty() {
                command.env_remove("NO_PROXY").env_remove("no_proxy");
            } else {
                command
                    .env("NO_PROXY", &no_proxy)
                    .env("no_proxy", &no_proxy);
            }
        }
    }
}

pub(crate) fn codex_executables() -> Vec<PathBuf> {
    codex_executable_candidates(env::var_os("CODEX_BINARY").map(PathBuf::from))
}

fn codex_executable_candidates(override_path: Option<PathBuf>) -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Some(path) = override_path {
        paths.push(path);
    }
    #[cfg(target_os = "macos")]
    {
        for app in ["ChatGPT.app", "Codex.app"] {
            let resources = Path::new("/Applications")
                .join(app)
                .join("Contents/Resources");
            paths.push(resources.join("codex-cli/CodexCLI.app/Contents/MacOS/codex"));
            paths.push(resources.join("codex"));
        }
    }
    paths.push(PathBuf::from("codex"));
    paths
}

fn write_private_json(path: &Path, value: &Value) -> std::io::Result<()> {
    let bytes = serde_json::to_vec_pretty(value)?;
    let mut options = OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path)?;
    file.write_all(&bytes)?;
    file.sync_all()
}

fn read_refreshed_auth(codex_home: &Path, original: &Value) -> Option<Value> {
    let mut value = read_home_auth(codex_home)?;
    // 旧 CLI 可能在落盘时丢弃不认识的字段。轮换不能改变本机登录的所有者或发行方，
    // 也不能从临时响应引入新的 OAuth 地址。
    if let Some(tokens) = value.get_mut("tokens").and_then(Value::as_object_mut) {
        for field in ["login_owner_id", "oauth_provenance"] {
            if let Some(saved) = original["tokens"].get(field) {
                tokens.insert(field.to_owned(), saved.clone());
            } else {
                tokens.remove(field);
            }
        }
    }
    (value != *original).then_some(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn due_session(member: &str) -> Value {
        let claims = json!({"iat":1000,"exp":4600,"sub":member});
        json!({"auth_mode":"chatgpt","tokens":{
            "account_id":"workspace",
            "access_token":format!("e30.{}.test",URL_SAFE_NO_PAD.encode(claims.to_string())),
            "refresh_token":"fixture"
        }})
    }

    #[test]
    fn unconfirmed_renewal_preserves_limits_and_cools_only_this_session() {
        tauri::async_runtime::block_on(async {
            let dir = tempfile::tempdir().unwrap();
            let auth = due_session("first");
            write_private_json(&dir.path().join("auth.json"), &auth).unwrap();
            let attempts = RenewalAttempts::default();
            // CLI 可在底层续期被限流时正常返回，后面的额度仍可用。
            let responses = b"{\"id\":4,\"result\":{\"authMethod\":\"chatgpt\"}}\n{\"id\":2,\"result\":{\"rateLimits\":{}}}\n";
            let mut lines = responses.as_slice().lines();
            let mut sent = Vec::new();
            let result = renew_if_due(&mut sent, &mut lines, dir.path(), &auth, &attempts).await;
            assert!(matches!(result, Ok(Some(Outcome::RenewalUnconfirmed))));
            assert!(serde_json::from_slice::<Value>(&sent).unwrap() == auth_status_request());
            sent.clear();
            let retry = renew_if_due(&mut sent, &mut lines, dir.path(), &auth, &attempts).await;
            assert!(matches!(retry, Ok(None)));
            assert!(sent.is_empty());
            let mut trace = Trace::start(Operation::RpcLimits);
            let limits = read_rpc_result(&mut lines, 2, false, &mut trace)
                .await
                .unwrap();
            assert!(parse_result::<RateLimitsResponse>(limits).is_ok());
            let now = Instant::now();
            assert!(attempts.reserve(&due_session("second"), now));
            assert!(!attempts.reserve(&auth, now));
            assert!(attempts.reserve(&auth, now + RENEWAL_COOLDOWN));
        });
    }

    #[test]
    fn renewal_requires_a_real_rotation_and_keeps_local_metadata() {
        tauri::async_runtime::block_on(async {
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("auth.json");
            let mut auth = due_session("member");
            auth["tokens"]["login_owner_id"] = json!("owner");
            auth["tokens"]["oauth_provenance"] =
                json!({"issuer":"https://issuer.invalid","client_id":"local"});
            write_private_json(&path, &auth).unwrap();
            let attempts = RenewalAttempts::default();
            let (input, output) = tokio::io::duplex(1024);
            let (reader, mut writer) = tokio::io::split(input);
            let (server_read, mut server_write) = tokio::io::split(output);
            let mut lines = BufReader::new(reader).lines();
            let simulate_cli = async {
                let mut requests = BufReader::new(server_read).lines();
                let line = requests.next_line().await.unwrap().unwrap();
                assert!(serde_json::from_str::<Value>(&line).unwrap() == auth_status_request());
                let mut next = auth.clone();
                let tokens = next["tokens"].as_object_mut().unwrap();
                tokens.remove("login_owner_id");
                tokens.insert(
                    "oauth_provenance".into(),
                    json!({"issuer":"https://other.invalid","client_id":"other"}),
                );
                tokens.insert("access_token".into(), json!("rotated-fixture"));
                fs::write(&path, serde_json::to_vec(&next).unwrap()).unwrap();
                server_write
                    .write_all(b"{\"id\":4,\"result\":{}}\n")
                    .await
                    .unwrap();
            };
            let (result, ()) = futures_util::future::join(
                renew_if_due(&mut writer, &mut lines, dir.path(), &auth, &attempts),
                simulate_cli,
            )
            .await;
            assert!(matches!(result, Ok(Some(Outcome::Success))));
            let saved = read_refreshed_auth(dir.path(), &auth).unwrap();
            for field in ["login_owner_id", "oauth_provenance"] {
                assert!(saved["tokens"][field] == auth["tokens"][field]);
            }
            assert!(saved["tokens"]["access_token"] != auth["tokens"]["access_token"]);
        });
    }

    #[test]
    fn no_extra_request_for_rotated_credentials_or_api_key_mode() {
        tauri::async_runtime::block_on(async {
            let dir = tempfile::tempdir().unwrap();
            let current = due_session("current");
            write_private_json(&dir.path().join("auth.json"), &current).unwrap();
            let attempts = RenewalAttempts::default();
            let mut api_key = current.clone();
            api_key["auth_mode"] = json!("apikey");
            for original in [due_session("old"), api_key] {
                let mut sent = Vec::new();
                let mut lines = b"".as_slice().lines();
                let result =
                    renew_if_due(&mut sent, &mut lines, dir.path(), &original, &attempts).await;
                assert!(matches!(result, Ok(None)));
                assert!(sent.is_empty());
            }
        });
    }

    #[test]
    fn optional_renewal_handles_old_cli_and_rate_limits() {
        tokio::runtime::Builder::new_current_thread()
            .build()
            .unwrap()
            .block_on(async {
                for code in [-32601, -32602, 429] {
                    let response = json!({"id":AUTH_STATUS_ID,"error":{"code":code}}).to_string();
                    let mut lines = response.as_bytes().lines();
                    let mut trace = Trace::start(Operation::RpcAuthStatus);
                    let result =
                        read_rpc_result(&mut lines, AUTH_STATUS_ID, true, &mut trace).await;
                    if code == 429 {
                        assert!(matches!(result, Err(AppServerError::RateLimited)));
                    } else {
                        assert!(matches!(result, Ok(None)));
                    }
                }
            });
    }

    #[test]
    fn renewal_window_respects_lifetime_and_rotation() {
        let token = |claims: Value| {
            json!({"tokens":{
                "access_token":format!("e30.{}.test",URL_SAFE_NO_PAD.encode(claims.to_string())),
                "refresh_token":"synthetic"
            }})
        };
        let long = token(json!({"iat":1000,"exp":1_001_000}));
        assert_eq!(refresh_deadline(&long), Some(914_600));
        let short = token(json!({"iat":1000,"exp":4600}));
        assert!(!needs_force(&short, &short, 4239));
        assert!(needs_force(&short, &short, 4240));
        assert!(!needs_force(&short, &long, 1_001_001));
        let mut rotated = short.clone();
        rotated["tokens"]["refresh_token"] = json!("rotated");
        assert!(!needs_force(&short, &rotated, 4601));
        assert_eq!(refresh_deadline(&token(json!({"exp":4600}))), Some(4600));
        assert_eq!(
            refresh_deadline(&token(json!({"iat":4601,"exp":4600}))),
            None
        );
        assert_eq!(refresh_deadline(&token(json!({}))), None);
        let mut missing = short.clone();
        missing["tokens"]["refresh_token"] = json!(" ");
        assert_eq!(refresh_deadline(&missing), None);
        assert_eq!(
            refresh_deadline(
                &json!({"tokens":{"access_token":"opaque","refresh_token":"synthetic"}})
            ),
            None
        );
        assert_eq!(
            auth_status_request()["params"],
            json!({"includeToken":false,"refreshToken":true})
        );
    }

    #[test]
    fn executable_candidates_preserve_override_and_path_priority() {
        let override_path = PathBuf::from("custom-codex");
        let defaults = codex_executable_candidates(None);
        let with_override = codex_executable_candidates(Some(override_path.clone()));
        assert_eq!(with_override.first(), Some(&override_path));
        assert_eq!(&with_override[1..], defaults.as_slice());
        assert_eq!(defaults.last(), Some(&PathBuf::from("codex")));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_candidates_include_nested_and_legacy_app_binaries() {
        assert_eq!(
            codex_executable_candidates(None),
            [
                "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
                "/Applications/ChatGPT.app/Contents/Resources/codex",
                "/Applications/Codex.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
                "/Applications/Codex.app/Contents/Resources/codex",
                "codex",
            ]
            .map(PathBuf::from)
        );
    }

    #[cfg(unix)]
    #[test]
    fn app_server_skips_missing_and_non_executable_candidates() {
        use std::os::unix::fs::PermissionsExt;

        let root = tempfile::TempDir::new().unwrap();
        let blocked = root.path().join("blocked-codex");
        fs::write(&blocked, "#!/bin/sh\nexit 1\n").unwrap();
        fs::set_permissions(&blocked, fs::Permissions::from_mode(0o600)).unwrap();
        let working = root.path().join("working-codex");
        fs::write(&working, "#!/bin/sh\nprintf 'candidate-ok\\n'\n").unwrap();
        fs::set_permissions(&working, fs::Permissions::from_mode(0o700)).unwrap();

        tauri::async_runtime::block_on(async {
            let child = spawn_app_server_from(
                root.path(),
                &proxy::ProxySettings::default(),
                [root.path().join("missing-codex"), blocked, working],
            )
            .unwrap();
            let output = child.wait_with_output().await.unwrap();
            assert!(output.status.success());
            assert_eq!(output.stdout, b"candidate-ok\n");
        });
    }

    #[test]
    fn child_proxy_modes_override_parameters_and_inherited_environment() {
        use proxy::{ProxyMode, ProxySettings, PROXY_VARS_FOR_REMOVE};
        for (mode, no_proxy) in [
            (ProxyMode::Off, ""),
            (ProxyMode::System, ""),
            (ProxyMode::Manual, ""),
            (ProxyMode::Manual, " localhost,127.0.0.1 "),
        ] {
            let settings = ProxySettings {
                mode,
                proxy_url: " http://127.0.0.1:7890 ".into(),
                no_proxy: no_proxy.into(),
            };
            let mut command = Command::new("codex");
            for name in PROXY_VARS_FOR_REMOVE {
                command.env(name, "http://old.invalid:9");
            }
            command
                .env("NO_PROXY", "old.invalid")
                .env("no_proxy", "old.invalid");
            apply_proxy_env(&mut command, &settings);
            let command = command.as_std();
            let args = command.get_args().collect::<Vec<_>>();
            assert_eq!(
                args,
                [
                    "-c",
                    if mode == ProxyMode::System {
                        "features.respect_system_proxy=true"
                    } else {
                        "features.respect_system_proxy=false"
                    }
                ]
            );
            let envs = command.get_envs().collect::<Vec<_>>();
            let value = |name: &str| {
                envs.iter()
                    .find(|(key, _)| {
                        key.to_str().is_some_and(|key| {
                            if cfg!(windows) {
                                key.eq_ignore_ascii_case(name)
                            } else {
                                key == name
                            }
                        })
                    })
                    .map(|(_, value)| value.and_then(|value| value.to_str()))
            };
            for name in PROXY_VARS_FOR_REMOVE {
                assert_eq!(
                    value(name),
                    Some(match mode {
                        ProxyMode::Off => None,
                        ProxyMode::System => Some("http://old.invalid:9"),
                        ProxyMode::Manual => Some("http://127.0.0.1:7890"),
                    })
                );
            }
            for name in ["NO_PROXY", "no_proxy"] {
                let expected = if mode != ProxyMode::Manual {
                    Some("old.invalid")
                } else if no_proxy.is_empty() {
                    None
                } else {
                    Some("localhost,127.0.0.1")
                };
                assert_eq!(value(name), Some(expected));
            }
        }
    }

    #[test]
    fn preserves_rotated_credentials_when_rpc_fails_or_times_out() {
        for error in [AppServerError::RateLimited, AppServerError::QueryFailed] {
            let home = tempfile::TempDir::new().unwrap();
            let original = json!({"tokens":{"refresh_token":"synthetic-original"}});
            let rotated = json!({"tokens":{"refresh_token":"synthetic-rotated"}});
            write_private_json(&home.path().join("auth.json"), &rotated).unwrap();
            let outcome = finish_query(home.path(), &original, Err(error));
            assert!(outcome.result.is_err());
            assert!(outcome.refreshed_auth.as_ref() == Some(&rotated));
        }
    }

    #[test]
    fn failed_query_does_not_invent_a_credential_update() {
        let home = tempfile::TempDir::new().unwrap();
        let auth = json!({"tokens":{"refresh_token":"synthetic-original"}});
        write_private_json(&home.path().join("auth.json"), &auth).unwrap();
        let outcome = finish_query(home.path(), &auth, Err(AppServerError::QueryFailed));
        assert!(outcome.refreshed_auth.is_none());
    }

    #[test]
    fn classifies_rate_limited_rpc_errors() {
        assert!(matches!(
            classify_rpc_error(&json!({ "code": 429, "message": "request failed" })),
            AppServerError::RateLimited
        ));
        assert!(matches!(
            classify_rpc_error(&json!({ "code": -32603, "message": "rate limit exceeded" })),
            AppServerError::RateLimited
        ));
        assert!(matches!(
            classify_rpc_error(&json!({ "code": -32603, "message": "internal error" })),
            AppServerError::QueryFailed
        ));
    }

    #[test]
    fn parses_current_official_account_shapes() {
        let account: AccountResponse = serde_json::from_value(json!({
            "account": { "type": "chatgpt", "email": "hidden@example.com", "planType": "pro" },
            "requiresOpenaiAuth": true
        }))
        .unwrap();
        assert!(matches!(
            account.account,
            Some(Account::ChatGpt { plan_type }) if plan_type.as_deref() == Some("pro")
        ));

        let limits: RateLimitsResponse = serde_json::from_value(json!({
            "rateLimits": {
                "limitId": "codex",
                "primary": { "usedPercent": 21, "windowDurationMins": 10080, "resetsAt": 1788749509 },
                "planType": "pro"
            },
            "rateLimitsByLimitId": {
                "codex_bengalfox": {
                    "limitId": "codex_bengalfox",
                    "limitName": "GPT-5.3-Codex-Spark",
                    "primary": { "usedPercent": 0, "windowDurationMins": 300, "resetsAt": 1788364857 }
                }
            },
            "rateLimitResetCredits": {
                "availableCount": 1,
                "credits": [{ "status": "available", "expiresAt": 1789978308 }]
            },
            "accountId": "account-test"
        }))
        .unwrap();
        assert_eq!(limits.rate_limits.primary.unwrap().used_percent, 21.0);
        assert_eq!(limits.rate_limits_by_limit_id.unwrap().len(), 1);
        assert_eq!(limits.rate_limit_reset_credits.unwrap().available_count, 1);
        assert_eq!(limits.account_id.as_deref(), Some("account-test"));
    }

    #[test]
    fn parses_optional_official_usage_metrics() {
        let usage: AccountUsageResponse = serde_json::from_value(json!({
            "summary": {
                "lifetimeTokens": 1567980267_u64,
                "peakDailyTokens": 375224027_u64,
                "longestRunningTurnSec": 45622,
                "currentStreakDays": 11,
                "longestStreakDays": 14
            },
            "dailyUsageBuckets": [
                { "startDate": "2026-08-31", "tokens": 123456_u64 },
                { "startDate": "2026-09-01", "tokens": 789012_u64 }
            ],
            "threadUsage": null
        }))
        .unwrap();
        assert_eq!(usage.summary.current_streak_days, Some(11));
        assert_eq!(usage.summary.longest_streak_days, Some(14));
        let buckets = usage.daily_usage_buckets.unwrap();
        assert_eq!(buckets.len(), 2);
        assert_eq!(buckets[0].start_date, "2026-08-31");
        assert_eq!(buckets[1].tokens, 789_012);
    }

    #[test]
    fn accepts_missing_daily_usage_buckets() {
        let usage: AccountUsageResponse = serde_json::from_value(json!({
            "summary": {}
        }))
        .unwrap();
        assert!(usage.daily_usage_buckets.is_none());
    }

    #[cfg(unix)]
    #[test]
    fn writes_probe_auth_with_owner_only_permissions() {
        use std::os::unix::fs::PermissionsExt;

        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("auth.json");
        write_private_json(&path, &json!({ "auth_mode": "chatgpt" })).unwrap();
        assert_eq!(
            fs::metadata(path).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }
}
