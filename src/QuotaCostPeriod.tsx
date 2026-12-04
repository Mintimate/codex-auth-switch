import type { ModelPrice } from "./api";
import type { Locale, Translate } from "./i18n";
import { compareQuotaCosts } from "./quotaCost";
import type { CostComparison } from "./quotaCost";
import { formatCount } from "./quotaView";

type MoneyFormatter = (value: number | null | undefined) => string;

function Difference({
  difference,
  formatMoney,
  locale,
  t,
}: {
  difference: CostComparison["withCache"];
  formatMoney: MoneyFormatter;
  locale: Locale;
  t: Translate;
}) {
  if (!difference) return <span>{t("costComparisonUnavailable")}</span>;
  if (difference.amount === 0) return <span>{t("costComparisonEqual")}</span>;
  const cheaper = difference.amount < 0;
  const magnitude = Math.abs(difference.percent ?? 0);
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return (
    <span
      className={cheaper ? "cost-difference-lower" : "cost-difference-higher"}
    >
      {t(cheaper ? "costComparisonLess" : "costComparisonMore", {
        amount: formatMoney(Math.abs(difference.amount)),
      })}
      <small>
        {difference.percent === null
          ? t("costComparisonZeroBase")
          : t(
              cheaper
                ? "costComparisonLowerPercent"
                : "costComparisonHigherPercent",
              {
                percent:
                  magnitude > 0 && magnitude < 0.1
                    ? `< ${percent.format(0.1)}`
                    : percent.format(magnitude),
              },
            )}
      </small>
    </span>
  );
}

const BREAKDOWN_ITEMS = [
  {
    key: "uncached",
    label: "costUncachedInput",
    tokens: "uncachedInputTokens",
    cost: "uncachedInputCost",
  },
  {
    key: "cached",
    label: "costCachedInput",
    tokens: "cachedInputTokens",
    cost: "cachedInputCost",
  },
  {
    key: "output",
    label: "costOutput",
    tokens: "outputTokens",
    cost: "outputCost",
  },
] as const;

export function QuotaCostPeriod({
  title,
  days,
  usage,
  accountCount,
  referencePrice,
  comparisonPrice,
  inputPercent,
  cachePercent,
  formatMoney,
  locale,
  t,
}: {
  title: string;
  days: number;
  usage: { tokens: number | null; count: number };
  accountCount: number;
  referencePrice: ModelPrice | undefined;
  comparisonPrice: ModelPrice | undefined;
  inputPercent: number;
  cachePercent: number;
  formatMoney: MoneyFormatter;
  locale: Locale;
  t: Translate;
}) {
  const result = compareQuotaCosts(
    usage.tokens,
    inputPercent,
    referencePrice,
    comparisonPrice,
    cachePercent,
  );
  const estimate = result.reference;
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const tokenEstimate = estimate ?? result.comparison;
  const totalCost = estimate?.withCache ?? null;
  const dailyAverage = totalCost != null && days > 0 ? totalCost / days : null;
  const effectiveRate =
    totalCost != null && usage.tokens != null && usage.tokens > 0
      ? totalCost / (usage.tokens / 1_000_000)
      : null;
  const cacheSavingsPercent =
    estimate &&
    estimate.withCache != null &&
    cachePercent > 0 &&
    estimate.noCache > estimate.withCache &&
    estimate.noCache > 0
      ? ((estimate.noCache - estimate.withCache) / estimate.noCache) * 100
      : null;

  return (
    <article className="cost-period">
      <div className="cost-period-overview">
        <header className="cost-period-header">
          <div className="cost-period-title-group">
            <h3>{title}</h3>
            <span
              className="cost-coverage-pill"
              title={t("quotaUsageCoverage", {
                count: usage.count,
                total: accountCount,
              })}
            >
              {t("costCoverageShort", {
                count: usage.count,
                total: accountCount,
              })}
            </span>
          </div>
          <span className="cost-token-pill">
            {formatCount(usage.tokens, locale)} tokens
          </span>
        </header>

        {comparisonPrice ? (
          <div className="cost-compare-cards">
            {[
              {
                key: "A",
                model: referencePrice?.model ?? t("costChooseModel"),
                value: estimate,
              },
              {
                key: "B",
                model: comparisonPrice.model,
                value: result.comparison,
              },
            ].map(({ key, model, value }) => (
              <div className="cost-compare-row" key={key}>
                <div className="cost-compare-model">
                  <span className={`cost-model-badge is-${key.toLowerCase()}`}>
                    {key}
                  </span>
                  <span className="cost-compare-model-name" title={model}>
                    {model}
                  </span>
                </div>
                <div className="cost-compare-value">
                  <strong>{formatMoney(value?.withCache)}</strong>
                  {value?.withCache != null && days > 0 && (
                    <small>
                      {t("costDailyAverage", {
                        amount: formatMoney(value.withCache / days),
                      })}
                    </small>
                  )}
                </div>
              </div>
            ))}
            <div className="cost-compare-delta">
              <span>{t("costComparisonDifference")}</span>
              <Difference
                difference={result.withCache}
                formatMoney={formatMoney}
                locale={locale}
                t={t}
              />
            </div>
          </div>
        ) : (
          <>
            <div className="cost-hero-meta">
              <span className="cost-model-chip">
                {referencePrice?.model ?? t("costChooseModel")}
              </span>
              <span className="cost-cache-chip">
                {t("costWithCache", { cache: percent.format(cachePercent) })}
              </span>
            </div>
            <strong className="cost-estimate-amount">
              {formatMoney(totalCost)}
            </strong>
            {totalCost != null && (
              <div className="cost-kpi-row">
                {dailyAverage != null && (
                  <span className="cost-kpi-pill">
                    {t("costDailyAverage", {
                      amount: formatMoney(dailyAverage),
                    })}
                  </span>
                )}
                {effectiveRate != null && (
                  <span className="cost-kpi-pill">
                    {t("costEffectiveRate", {
                      amount: formatMoney(effectiveRate),
                    })}
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {usage.tokens === null ? (
        <p className="cost-warning">{t("costNoQuotaUsage")}</p>
      ) : usage.count < accountCount ? (
        <p className="cost-warning">{t("costPartialAccounts")}</p>
      ) : null}

      {!comparisonPrice && estimate && (
        <div className="cost-visual-breakdown">
          {totalCost != null && totalCost > 0 && (
            <div
              className="cost-stack-bar"
              role="img"
              aria-label={t("costBreakdownBarLabel")}
            >
              {BREAKDOWN_ITEMS.map(({ key, cost }) => {
                const value = estimate[cost];
                if (value == null || value <= 0) return null;
                const width = (value / totalCost) * 100;
                return (
                  <span
                    key={key}
                    className={`cost-stack-segment is-${key}`}
                    style={{ width: `${width}%` }}
                  />
                );
              })}
            </div>
          )}

          <ul className="cost-breakdown-list">
            {BREAKDOWN_ITEMS.map(({ key, label, tokens, cost }) => {
              const costValue = estimate[cost];
              const share =
                totalCost != null && totalCost > 0 && costValue != null
                  ? (costValue / totalCost) * 100
                  : null;
              return (
                <li key={key} className="cost-breakdown-item">
                  <span className="cost-breakdown-label">
                    <span
                      className={`cost-swatch is-${key}`}
                      aria-hidden="true"
                    />
                    <span>{t(label)}</span>
                    <small>{formatCount(estimate[tokens], locale)}</small>
                  </span>
                  <span className="cost-breakdown-amount">
                    {share != null && <small>{percent.format(share)}%</small>}
                    <strong>{formatMoney(costValue)}</strong>
                  </span>
                </li>
              );
            })}
          </ul>

          {cacheSavingsPercent != null && (
            <div className="cost-cache-compare">
              <span>
                {t("costWithoutCache", {
                  amount: formatMoney(estimate.noCache),
                })}
              </span>
              <span className="cost-savings-badge">
                {t("costCacheSaved", {
                  percent: percent.format(cacheSavingsPercent),
                })}
              </span>
            </div>
          )}
        </div>
      )}

      {comparisonPrice && tokenEstimate && (
        <details className="cost-details cost-comparison-breakdown">
          <summary>{t("costCompareBreakdownToggle")}</summary>
          <p className="cost-note">{t("costNoCacheGuide")}</p>
          <table className="cost-comparison-table">
            <caption className="visually-hidden">
              {t("costResultDetails")} · {title}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t("costTokenComponent")}</th>
                <th scope="col">A · {referencePrice?.model ?? "—"}</th>
                <th scope="col">B · {comparisonPrice.model}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{t("costNoCache")}</th>
                <td>{formatMoney(estimate?.noCache)}</td>
                <td>{formatMoney(result.comparison?.noCache)}</td>
              </tr>
              <tr className="cost-difference-row">
                <th scope="row">{t("costNoCacheDifference")}</th>
                <td colSpan={2}>
                  <Difference
                    difference={result.noCache}
                    formatMoney={formatMoney}
                    locale={locale}
                    t={t}
                  />
                </td>
              </tr>
              {BREAKDOWN_ITEMS.map(({ label, tokens, cost }) => (
                <tr key={label}>
                  <th scope="row">
                    {t(label)}
                    <small>
                      {formatCount(tokenEstimate[tokens], locale)} tokens
                    </small>
                  </th>
                  <td>{formatMoney(estimate?.[cost])}</td>
                  <td>{formatMoney(result.comparison?.[cost])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </article>
  );
}
