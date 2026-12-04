import { useState } from "react";
import { LocalUsageStats, ModelProviderState, TokenBreakdown } from "./api";
import { Locale, Translate } from "./i18n";
import { redactEmails } from "./privacy";
import {
  GuideButton,
  GuideInvitation,
  PageGuide,
  usePageGuide,
} from "./PageGuide";

type UsagePanelProps = {
  usage: LocalUsageStats | null;
  loading: boolean;
  error: string | null;
  locale: Locale;
  onRefresh: () => void;
  privateMode: boolean;
  t: Translate;
  modelProvider: ModelProviderState | null;
};

const SKELETON_TREND_BARS = Array.from({ length: 14 });

function MetricCard({
  label,
  tokens,
  days,
  compactNumber,
  fullNumber,
  t,
  emphasis = false,
}: {
  label: string;
  tokens: TokenBreakdown;
  days?: number;
  compactNumber: Intl.NumberFormat;
  fullNumber: Intl.NumberFormat;
  t: Translate;
  emphasis?: boolean;
}) {
  const cacheRate =
    tokens.inputTokens > 0
      ? Math.round((tokens.cachedInputTokens / tokens.inputTokens) * 100)
      : null;
  const dailyAvg =
    days && days > 1 && tokens.totalTokens > 0
      ? Math.round(tokens.totalTokens / days)
      : null;

  return (
    <article className={`usage-metric ${emphasis ? "emphasis" : ""}`}>
      <div className="usage-metric-header">
        <span>{label}</span>
        {cacheRate !== null && cacheRate > 0 && (
          <span className="usage-cache-pill">
            {t("usageCacheHitRate", { percent: cacheRate })}
          </span>
        )}
      </div>
      <div className="usage-metric-value">
        <strong title={`${fullNumber.format(tokens.totalTokens)} tokens`}>
          {compactNumber.format(tokens.totalTokens)}
        </strong>
        <small>tokens</small>
      </div>
      {(dailyAvg !== null || tokens.totalTokens > 0) && (
        <div className="usage-metric-sub">
          {dailyAvg !== null
            ? t("usageDailyAvg", { tokens: compactNumber.format(dailyAvg) })
            : t("usageInputOutputLegend", {
                input: compactNumber.format(tokens.inputTokens),
                output: compactNumber.format(tokens.outputTokens),
              })}
        </div>
      )}
    </article>
  );
}

function UsageSkeleton({ label }: { label: string }) {
  return (
    <div className="usage-skeleton" role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      <div className="usage-skeleton-visual" aria-hidden="true">
        <div className="usage-metrics">
          {Array.from({ length: 3 }, (_, index) => (
            <article
              className={`usage-metric usage-skeleton-metric${index === 0 ? " emphasis" : ""}`}
              key={index}
            >
              <span className="usage-skeleton-block skeleton-metric-label" />
              <span className="usage-skeleton-block skeleton-metric-value" />
              <span className="usage-skeleton-block skeleton-metric-unit" />
            </article>
          ))}
        </div>

        <div className="usage-insights">
          <article className="trend-card usage-skeleton-panel">
            <div className="usage-skeleton-card-heading">
              <div>
                <span className="usage-skeleton-block skeleton-heading" />
                <span className="usage-skeleton-block skeleton-subheading" />
              </div>
              <span className="usage-skeleton-block skeleton-meta" />
            </div>
            <div className="usage-skeleton-chart">
              {SKELETON_TREND_BARS.map((_, index) => (
                <span className="usage-skeleton-block" key={index} />
              ))}
            </div>
          </article>

          <article className="breakdown-card usage-skeleton-panel">
            <span className="usage-skeleton-block skeleton-heading" />
            <span className="usage-skeleton-block skeleton-subheading" />
            <div className="usage-skeleton-breakdown">
              {Array.from({ length: 4 }, (_, index) => (
                <span className="usage-skeleton-block" key={index} />
              ))}
            </div>
          </article>
        </div>

        <div className="local-attribution-heading usage-skeleton-quota-heading">
          <div>
            <span className="usage-skeleton-block skeleton-heading" />
            <span className="usage-skeleton-block skeleton-subheading" />
          </div>
        </div>
        <div className="local-attribution-list">
          {Array.from({ length: 3 }, (_, index) => (
            <span
              className="usage-skeleton-block local-attribution-skeleton"
              key={index}
            />
          ))}
        </div>
        <span className="usage-skeleton-block skeleton-privacy" />
      </div>
    </div>
  );
}

export function UsagePanel({
  usage,
  loading,
  error,
  locale,
  onRefresh,
  privateMode,
  t,
  modelProvider,
}: UsagePanelProps) {
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const compactNumber = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const fullNumber = new Intl.NumberFormat(locale);
  const daily = usage?.daily ?? [];
  const maxDaily = Math.max(1, ...daily.map((day) => day.tokens.totalTokens));
  const peakDaily = Math.max(0, ...daily.map((day) => day.tokens.totalTokens));
  const avgDaily = daily.length
    ? Math.round(
        daily.reduce((sum, day) => sum + day.tokens.totalTokens, 0) /
          daily.length,
      )
    : 0;
  const avgLinePercent =
    peakDaily > 0 ? Math.min(96, Math.max(6, (avgDaily / maxDaily) * 100)) : 0;
  const inspectedDay = hoveredDate
    ? (daily.find((day) => day.date === hoveredDate) ?? null)
    : null;

  const breakdown = usage?.thirtyDays;
  const breakdownTotal = breakdown
    ? breakdown.inputTokens + breakdown.outputTokens
    : 0;
  const inputShare =
    breakdown && breakdownTotal > 0
      ? Math.round((breakdown.inputTokens / breakdownTotal) * 100)
      : 0;
  const outputShare = breakdownTotal > 0 ? 100 - inputShare : 0;
  const cacheInInputShare =
    breakdown && breakdown.inputTokens > 0
      ? Math.min(
          100,
          Math.round(
            (breakdown.cachedInputTokens / breakdown.inputTokens) * 100,
          ),
        )
      : 0;
  const reasoningInOutputShare =
    breakdown && breakdown.outputTokens > 0
      ? Math.min(
          100,
          Math.round(
            (breakdown.reasoningOutputTokens / breakdown.outputTokens) * 100,
          ),
        )
      : 0;

  const guideVariant = error
    ? "error"
    : !usage
      ? "unread"
      : usage.eventsCount === 0
        ? "empty"
        : "loaded";
  const guideReady = !loading;
  const guide = usePageGuide({
    page: "usage",
    variant: guideVariant,
    ready: guideReady,
    automatic: false,
  });
  const guideSteps =
    guideVariant === "loaded"
      ? [
          {
            target: '[data-guide="usage-source"]',
            title: t("usageGuideSourceTitle"),
            description: t("usageGuideSourceDescription"),
          },
          {
            target: '[data-guide="usage-insights"]',
            title: t("usageGuideInsightsTitle"),
            description: t("usageGuideInsightsDescription"),
          },
          {
            target: '[data-guide="usage-attribution"]',
            title: t("usageGuideAttributionTitle"),
            description: t("usageGuideAttributionDescription"),
          },
        ]
      : [
          {
            target:
              guideVariant === "error"
                ? '[data-guide="usage-error"]'
                : '[data-guide="usage-setup"]',
            title: t(
              guideVariant === "error"
                ? "usageGuideErrorTitle"
                : guideVariant === "empty"
                  ? "usageGuideEmptyTitle"
                  : "usageGuideUnreadTitle",
            ),
            description: t(
              guideVariant === "error"
                ? "usageGuideErrorDescription"
                : guideVariant === "empty"
                  ? "usageGuideEmptyDescription"
                  : "usageGuideUnreadDescription",
            ),
            interactive: true,
          },
        ];

  return (
    <section className="usage-section">
      <div className="section-heading usage-heading">
        <div data-guide="usage-source">
          <span className="eyebrow">{t("usageInsight")}</span>
          <h2>{t("usageTitle")}</h2>
          <p>{t("usageDescription")}</p>
        </div>
        <div className="page-guide-actions">
          <GuideButton onClick={guide.start} disabled={!guideReady} t={t} />
          <button
            className="text-button"
            disabled={loading}
            onClick={onRefresh}
          >
            {loading ? t("calculating") : t("refreshUsage")}
          </button>
        </div>
      </div>

      {guideReady && !error && <GuideInvitation guide={guide} t={t} />}

      {error && (
        <div
          className="usage-inline-error"
          data-guide="usage-error"
          role="status"
        >
          <span>
            {usage && usage.eventsCount > 0 && <>{t("usageCachedDataHint")} </>}
            {error}
          </span>
          <button type="button" disabled={loading} onClick={onRefresh}>
            {t("retry")}
          </button>
        </div>
      )}

      {loading && !usage ? (
        <UsageSkeleton label={t("usageLoading")} />
      ) : error && (!usage || usage.eventsCount === 0) ? (
        <div className="usage-empty-state">
          <strong>{t("usageReadFailed")}</strong>
          <p>{t("usageReadFailedHint")}</p>
        </div>
      ) : !usage ? (
        <div className="usage-empty-state" data-guide="usage-setup">
          <strong>{t("usageNotLoaded")}</strong>
          <p>{t("usageNotLoadedHint")}</p>
          <button type="button" className="button primary" onClick={onRefresh}>
            {t("loadUsage")}
          </button>
        </div>
      ) : usage.eventsCount === 0 ? (
        <div className="usage-empty-state" data-guide="usage-setup">
          <strong>{t("usageNoEvents")}</strong>
          <p>{t("usageNoEventsHint")}</p>
          <button
            type="button"
            className="button primary"
            disabled={loading}
            onClick={onRefresh}
          >
            {loading ? t("calculating") : t("refreshUsage")}
          </button>
        </div>
      ) : (
        <div className="usage-loaded-content">
          <div className="usage-metrics">
            <MetricCard
              label={t("today")}
              tokens={usage.today}
              compactNumber={compactNumber}
              fullNumber={fullNumber}
              t={t}
              emphasis
            />
            <MetricCard
              label={t("last7Days")}
              tokens={usage.sevenDays}
              days={7}
              compactNumber={compactNumber}
              fullNumber={fullNumber}
              t={t}
            />
            <MetricCard
              label={t("last30Days")}
              tokens={usage.thirtyDays}
              days={30}
              compactNumber={compactNumber}
              fullNumber={fullNumber}
              t={t}
            />
          </div>

          <div className="usage-insights">
            <article className="trend-card">
              <div className="usage-card-title">
                <div>
                  <strong>{t("trend14Days")}</strong>
                  <span>
                    {t("usageEvents", { count: usage.eventsCount })} ·{" "}
                    {t("sessionFiles", { count: usage.filesScanned })}
                  </span>
                </div>
                <div className="trend-meta-badge">
                  {inspectedDay ? (
                    <>
                      <strong>{inspectedDay.date.slice(5)}</strong>
                      <span>
                        {compactNumber.format(inspectedDay.tokens.totalTokens)}
                      </span>
                    </>
                  ) : peakDaily > 0 ? (
                    <>
                      <span>
                        {t("usagePeakDay", {
                          tokens: compactNumber.format(peakDaily),
                        })}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>
              <div className="trend-chart-wrap">
                {avgDaily > 0 && (
                  <div
                    className="trend-avg-line"
                    style={{ bottom: `calc(${avgLinePercent}% + 18px)` }}
                    aria-hidden="true"
                  >
                    <span>
                      {t("usageDailyAvg", {
                        tokens: compactNumber.format(avgDaily),
                      })}
                    </span>
                  </div>
                )}
                <div
                  className="trend-bars"
                  aria-label={t("trendAria")}
                  onMouseLeave={() => setHoveredDate(null)}
                >
                  {daily.map((day, index) => {
                    const total = day.tokens.totalTokens;
                    const heightPct =
                      total > 0 ? Math.max(6, (total / maxDaily) * 100) : 3;
                    const ioSum =
                      day.tokens.inputTokens + day.tokens.outputTokens;
                    const outputPct =
                      ioSum > 0 ? (day.tokens.outputTokens / ioSum) * 100 : 0;
                    const isLatest = index === daily.length - 1;
                    const isPeak = peakDaily > 0 && total === peakDaily;
                    const isHovered = hoveredDate === day.date;
                    return (
                      <div
                        className={`trend-column${isLatest ? " is-latest" : ""}${isPeak ? " is-peak" : ""}${isHovered ? " is-hovered" : ""}`}
                        key={day.date}
                        onMouseEnter={() => setHoveredDate(day.date)}
                        title={`${day.date} · ${fullNumber.format(total)} tokens (${t("usageInputOutputLegend", { input: compactNumber.format(day.tokens.inputTokens), output: compactNumber.format(day.tokens.outputTokens) })})`}
                      >
                        <div className="trend-bar-slot">
                          <div
                            className="trend-bar-stack"
                            style={{ height: `${heightPct}%` }}
                          >
                            {outputPct > 0 && (
                              <span
                                className="trend-bar-output"
                                style={{ height: `${outputPct}%` }}
                              />
                            )}
                            <span className="trend-bar-input" />
                          </div>
                        </div>
                        <small>{day.date.slice(8)}</small>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="trend-legend">
                <span>
                  <i className="is-input" aria-hidden="true" />
                  {t("input")}
                </span>
                <span>
                  <i className="is-output" aria-hidden="true" />
                  {t("output")}
                </span>
                {inspectedDay && (
                  <span className="trend-legend-detail">
                    {t("usageInputOutputLegend", {
                      input: compactNumber.format(
                        inspectedDay.tokens.inputTokens,
                      ),
                      output: compactNumber.format(
                        inspectedDay.tokens.outputTokens,
                      ),
                    })}
                  </span>
                )}
              </div>
            </article>

            {breakdown && (
              <article className="breakdown-card" data-guide="usage-insights">
                <div className="usage-card-title">
                  <div>
                    <strong>{t("breakdown30Days")}</strong>
                    <span>{t("breakdownHint")}</span>
                  </div>
                </div>

                {breakdownTotal > 0 && (
                  <div className="usage-io-ratio">
                    <div className="usage-io-bar" aria-hidden="true">
                      <span
                        className="is-input"
                        style={{ width: `${inputShare}%` }}
                      />
                      <span
                        className="is-output"
                        style={{ width: `${outputShare}%` }}
                      />
                    </div>
                    <div className="usage-io-labels">
                      <span>
                        {t("input")} <b>{inputShare}%</b>
                      </span>
                      <span>
                        {t("output")} <b>{outputShare}%</b>
                      </span>
                    </div>
                  </div>
                )}

                <div className="usage-subset-cards">
                  <div className="usage-subset-card">
                    <div className="usage-subset-head">
                      <span>{t("input")}</span>
                      <strong>
                        {compactNumber.format(breakdown.inputTokens)}
                      </strong>
                    </div>
                    <div className="usage-subset-track" aria-hidden="true">
                      <span
                        className="is-cache"
                        style={{ width: `${cacheInInputShare}%` }}
                      />
                    </div>
                    <div className="usage-subset-foot">
                      <span>
                        {t("cachedInput")}{" "}
                        <b>
                          {compactNumber.format(breakdown.cachedInputTokens)}
                        </b>
                      </span>
                      <span className="usage-subset-pct is-cache">
                        {t("usageCacheHitRate", { percent: cacheInInputShare })}
                      </span>
                    </div>
                  </div>

                  <div className="usage-subset-card">
                    <div className="usage-subset-head">
                      <span>{t("output")}</span>
                      <strong>
                        {compactNumber.format(breakdown.outputTokens)}
                      </strong>
                    </div>
                    <div className="usage-subset-track" aria-hidden="true">
                      <span
                        className="is-reasoning"
                        style={{ width: `${reasoningInOutputShare}%` }}
                      />
                    </div>
                    <div className="usage-subset-foot">
                      <span>
                        {t("reasoningOutput")}{" "}
                        <b>
                          {compactNumber.format(
                            breakdown.reasoningOutputTokens,
                          )}
                        </b>
                      </span>
                      <span className="usage-subset-pct">
                        {t("usageReasoningShare", {
                          percent: reasoningInOutputShare,
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            )}
          </div>

          <div className="usage-attribution-grid">
            <section
              className="usage-attribution-card"
              data-guide="usage-attribution"
            >
              <div className="usage-card-title">
                <div>
                  <strong>{t("modelProviderAttribution")}</strong>
                  <span>{t("modelProviderAttributionHint")}</span>
                </div>
                {!privateMode && modelProvider?.activeProvider && (
                  <small>
                    {t("modelProviderCurrent", {
                      provider: modelProvider.activeProvider,
                    })}
                  </small>
                )}
              </div>
              {usage.byProvider && usage.byProvider.length ? (
                <div className="local-attribution-list">
                  {usage.byProvider.map((provider, index) => {
                    const share =
                      usage.thirtyDays.totalTokens > 0
                        ? (provider.tokens.totalTokens /
                            usage.thirtyDays.totalTokens) *
                          100
                        : 0;
                    const privateProviderIndex = usage
                      .byProvider!.slice(0, index + 1)
                      .filter((item) => item.kind === "thirdParty").length;
                    const label =
                      privateMode && provider.kind === "thirdParty"
                        ? t("modelProviderPrivate", {
                            index: privateProviderIndex,
                          })
                        : provider.kind === "openai"
                          ? t("modelProviderOpenai")
                          : provider.kind === "unattributed"
                            ? t("modelProviderUnattributed")
                            : provider.label;
                    return (
                      <article
                        className={`local-attribution-row provider-${provider.kind}`}
                        key={provider.id}
                      >
                        <div>
                          <strong>{label}</strong>
                          {!privateMode && provider.host && (
                            <small className="model-provider-host">
                              {provider.host}
                            </small>
                          )}
                        </div>
                        <div className="local-attribution-value">
                          <b
                            title={`${fullNumber.format(provider.tokens.totalTokens)} tokens`}
                          >
                            {compactNumber.format(provider.tokens.totalTokens)}
                          </b>
                          <small>
                            {t("usageShare", { percent: Math.round(share) })}
                          </small>
                        </div>
                        <span
                          className="local-attribution-track"
                          aria-hidden="true"
                        >
                          <i style={{ width: `${Math.min(100, share)}%` }} />
                        </span>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="quota-empty standalone">
                  {t("noLocalUsage")}
                </div>
              )}
              <small className="model-provider-note">
                {t("modelProviderHint")}
              </small>
            </section>

            <section className="usage-attribution-card">
              <div className="usage-card-title">
                <div>
                  <strong>{t("accountAttribution")}</strong>
                  <span>{t("accountAttributionHint")}</span>
                </div>
                {usage.unassigned.totalTokens > 0 && (
                  <small
                    title={`${fullNumber.format(usage.unassigned.totalTokens)} tokens`}
                  >
                    {t("unassignedHistory", {
                      tokens: compactNumber.format(
                        usage.unassigned.totalTokens,
                      ),
                    })}
                  </small>
                )}
              </div>
              {usage.byAccount.length ? (
                <div className="local-attribution-list">
                  {usage.byAccount.map((account) => {
                    const share =
                      usage.thirtyDays.totalTokens > 0
                        ? (account.tokens.totalTokens /
                            usage.thirtyDays.totalTokens) *
                          100
                        : 0;
                    return (
                      <article
                        className="local-attribution-row"
                        key={account.accountId}
                      >
                        <div>
                          <strong>
                            {privateMode
                              ? redactEmails(account.label, t("emailHidden"))
                              : account.label}
                          </strong>
                        </div>
                        <div className="local-attribution-value">
                          <b
                            title={`${fullNumber.format(account.tokens.totalTokens)} tokens`}
                          >
                            {compactNumber.format(account.tokens.totalTokens)}
                          </b>
                          <small>
                            {t("usageShare", { percent: Math.round(share) })}
                          </small>
                        </div>
                        <span
                          className="local-attribution-track"
                          aria-hidden="true"
                        >
                          <i style={{ width: `${Math.min(100, share)}%` }} />
                        </span>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="quota-empty standalone">
                  {t("noLocalUsage")}
                </div>
              )}
            </section>
          </div>

          <p className="usage-privacy-note">{t("usagePrivacy")}</p>
        </div>
      )}
      <PageGuide guide={guide} steps={guideSteps} t={t} />
    </section>
  );
}
