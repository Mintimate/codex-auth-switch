import { isPublicDemo } from "./runtime";
import { AccountFlow } from "./AccountFlow";
import { useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  Eye,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import {
  AccountQuotaDetails,
  AccountQuotaSummary,
} from "./AccountQuotaSummary";
import { QuotaDetailDialog } from "./QuotaDetailDialog";
import { Select } from "./Select";
import { SwitchAccountButton } from "./SwitchAccountButton";
import type {
  AccountQuota,
  AccountSummary,
  AppStatus,
  UsageWindow,
} from "./api";
import { localizeBackendError } from "./i18n";
import type { Locale, Translate } from "./i18n";
import { redactEmails } from "./privacy";
import type { QuotaDetailView } from "./quotaView";
import {
  compareQuotaNumbers,
  formatCount,
  formatDate,
  formatPlan,
  formatRelative,
  formatShortClock,
  formatWindow,
  minRemainingQuotaPercent,
  nextQuotaReset,
  quotaEvents,
  quotaLevel,
  recentDailySeries,
  recentTokenUsage,
  recommendSwitchAccount,
  remainingQuotaPercent,
  summarizeAccountPool,
  summaryQuotaBucket,
  yesterdayTokenUsage,
} from "./quotaView";
import {
  GuideButton,
  GuideInvitation,
  PageGuide,
  usePageGuide,
} from "./PageGuide";

const VIEW_MODE_STORAGE_KEY = "codex-auth-switch-accounts-view-mode";

type AccountSort = "default" | "available" | "recovery" | "sevenDays";
type AccountViewMode = "cards" | "list";

const shortId = (value: string) =>
  value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;

function readViewMode(): AccountViewMode {
  try {
    return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "list"
      ? "list"
      : "cards";
  } catch {
    return "cards";
  }
}

function saveViewMode(mode: AccountViewMode) {
  try {
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // 存储不可用时仅在本次会话内保持切换结果。
  }
}

type AccountsPageProps = {
  hostedLoginEnabled: boolean;
  busy: boolean;
  loading: boolean;
  locale: Locale;
  quotas: AccountQuota[] | null;
  quotaRefreshingIds: string[];
  quotaRefreshErrors: Record<string, string>;
  onRefreshQuota: (profileId: string) => void;
  switchingId: string | null;
  onImport: () => void;
  onOpenConfig: () => void;
  onOpenQuota?: () => void;
  onLogin: (label: string) => void;
  onRefresh: () => void;
  onRemove: (account: AccountSummary, displayLabel: string) => void;
  onRename: (account: AccountSummary) => void;
  onSave: (label: string) => void;
  onShare: (profileId: string, displayLabel: string) => void;
  onSwitch: (profileId: string) => void;
  autoRestart: boolean;
  privateMode: boolean;
  status: AppStatus | null;
  t: Translate;
};

function AccountMiniSparkline({
  locale,
  onClick,
  series,
  t,
}: {
  locale: Locale;
  onClick: () => void;
  series: { date: string; tokens: number }[];
  t: Translate;
}) {
  const maxTokens = Math.max(...series.map((item) => item.tokens), 0);
  const seriesSummary = series
    .map((item) => `${item.date.slice(5)}: ${formatCount(item.tokens, locale)}`)
    .join(" · ");
  const tooltip = t("accountSparklineTooltip", { series: seriesSummary });

  return (
    <button
      type="button"
      className="account-sparkline"
      aria-label={t("accountSparklineLabel")}
      data-tooltip={tooltip}
      data-tooltip-align="end"
      onClick={onClick}
    >
      {series.map((item, index) => {
        const ratio =
          maxTokens > 0 && item.tokens > 0
            ? Math.max(18, Math.round((item.tokens / maxTokens) * 100))
            : 0;
        const isLatest = index === series.length - 1;
        return (
          <span
            key={item.date}
            className={`account-sparkline-bar${item.tokens === 0 ? " is-zero" : ""}${isLatest ? " is-latest" : ""}`}
            style={ratio > 0 ? { height: `${ratio}%` } : undefined}
            aria-hidden="true"
          />
        );
      })}
    </button>
  );
}

function AccountsListSkeleton({ label }: { label: string }) {
  return (
    <div
      className="account-list account-list-skeleton"
      role="status"
      aria-live="polite"
    >
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: 4 }, (_, index) => (
        <article className="account-card account-card-skeleton" key={index}>
          <div className="account-card-header">
            <div className="account-identity">
              <span className="usage-skeleton-block skeleton-account-name" />
              <span className="usage-skeleton-block skeleton-account-email" />
            </div>
          </div>
          <span className="usage-skeleton-block skeleton-account-quota" />
          <div className="account-actions account-skeleton-actions">
            <span className="usage-skeleton-block" />
            <span className="usage-skeleton-block" />
            <span className="usage-skeleton-block" />
          </div>
        </article>
      ))}
    </div>
  );
}

export function AccountsPage({
  hostedLoginEnabled,
  busy,
  loading,
  locale,
  quotas,
  quotaRefreshingIds,
  quotaRefreshErrors,
  onRefreshQuota,
  switchingId,
  onImport,
  onOpenConfig,
  onOpenQuota,
  onLogin,
  onRefresh,
  onRemove,
  onRename,
  onSave,
  onShare,
  onSwitch,
  autoRestart,
  privateMode,
  status,
  t,
}: AccountsPageProps) {
  const [expandedQuotaIds, setExpandedQuotaIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [sort, setSort] = useState<AccountSort>("default");
  const [viewMode, setViewMode] = useState<AccountViewMode>(readViewMode);
  const [detailDialog, setDetailDialog] = useState<{
    id: string;
    view: QuotaDetailView;
  } | null>(null);

  const accounts = status?.accounts ?? [];
  const active = accounts.find((account) => account.active) ?? null;
  const guideReady = !loading && Boolean(status) && !busy;
  const guide = usePageGuide({
    page: "accounts",
    variant: !status?.supported
      ? "setup"
      : accounts.length
        ? "overview"
        : "empty",
    ready: guideReady,
    automatic: accounts.length === 0,
  });
  const guideSteps = !status?.supported
    ? [
        {
          target: '[data-guide="accounts-current"]',
          title: t("accountsGuideCurrentTitle"),
          description: t("accountsGuideCurrentDescription"),
        },
        {
          target: '[data-guide="accounts-setup"]',
          title: t("accountsGuideStorageTitle"),
          description: t("accountsGuideStorageDescription"),
        },
      ]
    : accounts.length
      ? [
          {
            target: '[data-guide="accounts-current"]',
            title: t("accountsGuideCurrentTitle"),
            description: t("accountsGuideCurrentDescription"),
          },
          {
            target: '[data-guide="accounts-add-actions"]',
            title: t("accountsGuideAddTitle"),
            description: t(
              hostedLoginEnabled
                ? "accountsGuideAddHostedDescription"
                : "accountsGuideAddDescription",
            ),
          },
          {
            target: '[data-guide="accounts-list"] .account-quota-summary',
            title: t("accountsGuideQuotaTitle"),
            interactive: true,
            description: t("accountsGuideQuotaDescription"),
          },
          {
            target: '[data-guide="accounts-switch-actions"]',
            title: t("accountsGuideSwitchTitle"),
            description: t(
              autoRestart
                ? "accountsGuideSwitchRestartDescription"
                : "accountsGuideSwitchDescription",
            ),
          },
        ]
      : [
          {
            target: '[data-guide="accounts-current"]',
            title: t("accountsGuideCurrentTitle"),
            description: t("accountsGuideCurrentDescription"),
          },
          {
            target: status.activeAccountId
              ? '[data-guide="accounts-save"]'
              : '[data-guide="accounts-add"]',
            title: t(
              status.activeAccountId
                ? "accountsGuideSaveTitle"
                : "accountsGuideFirstLoginTitle",
            ),
            description: t(
              status.activeAccountId
                ? "accountsGuideSaveDescription"
                : hostedLoginEnabled
                  ? "accountsGuideFirstLoginHostedDescription"
                  : "accountsGuideFirstLoginDescription",
            ),
          },
        ];

  const switchGuideAccount =
    accounts.find((account) => !account.active || account.pendingLogin) ??
    accounts[0];
  const allQuotasExpanded =
    accounts.length > 0 &&
    accounts.every((account) => expandedQuotaIds.has(account.id));
  const toggleAllLabel = t(
    allQuotasExpanded ? "collapseAllAccountDetails" : "expandAllAccountDetails",
  );
  const byProfile = new Map(accounts.map((account) => [account.id, account]));
  const quotasByProfile = new Map(
    quotas?.map((quota) => [quota.profileId, quota]),
  );
  const visibleQuotas = (quotas ?? []).flatMap((quota) => {
    const account = byProfile.get(quota.profileId);
    return account ? [{ ...quota, label: account.label }] : [];
  });
  const activeQuota = active ? (quotasByProfile.get(active.id) ?? null) : null;
  const activePlan = formatPlan(activeQuota?.planType ?? null);
  const activeBucket = summaryQuotaBucket(activeQuota);
  const activeWindows = [activeBucket?.primary, activeBucket?.secondary].filter(
    (window): window is UsageWindow => Boolean(window),
  );
  const pool = summarizeAccountPool(accounts, visibleQuotas);
  const nextResetEvent =
    quotaEvents(
      visibleQuotas.filter((quota) => quota.success),
      t,
    ).find((event) => event.kind === "reset") ?? null;
  const recommendedSwitch = status?.supported
    ? recommendSwitchAccount(accounts, visibleQuotas)
    : null;
  const unsavedCurrentLogin = Boolean(
    status?.supported && status.activeAccountId && !active,
  );
  const quotaRefreshing = quotaRefreshingIds.length > 0;
  const refreshingAccounts = loading || quotaRefreshing;
  const displayLabel = (value: string) =>
    privateMode ? redactEmails(value, t("emailHidden")) : value;

  const accountRows = accounts
    .map((account, index) => {
      const accountLabel = displayLabel(account.label);
      const emailDisplay = account.email
        ? privateMode
          ? t("emailHidden")
          : account.email
        : t("emailUnavailable");
      const emailTitle =
        account.email && !privateMode ? account.email : undefined;
      const quota = quotasByProfile.get(account.id) ?? null;
      const planLabel = formatPlan(quota?.planType ?? null);
      const level = quota ? quotaLevel(quota) : ("unknown" as const);
      const minRemaining = minRemainingQuotaPercent(quota);
      const recovery = nextQuotaReset(quota);
      const usageBuckets = quota?.success
        ? (quota.officialUsage?.dailyUsageBuckets ?? [])
        : [];
      const yesterdayUsage = usageBuckets.length
        ? yesterdayTokenUsage(usageBuckets)
        : null;
      const yesterdayTokens = yesterdayUsage?.tokens ?? null;
      const yesterdayDate = yesterdayUsage?.iso.slice(5) ?? null;
      const sevenDayTokens = usageBuckets.length
        ? (recentTokenUsage(usageBuckets, 7)?.tokens ?? null)
        : null;
      const sparkline = usageBuckets.length
        ? recentDailySeries(usageBuckets, 7)
        : null;
      const resetCredits =
        quota?.success && quota.resetCredits?.availableCount
          ? quota.resetCredits.availableCount
          : null;
      const earliestResetExpiry =
        quota?.success && quota.resetCredits?.expiresAt.length
          ? Math.min(...quota.resetCredits.expiresAt)
          : null;
      const rawError = quotaRefreshErrors[account.id] ?? quota?.error;
      const refreshError = rawError
        ? displayLabel(localizeBackendError(rawError, locale))
        : null;
      const refreshing = quotaRefreshingIds.includes(account.id);

      return {
        index,
        account,
        accountLabel,
        emailDisplay,
        emailTitle,
        quota,
        planLabel,
        level,
        minRemaining,
        recovery,
        yesterdayTokens,
        yesterdayDate,
        sevenDayTokens,
        sparkline,
        resetCredits,
        earliestResetExpiry,
        refreshError,
        refreshing,
      };
    })
    .sort((left, right) => {
      if (sort === "default") return left.index - right.index;
      if (sort === "available")
        return (
          compareQuotaNumbers(left.minRemaining, right.minRemaining, true) ||
          left.index - right.index
        );
      if (sort === "recovery")
        return (
          compareQuotaNumbers(left.recovery, right.recovery, false) ||
          left.index - right.index
        );
      return (
        compareQuotaNumbers(left.sevenDayTokens, right.sevenDayTokens, true) ||
        left.index - right.index
      );
    });

  const activeEmailDisplay = active?.email
    ? privateMode
      ? t("emailHidden")
      : active.email
    : status?.activeAccountId
      ? t("accountDetected", {
          id: shortId(status.activeAccountId),
        })
      : t("noChatGptLogin");
  const activeEmailTitle =
    active?.email && !privateMode ? active.email : undefined;

  const selectedDetailAccount = detailDialog
    ? (byProfile.get(detailDialog.id) ?? null)
    : null;
  const selectedDetailQuota = selectedDetailAccount
    ? (quotasByProfile.get(selectedDetailAccount.id) ?? null)
    : null;
  const selectedDetailRawError = selectedDetailAccount
    ? (quotaRefreshErrors[selectedDetailAccount.id] ??
      selectedDetailQuota?.error ??
      null)
    : null;

  const updateViewMode = (nextMode: AccountViewMode) => {
    setViewMode(nextMode);
    saveViewMode(nextMode);
  };

  const toggleQuotaExpanded = (accountId: string) => {
    setExpandedQuotaIds((current) => {
      const next = new Set(current);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  };

  return (
    <div
      id="accounts-panel"
      className="accounts-page"
      role="tabpanel"
      aria-label={t("accountsTab")}
      aria-busy={switchingId !== null}
    >
      <GuideInvitation guide={guide} t={t} />
      <section className="hero-card">
        <div className="hero-top">
          <div className="hero-copy" data-guide="accounts-current">
            <div className="hero-login-status">
              <span className="eyebrow">{t("currentLogin")}</span>
              <span
                className={`status-orb ${status?.activeAccountId ? "online" : "offline"}`}
                role="img"
                aria-label={
                  status?.activeAccountId ? t("loggedIn") : t("loggedOut")
                }
              />
              {activePlan && (
                <span className="account-plan-badge">{activePlan}</span>
              )}
            </div>
            <div className="hero-identity-row">
              <h2 title={active ? displayLabel(active.label) : undefined}>
                {active
                  ? displayLabel(active.label)
                  : t("currentAccountUnsaved")}
              </h2>
              {status?.supported && activeWindows.length > 0 && (
                <div className="hero-quota-pills">
                  {activeWindows.map((window, index) => {
                    const remaining = remainingQuotaPercent(window);
                    const level =
                      remaining === null
                        ? ""
                        : remaining <= 15
                          ? " is-tight"
                          : remaining <= 40
                            ? " is-warn"
                            : " is-healthy";
                    return (
                      <span className={`hero-quota-pill${level}`} key={index}>
                        <span>
                          {formatWindow(window.windowMinutes, t, true)}
                        </span>
                        <strong>
                          {remaining === null ? "—" : `${remaining}%`}
                        </strong>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
            <p className="hero-email" title={activeEmailTitle}>
              {activeEmailDisplay}
            </p>
          </div>
          <div className="hero-actions" data-guide="accounts-add-actions">
            <button
              data-guide="accounts-save"
              className={`button ${unsavedCurrentLogin ? "primary" : "secondary subtle"} hero-action`}
              title={t(
                active?.pendingLogin
                  ? "saveCurrentPendingHint"
                  : "saveCurrentLoginHint",
              )}
              aria-label={t("saveCurrentLogin")}
              disabled={
                isPublicDemo ||
                busy ||
                !status?.activeAccountId ||
                active?.pendingLogin ||
                !status.supported
              }
              onClick={() => onSave(active?.label ?? t("workAccount"))}
            >
              <Save size={15} aria-hidden="true" />
              {t("saveCurrentLoginCompact")}
            </button>
            <button
              data-guide="accounts-add"
              className={`button ${unsavedCurrentLogin ? "secondary" : "primary"} hero-action`}
              aria-describedby={
                accounts.length === 0 ? "add-account-guide" : undefined
              }
              title={t(
                hostedLoginEnabled
                  ? "loginNewAccountHint"
                  : "oauthLoginNewAccountHint",
              )}
              disabled={isPublicDemo || busy || !status}
              onClick={() =>
                onLogin(
                  t("numberedAccount", {
                    number: (status?.accounts.length ?? 0) + 1,
                  }),
                )
              }
            >
              <Plus size={15} aria-hidden="true" />
              {t("loginNewAccount")}
            </button>
            <button
              className="button secondary hero-action"
              aria-label={t("importAuth")}
              title={t("importAuthHint")}
              disabled={isPublicDemo || busy || !status?.supported}
              onClick={onImport}
            >
              <Download size={15} aria-hidden="true" />
              {t("importAuthCompact")}
            </button>
          </div>
        </div>

        {status?.supported && accounts.length > 0 && (
          <div className="hero-overview-strip">
            <div
              className={`hero-kpi${recommendedSwitch ? " is-recommend" : pool.tightCount > 0 ? " is-tight" : ""}`}
            >
              <span className="hero-kpi-label">
                {t(
                  recommendedSwitch
                    ? "accountPoolRecommend"
                    : "accountPoolHealth",
                )}
              </span>
              {recommendedSwitch ? (
                <div className="hero-kpi-recommend-row">
                  <strong
                    className="hero-kpi-value is-truncate"
                    title={displayLabel(recommendedSwitch.account.label)}
                  >
                    {displayLabel(recommendedSwitch.account.label)}
                  </strong>
                  <button
                    type="button"
                    className="hero-kpi-switch-btn"
                    disabled={isPublicDemo || busy}
                    onClick={() => onSwitch(recommendedSwitch.account.id)}
                  >
                    {t("switchAccountShort")}
                  </button>
                </div>
              ) : (
                <strong className="hero-kpi-value">
                  {pool.successful > 0
                    ? t("accountPoolHealthyRatio", {
                        healthy: pool.healthyCount,
                        total: pool.totalAccounts,
                      })
                    : "—"}
                </strong>
              )}
              <small className="hero-kpi-sub">
                {recommendedSwitch
                  ? t("accountPoolRecommendHint", {
                      percent: recommendedSwitch.remaining,
                    })
                  : pool.successful === 0
                    ? t("quotaLoadedCount", {
                        count: pool.successful,
                        total: pool.totalAccounts,
                      })
                    : pool.attentionCount + pool.tightCount > 0
                      ? t("accountPoolAttentionSummary", {
                          attention: pool.attentionCount + pool.tightCount,
                          loaded: pool.successful,
                        })
                      : t("accountPoolAllHealthy")}
              </small>
            </div>

            {onOpenQuota ? (
              <button
                type="button"
                className="hero-kpi is-interactive"
                aria-label={t("accountOpenQuotaOverview")}
                data-tooltip={t("accountOpenAiUsageTooltip")}
                onClick={onOpenQuota}
              >
                <span className="hero-kpi-label">
                  {t("accountPool7dUsage")}
                  <ArrowUpRight size={13} aria-hidden="true" />
                </span>
                <strong className="hero-kpi-value">
                  {formatCount(pool.sevenDays.tokens, locale)}
                </strong>
                <small className="hero-kpi-sub">
                  {pool.yesterday.tokens !== null ||
                  pool.thirtyDays.tokens !== null
                    ? t("accountPoolUsageDetail", {
                        yesterday: formatCount(pool.yesterday.tokens, locale),
                        thirtyDays: formatCount(pool.thirtyDays.tokens, locale),
                      })
                    : t("noDailyTokenUsage")}
                </small>
              </button>
            ) : (
              <div
                className="hero-kpi"
                data-tooltip={t("accountOpenAiUsageTooltip")}
                tabIndex={0}
              >
                <span className="hero-kpi-label">
                  {t("accountPool7dUsage")}
                </span>
                <strong className="hero-kpi-value">
                  {formatCount(pool.sevenDays.tokens, locale)}
                </strong>
                <small className="hero-kpi-sub">
                  {pool.yesterday.tokens !== null ||
                  pool.thirtyDays.tokens !== null
                    ? t("accountPoolUsageDetail", {
                        yesterday: formatCount(pool.yesterday.tokens, locale),
                        thirtyDays: formatCount(pool.thirtyDays.tokens, locale),
                      })
                    : t("noDailyTokenUsage")}
                </small>
              </div>
            )}

            <div className="hero-kpi">
              <span className="hero-kpi-label">
                {t("accountPoolNextReset")}
              </span>
              <strong className="hero-kpi-value">
                {nextResetEvent
                  ? formatRelative(nextResetEvent.at, locale)
                  : "—"}
              </strong>
              <small
                className="hero-kpi-sub"
                title={
                  nextResetEvent
                    ? formatDate(nextResetEvent.at, locale)
                    : undefined
                }
              >
                {nextResetEvent
                  ? t("accountPoolNextResetDetail", {
                      account: displayLabel(nextResetEvent.accountLabel),
                      clock: formatShortClock(nextResetEvent.at, locale),
                    })
                  : t("accountNoPendingReset")}
              </small>
            </div>

            <div className="hero-kpi">
              <span className="hero-kpi-label">
                {t("availableResetCredits")}
              </span>
              <strong className="hero-kpi-value">
                {pool.credits === null
                  ? "—"
                  : t("resetCreditCount", { count: pool.credits })}
              </strong>
              <small
                className="hero-kpi-sub"
                title={
                  pool.earliestCreditExpiry
                    ? t("resetCreditExpiresAt", {
                        date: formatDate(
                          pool.earliestCreditExpiry,
                          locale,
                          true,
                        ),
                      })
                    : undefined
                }
              >
                {pool.earliestCreditExpiry
                  ? t("resetCreditExpiresAt", {
                      date: formatDate(
                        pool.earliestCreditExpiry,
                        locale,
                        false,
                      ),
                    })
                  : t("quotaCreditCoverage", {
                      count: pool.creditAccounts,
                      total: pool.totalAccounts,
                    })}
              </small>
            </div>
          </div>
        )}

        {accounts.length === 0 && (
          <details className="hero-login-guide">
            <summary>
              {t("accountAddGuideLabel")}
              <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <p id="add-account-guide">
              {t(
                hostedLoginEnabled ? "accountAddGuide" : "oauthAccountAddGuide",
              )}
            </p>
          </details>
        )}
      </section>

      {status && !status.supported && accounts.length > 0 && (
        <section className="empty-state" data-guide="accounts-setup">
          <h3>{t("accountsGuideStorageTitle")}</h3>
          <p>{t("accountsGuideStorageDescription")}</p>
          <div className="empty-state-actions">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={onOpenConfig}
            >
              {t("accountsOpenConfig")}
            </button>
          </div>
        </section>
      )}

      <section
        className="accounts-section"
        aria-labelledby="saved-accounts-title"
      >
        <div className="accounts-section-heading">
          <div className="accounts-heading-title">
            <h2 id="saved-accounts-title">{t("savedAccounts")}</h2>
            {accounts.length > 0 && (
              <span className="accounts-count-badge">{accounts.length}</span>
            )}
          </div>
          <div
            className="account-list-toolbar"
            role="group"
            aria-label={t("accountListActions")}
          >
            {accounts.length > 1 && (
              <>
                <Select
                  className="account-sort-select"
                  aria-label={t("quotaSortAccounts")}
                  value={sort}
                  onChange={(event) =>
                    setSort(event.target.value as AccountSort)
                  }
                >
                  <option value="default">{t("quotaSortDefault")}</option>
                  <option value="available">{t("quotaSortAvailable")}</option>
                  <option value="recovery">{t("quotaSortRecovery")}</option>
                  <option value="sevenDays">{t("quotaSortSevenDays")}</option>
                </Select>
                <div
                  className="account-view-toggle"
                  role="group"
                  aria-label={t("accountViewModeLabel")}
                >
                  <button
                    type="button"
                    className={`account-view-button${viewMode === "cards" ? " active" : ""}`}
                    aria-pressed={viewMode === "cards"}
                    aria-label={t("accountViewCards")}
                    title={t("accountViewCards")}
                    onClick={() => updateViewMode("cards")}
                  >
                    <LayoutGrid size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`account-view-button${viewMode === "list" ? " active" : ""}`}
                    aria-pressed={viewMode === "list"}
                    aria-label={t("accountViewList")}
                    title={t("accountViewList")}
                    onClick={() => updateViewMode("list")}
                  >
                    <List size={15} aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
            <GuideButton onClick={guide.start} disabled={!guideReady} t={t} />
            {viewMode === "cards" && (
              <button
                type="button"
                className={`text-button account-toolbar-button ${allQuotasExpanded ? "active" : ""}`}
                title={toggleAllLabel}
                aria-label={toggleAllLabel}
                disabled={loading || accounts.length === 0}
                onClick={() =>
                  setExpandedQuotaIds(
                    allQuotasExpanded
                      ? new Set()
                      : new Set(accounts.map((account) => account.id)),
                  )
                }
              >
                {allQuotasExpanded ? (
                  <ChevronsDownUp size={18} aria-hidden="true" />
                ) : (
                  <ChevronsUpDown size={18} aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              className="text-button account-toolbar-button"
              title={t(refreshingAccounts ? "refreshing" : "refresh")}
              aria-label={t(refreshingAccounts ? "refreshing" : "refresh")}
              aria-busy={refreshingAccounts}
              disabled={busy || quotaRefreshing}
              onClick={onRefresh}
            >
              <RefreshCw
                size={18}
                className={refreshingAccounts ? "quota-icon-spinning" : ""}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {loading ? (
          <AccountsListSkeleton label={t("loadingStatus")} />
        ) : status?.accounts.length ? (
          viewMode === "list" ? (
            <div
              className="account-compact-list"
              data-guide="accounts-list"
              role="list"
            >
              {accountRows.map((row) => {
                const {
                  account,
                  accountLabel,
                  emailDisplay,
                  emailTitle,
                  quota,
                  planLabel,
                  level,
                  yesterdayTokens,
                  yesterdayDate,
                  sevenDayTokens,
                  sparkline,
                  resetCredits,
                  earliestResetExpiry,
                  refreshError,
                  refreshing,
                } = row;
                const yesterdayTooltip = yesterdayDate
                  ? t("accountYesterdayTooltip", { date: yesterdayDate })
                  : t("accountOpenAiUsageTooltip");
                return (
                  <article
                    className={`account-compact-row${account.active ? " active" : ""}`}
                    key={account.id}
                    role="listitem"
                  >
                    <div className="account-compact-identity">
                      <div className="account-title-row">
                        <span
                          className={`account-status-dot level-${level}${account.active ? " is-active" : ""}`}
                          aria-hidden="true"
                        />
                        <h3 title={accountLabel}>{accountLabel}</h3>
                        {planLabel && (
                          <span className="account-plan-badge">
                            {planLabel}
                          </span>
                        )}
                        {account.pendingLogin && (
                          <span className="active-badge">
                            {t("hostedPendingSwitch")}
                          </span>
                        )}
                        {account.active && (
                          <span className="active-badge">{t("current")}</span>
                        )}
                      </div>
                      <p className="account-email" title={emailTitle}>
                        {emailDisplay}
                      </p>
                    </div>

                    <div className="account-compact-quota">
                      <AccountQuotaSummary
                        accountLabel={accountLabel}
                        compact
                        locale={locale}
                        onToggle={() =>
                          setDetailDialog({ id: account.id, view: "quota" })
                        }
                        quota={quota}
                        refreshing={refreshing}
                        refreshError={refreshError}
                        supported={status.supported}
                        t={t}
                      />
                    </div>

                    <div className="account-compact-usage">
                      <div className="account-compact-metrics">
                        {yesterdayTokens !== null && (
                          <span
                            className="account-metric-chip"
                            data-tooltip={yesterdayTooltip}
                            data-tooltip-align="start"
                            aria-label={`${t("accountYesterdayLabel")} ${formatCount(yesterdayTokens, locale)} · ${yesterdayTooltip}`}
                            tabIndex={0}
                          >
                            <span>{t("accountYesterdayLabel")}</span>
                            <strong>
                              {formatCount(yesterdayTokens, locale)}
                            </strong>
                          </span>
                        )}
                        {sevenDayTokens !== null && (
                          <span
                            className="account-metric-chip"
                            data-tooltip={t("account7dTooltip")}
                            data-tooltip-align="start"
                            aria-label={`${t("account7dLabel")} ${formatCount(sevenDayTokens, locale)} · ${t("account7dTooltip")}`}
                            tabIndex={0}
                          >
                            <span>{t("account7dLabel")}</span>
                            <strong>
                              {formatCount(sevenDayTokens, locale)}
                            </strong>
                          </span>
                        )}
                        {resetCredits !== null && (
                          <span
                            className="account-metric-chip is-credit"
                            title={
                              earliestResetExpiry
                                ? t("resetCreditExpiresAt", {
                                    date: formatDate(
                                      earliestResetExpiry,
                                      locale,
                                      true,
                                    ),
                                  })
                                : undefined
                            }
                          >
                            <span>{t("accountResetCreditLabel")}</span>
                            <strong>
                              {t("resetCreditCount", { count: resetCredits })}
                            </strong>
                          </span>
                        )}
                        {yesterdayTokens === null &&
                          sevenDayTokens === null &&
                          resetCredits === null && (
                            <span className="account-meta-time">—</span>
                          )}
                      </div>
                      {sparkline && (
                        <AccountMiniSparkline
                          locale={locale}
                          series={sparkline}
                          t={t}
                          onClick={() =>
                            setDetailDialog({ id: account.id, view: "usage" })
                          }
                        />
                      )}
                    </div>

                    <div
                      className="account-compact-actions"
                      data-guide={
                        account.id === switchGuideAccount?.id
                          ? "accounts-switch-actions"
                          : undefined
                      }
                    >
                      {!account.active || account.pendingLogin ? (
                        <SwitchAccountButton
                          disabled={isPublicDemo || busy || !status.supported}
                          switching={switchingId === account.id}
                          onClick={() => onSwitch(account.id)}
                          restart={autoRestart}
                          t={t}
                        />
                      ) : (
                        <span className="account-active-indicator">
                          <span
                            className="account-active-dot"
                            aria-hidden="true"
                          />
                          {t("accountActiveNow")}
                        </span>
                      )}
                      <div className="account-compact-icon-group">
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("refreshAccountQuota")}
                          aria-label={t("refreshAccountQuotaLabel", {
                            account: accountLabel,
                          })}
                          disabled={busy || refreshing || !status.supported}
                          onClick={() => onRefreshQuota(account.id)}
                        >
                          <RefreshCw
                            size={15}
                            className={refreshing ? "quota-icon-spinning" : ""}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("quotaViewDetails")}
                          aria-label={t("quotaViewAccountDetails", {
                            account: accountLabel,
                          })}
                          disabled={!status.supported}
                          onClick={() =>
                            setDetailDialog({ id: account.id, view: "quota" })
                          }
                        >
                          <Eye size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("shareAuth")}
                          aria-label={t("shareAuth")}
                          disabled={isPublicDemo || busy || !status.supported}
                          onClick={() => onShare(account.id, accountLabel)}
                        >
                          <QrCode size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("rename")}
                          aria-label={t("rename")}
                          disabled={isPublicDemo || busy}
                          onClick={() => onRename(account)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="account-action account-icon-action danger"
                          title={t("removeFromVault")}
                          aria-label={t("removeFromVault")}
                          disabled={isPublicDemo || busy}
                          onClick={() => onRemove(account, accountLabel)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div
              className={`account-list ${allQuotasExpanded ? "all-expanded" : ""}`}
              data-guide="accounts-list"
            >
              {accountRows.map((row) => {
                const {
                  account,
                  accountLabel,
                  emailDisplay,
                  emailTitle,
                  quota,
                  planLabel,
                  level,
                  yesterdayTokens,
                  yesterdayDate,
                  sevenDayTokens,
                  sparkline,
                  resetCredits,
                  earliestResetExpiry,
                  refreshError,
                  refreshing,
                } = row;
                const expanded = expandedQuotaIds.has(account.id);
                const detailId = `account-quota-${account.id}`;
                const yesterdayTooltip = yesterdayDate
                  ? t("accountYesterdayTooltip", { date: yesterdayDate })
                  : t("accountOpenAiUsageTooltip");
                const hasMetricsBand =
                  status.supported &&
                  (yesterdayTokens !== null ||
                    sevenDayTokens !== null ||
                    resetCredits !== null ||
                    sparkline !== null);

                return (
                  <article
                    className={`account-card ${account.active ? "active" : ""}`}
                    key={account.id}
                  >
                    <div className="account-card-header">
                      <div className="account-identity">
                        <div className="account-title-row">
                          <span
                            className={`account-status-dot level-${level}${account.active ? " is-active" : ""}`}
                            aria-hidden="true"
                          />
                          <h3 title={accountLabel}>{accountLabel}</h3>
                          {planLabel && (
                            <span className="account-plan-badge">
                              {planLabel}
                            </span>
                          )}
                          {account.pendingLogin && (
                            <span className="active-badge">
                              {t("hostedPendingSwitch")}
                            </span>
                          )}
                          {account.active && (
                            <span className="active-badge">{t("current")}</span>
                          )}
                        </div>
                        <p className="account-email" title={emailTitle}>
                          {emailDisplay}
                        </p>
                      </div>
                      <div className="account-header-tools">
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("refreshAccountQuota")}
                          aria-label={t("refreshAccountQuotaLabel", {
                            account: accountLabel,
                          })}
                          disabled={busy || refreshing || !status.supported}
                          onClick={() => onRefreshQuota(account.id)}
                        >
                          <RefreshCw
                            size={15}
                            className={refreshing ? "quota-icon-spinning" : ""}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("quotaViewDetails")}
                          aria-label={t("quotaViewAccountDetails", {
                            account: accountLabel,
                          })}
                          disabled={!status.supported}
                          onClick={() =>
                            setDetailDialog({ id: account.id, view: "quota" })
                          }
                        >
                          <Eye size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="account-card-body">
                      <AccountQuotaSummary
                        accountLabel={accountLabel}
                        detailId={detailId}
                        expanded={expanded}
                        locale={locale}
                        onToggle={() => toggleQuotaExpanded(account.id)}
                        quota={quota}
                        refreshing={refreshing}
                        refreshError={refreshError}
                        supported={status.supported}
                        t={t}
                      />

                      {hasMetricsBand && (
                        <div className="account-metrics-band">
                          <div className="account-metrics-pills">
                            {yesterdayTokens !== null && (
                              <span
                                className="account-metric-chip"
                                data-tooltip={yesterdayTooltip}
                                data-tooltip-align="start"
                                aria-label={`${t("accountYesterdayLabel")} ${formatCount(yesterdayTokens, locale)} · ${yesterdayTooltip}`}
                                tabIndex={0}
                              >
                                <span>{t("accountYesterdayLabel")}</span>
                                <strong>
                                  {formatCount(yesterdayTokens, locale)}
                                </strong>
                              </span>
                            )}
                            {sevenDayTokens !== null && (
                              <span
                                className="account-metric-chip"
                                data-tooltip={t("account7dTooltip")}
                                data-tooltip-align="start"
                                aria-label={`${t("account7dLabel")} ${formatCount(sevenDayTokens, locale)} · ${t("account7dTooltip")}`}
                                tabIndex={0}
                              >
                                <span>{t("account7dLabel")}</span>
                                <strong>
                                  {formatCount(sevenDayTokens, locale)}
                                </strong>
                              </span>
                            )}
                            {resetCredits !== null && (
                              <span
                                className="account-metric-chip is-credit"
                                title={
                                  earliestResetExpiry
                                    ? t("resetCreditExpiresAt", {
                                        date: formatDate(
                                          earliestResetExpiry,
                                          locale,
                                          true,
                                        ),
                                      })
                                    : undefined
                                }
                              >
                                <span>{t("accountResetCreditLabel")}</span>
                                <strong>
                                  {t("resetCreditCount", {
                                    count: resetCredits,
                                  })}
                                </strong>
                              </span>
                            )}
                          </div>
                          {sparkline && (
                            <AccountMiniSparkline
                              locale={locale}
                              series={sparkline}
                              t={t}
                              onClick={() =>
                                setDetailDialog({
                                  id: account.id,
                                  view: "usage",
                                })
                              }
                            />
                          )}
                        </div>
                      )}
                    </div>

                    <div
                      className="account-actions"
                      data-guide={
                        account.id === switchGuideAccount?.id
                          ? "accounts-switch-actions"
                          : undefined
                      }
                    >
                      {!account.active || account.pendingLogin ? (
                        <SwitchAccountButton
                          disabled={isPublicDemo || busy || !status.supported}
                          switching={switchingId === account.id}
                          onClick={() => onSwitch(account.id)}
                          restart={autoRestart}
                          t={t}
                        />
                      ) : (
                        <span className="account-active-indicator">
                          <span
                            className="account-active-dot"
                            aria-hidden="true"
                          />
                          {t("accountActiveNow")}
                        </span>
                      )}
                      <div className="account-actions-right">
                        {quota?.queriedAt && (
                          <span
                            className="account-meta-time"
                            title={t("quotaQueriedAt", {
                              date: formatDate(quota.queriedAt, locale),
                            })}
                          >
                            {t("accountUpdatedRelative", {
                              relative: formatRelative(quota.queriedAt, locale),
                            })}
                          </span>
                        )}
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("shareAuth")}
                          aria-label={t("shareAuth")}
                          disabled={isPublicDemo || busy || !status.supported}
                          onClick={() => onShare(account.id, accountLabel)}
                        >
                          <QrCode size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="account-action account-icon-action"
                          title={t("rename")}
                          aria-label={t("rename")}
                          disabled={isPublicDemo || busy}
                          onClick={() => onRename(account)}
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="account-action account-icon-action danger"
                          title={t("removeFromVault")}
                          aria-label={t("removeFromVault")}
                          disabled={isPublicDemo || busy}
                          onClick={() => onRemove(account, accountLabel)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <AccountQuotaDetails
                      accountId={account.accountId}
                      detailId={detailId}
                      expanded={expanded}
                      locale={locale}
                      onOpenFullDetails={(view) =>
                        setDetailDialog({ id: account.id, view })
                      }
                      onRefresh={() => onRefreshQuota(account.id)}
                      quota={quota}
                      refreshing={refreshing}
                      refreshDisabled={busy}
                      refreshError={refreshError}
                      supported={status.supported}
                      t={t}
                    />
                  </article>
                );
              })}
            </div>
          )
        ) : (
          <div
            className="empty-state"
            data-guide={
              status && !status.supported ? "accounts-setup" : undefined
            }
          >
            <div className="empty-icon">+</div>
            <h3>
              {t(
                !status
                  ? "accountsStatusUnavailable"
                  : !status.supported
                    ? "accountsGuideStorageTitle"
                    : "noSavedAccounts",
              )}
            </h3>
            <p>
              {t(
                !status
                  ? "accountsStatusUnavailableHint"
                  : !status.supported
                    ? "accountsGuideStorageDescription"
                    : status.activeAccountId
                      ? "accountsEmptySaveHint"
                      : "accountsEmptyLoginHint",
              )}
            </p>
            <div className="empty-state-actions">
              {!status ? (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={onRefresh}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  {t("refresh")}
                </button>
              ) : !status.supported ? (
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={onOpenConfig}
                >
                  {t("accountsOpenConfig")}
                </button>
              ) : status.activeAccountId ? (
                <button
                  type="button"
                  className="button primary"
                  disabled={isPublicDemo || busy}
                  onClick={() => onSave(t("workAccount"))}
                >
                  <Save size={16} aria-hidden="true" />
                  {t("saveCurrentLogin")}
                </button>
              ) : (
                <button
                  type="button"
                  className="button primary"
                  disabled={isPublicDemo || busy}
                  onClick={() => onLogin(t("numberedAccount", { number: 1 }))}
                >
                  <Plus size={16} aria-hidden="true" />
                  {t("loginNewAccount")}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <AccountFlow
        activeLabel={active ? displayLabel(active.label) : null}
        autoRestart={autoRestart}
        defaultExpanded={accounts.length === 0}
        privateMode={privateMode}
        status={status}
        t={t}
      />

      {selectedDetailAccount && detailDialog && (
        <QuotaDetailDialog
          accounts={accounts}
          account={selectedDetailAccount}
          activeAccountId={status?.activeAccountId ?? null}
          displayLabel={displayLabel}
          locale={locale}
          t={t}
          initialView={detailDialog.view}
          onAccountChange={(nextId) =>
            setDetailDialog((current) =>
              current ? { ...current, id: nextId } : null,
            )
          }
          onClose={() => setDetailDialog(null)}
          quota={selectedDetailQuota}
          refreshing={quotaRefreshingIds.includes(selectedDetailAccount.id)}
          refreshError={
            selectedDetailRawError
              ? displayLabel(
                  localizeBackendError(selectedDetailRawError, locale),
                )
              : null
          }
          onRefresh={() => onRefreshQuota(selectedDetailAccount.id)}
        />
      )}

      <PageGuide guide={guide} steps={guideSteps} t={t} />
    </div>
  );
}
