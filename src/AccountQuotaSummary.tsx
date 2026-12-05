import { ArrowUpRight, ChevronDown, RefreshCw } from "lucide-react";
import type { AccountQuota, UsageWindow } from "./api";
import type { Locale, Translate } from "./i18n";
import type { QuotaDetailView } from "./quotaView";
import {
  bucketMinRemainingPercent,
  extraQuotaBuckets,
  formatDate,
  formatPlan,
  formatRelative,
  formatShortClock,
  formatWindow,
  quotaBuckets,
  remainingQuotaPercent,
  summaryQuotaBucket,
} from "./quotaView";

type SummaryProps = {
  accountLabel: string;
  compact?: boolean;
  detailId?: string;
  expanded?: boolean;
  locale: Locale;
  onToggle: () => void;
  quota: AccountQuota | null;
  refreshing: boolean;
  refreshError: string | null;
  supported: boolean;
  t: Translate;
};

const remainingLevelClass = (remaining: number | null) =>
  remaining === null
    ? ""
    : remaining <= 15
      ? " is-tight"
      : remaining <= 40
        ? " is-warn"
        : " is-healthy";

export function AccountQuotaSummary({
  accountLabel,
  compact = false,
  detailId,
  expanded = false,
  locale,
  onToggle,
  quota,
  refreshing,
  refreshError,
  supported,
  t,
}: SummaryProps) {
  const bucket = summaryQuotaBucket(quota);
  const extraBuckets = extraQuotaBuckets(quota);
  const windows = [bucket?.primary, bucket?.secondary].filter(
    (window): window is UsageWindow => Boolean(window),
  );

  return (
    <button
      type="button"
      className={`account-quota-summary${compact ? " is-compact" : ""}`}
      aria-label={t("quotaViewAccountDetails", { account: accountLabel })}
      aria-controls={detailId}
      aria-expanded={detailId ? expanded : undefined}
      onClick={onToggle}
    >
      {!compact && (
        <span className="account-quota-heading">
          <span className="account-quota-heading-label">
            {t("accountQuotaRemaining")}
            {bucket && bucket.id !== "codex" && (
              <span className="account-quota-model">
                {bucket.name ?? bucket.id}
              </span>
            )}
          </span>
          {refreshing ? (
            <RefreshCw
              size={13}
              className="quota-icon-spinning"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown size={13} aria-hidden="true" />
          )}
        </span>
      )}
      {supported && windows.length ? (
        <span className="account-quota-windows">
          {windows.map((window, index) => {
            const remaining = remainingQuotaPercent(window);
            const level = remainingLevelClass(remaining);
            const resetTitle = window.resetsAt
              ? t("quotaResetDetail", {
                  relative: formatRelative(window.resetsAt, locale),
                  date: formatDate(window.resetsAt, locale),
                })
              : undefined;
            return (
              <span
                className={`account-quota-window${level}`}
                key={index}
                title={resetTitle}
              >
                <span className="account-quota-values">
                  <span className="account-quota-window-meta">
                    <span className="account-quota-window-name">
                      {formatWindow(window.windowMinutes, t, true)}
                    </span>
                    {window.resetsAt && (
                      <small className="account-quota-reset-hint">
                        {compact
                          ? t("accountResetIn", {
                              relative: formatRelative(window.resetsAt, locale),
                            })
                          : t("accountResetClock", {
                              relative: formatRelative(window.resetsAt, locale),
                              clock: formatShortClock(window.resetsAt, locale),
                            })}
                      </small>
                    )}
                  </span>
                  <strong>{remaining === null ? "—" : `${remaining}%`}</strong>
                </span>
                {remaining !== null && (
                  <span className="account-quota-track" aria-hidden="true">
                    <span style={{ width: `${remaining}%` }} />
                  </span>
                )}
              </span>
            );
          })}
        </span>
      ) : (
        <span className="account-quota-empty">
          {t(
            !supported
              ? "accountQuotaUnsupported"
              : refreshing
                ? "queryingQuota"
                : refreshError || (quota && !quota.success)
                  ? "quotaQueryFailed"
                  : quota?.success
                    ? "accountQuotaNoWindows"
                    : "accountQuotaNotQueried",
          )}
        </span>
      )}
      {supported && extraBuckets.length > 0 && (
        <span className="account-extra-buckets">
          {extraBuckets.map((extra) => {
            const remaining = bucketMinRemainingPercent(extra);
            const level = remainingLevelClass(remaining);
            return (
              <span className={`account-extra-bucket${level}`} key={extra.id}>
                <span className="account-extra-bucket-name">
                  {extra.name ?? extra.id}
                </span>
                <strong>{remaining === null ? "—" : `${remaining}%`}</strong>
              </span>
            );
          })}
        </span>
      )}
      {supported && refreshError && windows.length > 0 && (
        <span className="account-quota-cache-note">
          {t("quotaCachedResult")}
        </span>
      )}
    </button>
  );
}

type DetailsProps = {
  accountId: string;
  detailId: string;
  expanded: boolean;
  locale: Locale;
  onOpenFullDetails?: (view: QuotaDetailView) => void;
  onRefresh: () => void;
  quota: AccountQuota | null;
  refreshing: boolean;
  refreshDisabled: boolean;
  refreshError: string | null;
  supported: boolean;
  t: Translate;
};

export function AccountQuotaDetails({
  accountId,
  detailId,
  expanded,
  locale,
  onOpenFullDetails,
  onRefresh,
  quota,
  refreshing,
  refreshDisabled,
  refreshError,
  supported,
  t,
}: DetailsProps) {
  const buckets = quota?.success ? quotaBuckets(quota) : [];
  return (
    <div className="account-quota-details" id={detailId} hidden={!expanded}>
      <div className="account-quota-detail-heading">
        <span>
          {formatPlan(quota?.planType ?? null) ?? t("quotaAccountDetails")}
        </span>
        <div className="account-quota-detail-actions">
          {onOpenFullDetails && supported && (
            <button
              type="button"
              className="text-button"
              onClick={() => onOpenFullDetails("usage")}
            >
              {t("accountFullDetailsAction")}
              <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="text-button"
            disabled={refreshDisabled || refreshing || !supported}
            onClick={onRefresh}
          >
            <RefreshCw
              size={14}
              className={refreshing ? "quota-icon-spinning" : ""}
              aria-hidden="true"
            />
            {t(refreshing ? "queryingQuota" : "refreshQuota")}
          </button>
        </div>
      </div>
      {!supported ? (
        <p>{t("quotaStorageUnsupportedHint")}</p>
      ) : (
        <>
          {refreshError && (
            <p className="account-quota-error" role="status">
              {quota?.success && `${t("quotaRefreshFailedCached")} `}
              {refreshError}
            </p>
          )}
          {buckets.map((bucket) => (
            <div className="account-quota-bucket" key={bucket.id}>
              {(buckets.length > 1 || bucket.id !== "codex") && (
                <strong>
                  {bucket.name ??
                    (bucket.id === "codex"
                      ? t("defaultCodexQuota")
                      : bucket.id)}
                </strong>
              )}
              {[bucket.primary, bucket.secondary].map((window, index) => {
                if (!window) return null;
                const remaining = remainingQuotaPercent(window);
                return (
                  <div className="account-quota-reset" key={index}>
                    <span>{formatWindow(window.windowMinutes, t, true)}</span>
                    <div>
                      <strong>
                        {remaining === null
                          ? t("unknown")
                          : t("accountQuotaRemainingPercent", {
                              percent: remaining,
                            })}
                      </strong>
                      <small>
                        {window.resetsAt
                          ? t("quotaResetDetail", {
                              relative: formatRelative(window.resetsAt, locale),
                              date: formatDate(window.resetsAt, locale),
                            })
                          : t("resetUnknown")}
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          {!buckets.some((bucket) => bucket.primary || bucket.secondary) &&
            !refreshError && (
              <p>
                {t(
                  refreshing
                    ? "quotaLoading"
                    : quota?.success
                      ? "noQuotaWindows"
                      : quota
                        ? "quotaQueryFailed"
                        : "quotaAccountNotLoaded",
                )}
              </p>
            )}
          {quota?.success && quota.resetCredits && (
            <div className="account-quota-reset">
              <span>{t("availableResetCredits")}</span>
              <strong>
                {t("resetCreditCount", {
                  count: quota.resetCredits.availableCount,
                })}
              </strong>
            </div>
          )}
          {quota && (
            <p>
              {t("quotaQueriedAt", {
                date: formatDate(quota.queriedAt, locale),
              })}
            </p>
          )}
        </>
      )}
      <p className="account-quota-id">
        {t("accountIdentifier")}: {accountId}
      </p>
    </div>
  );
}
