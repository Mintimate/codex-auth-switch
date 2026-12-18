import { Select } from "./Select";
import { useEffect, useId, useState } from "react";
import { isPublicDemo } from "./runtime";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Info,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { ExternalLink } from "./ExternalLink";
import { getModelPrices } from "./api";
import type {
  AccountQuota,
  AccountSummary,
  ModelPrice,
  ModelPrices,
} from "./api";
import { QuotaUsageNotice } from "./QuotaUsageNotice";
import type { Locale, Translate } from "./i18n";
import { DEFAULT_REFERENCE_MODEL } from "./quotaCost";
import { QuotaCostPeriod } from "./QuotaCostPeriod";
import { GuideSpotlight } from "./PageGuide";
import { summarizeQuotas } from "./quotaView";

const modelOrder = new Intl.Collator("en", { numeric: true });

const periods = [
  { key: "sevenDays", labelKey: "last7Days", days: 7 },
  { key: "thirtyDays", labelKey: "last30Days", days: 30 },
] as const;

const tourSteps = [
  {
    target: '[data-cost-tour="account"]',
    title: "costTourAccountTitle",
    description: "costTourAccountBody",
  },
  {
    target: '[data-cost-tour="model"]',
    title: "costTourModelTitle",
    description: "costTourModelBody",
  },
  {
    target: '[data-cost-tour="presets"]',
    title: "costTourPresetTitle",
    description: "costTourPresetBody",
  },
  {
    target: '[data-cost-tour="result"] > :first-child .cost-period-overview',
    title: "costTourResultTitle",
    description: "costTourResultBody",
  },
] as const;

// 便于比较费用的假设起点，不是任务类型的实测平均值。
const taskPresets = [
  {
    label: "costPresetCoding",
    hint: "costPresetCodingHint",
    description: "costPresetCodingDescription",
    input: 99,
    cache: 90,
  },
  {
    label: "costPresetGeneral",
    hint: "costPresetGeneralHint",
    description: "costPresetGeneralDescription",
    input: 90,
    cache: 50,
  },
  {
    label: "costPresetFresh",
    hint: "costPresetFreshHint",
    description: "costPresetFreshDescription",
    input: 80,
    cache: 0,
  },
] as const;

function RatioControl({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="cost-ratio-control">
      <label htmlFor={id}>{label}</label>
      <div className="cost-ratio-inputs">
        <input
          id={id}
          type="range"
          min="0"
          max="100"
          step="0.1"
          value={value}
          onChange={(event) => {
            setDraft(null);
            onChange(Number(event.target.value));
          }}
          aria-valuetext={label}
        />
        <span className="cost-percent-input">
          <input
            type="number"
            min="0"
            max="100"
            step="0.1"
            value={draft ?? value}
            aria-label={label}
            onBlur={() => setDraft(null)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            onChange={(event) => {
              setDraft(event.target.value);
              const next = event.target.valueAsNumber;
              if (Number.isFinite(next) && next >= 0 && next <= 100)
                onChange(Math.round(next * 10) / 10);
            }}
          />
          <span aria-hidden="true">%</span>
        </span>
      </div>
    </div>
  );
}

function formatRateTag(
  price: ModelPrice,
  rate: Intl.NumberFormat,
  t: Translate,
) {
  return price.cachedInput === null
    ? t("costRateTagNoCache", {
        input: rate.format(price.input),
        output: rate.format(price.output),
      })
    : t("costRateTag", {
        input: rate.format(price.input),
        cached: rate.format(price.cachedInput),
        output: rate.format(price.output),
      });
}

export function QuotaCostPanel({
  accounts,
  quotas,
  refreshErrors,
  usageLoading,
  onRefreshUsage,
  guideOpen,
  onCloseGuide,
  displayLabel,
  locale,
  t,
}: {
  accounts: AccountSummary[];
  quotas: AccountQuota[];
  refreshErrors: Record<string, string>;
  usageLoading: boolean;
  onRefreshUsage: () => void;
  guideOpen: boolean;
  onCloseGuide: () => void;
  displayLabel: (label: string) => string;
  locale: Locale;
  t: Translate;
}) {
  const id = useId();
  const [tourStep, setTourStep] = useState(0);
  const [pricing, setPricing] = useState<ModelPrices | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [profileId, setProfileId] = useState("");
  const [model, setModel] = useState(DEFAULT_REFERENCE_MODEL);
  const [comparisonModel, setComparisonModel] = useState("");
  const [inputPercent, setInputPercent] = useState<number>(
    taskPresets[0].input,
  );
  const [cachePercent, setCachePercent] = useState<number>(
    taskPresets[0].cache,
  );
  const selectedPreset = taskPresets.find(
    (preset) => preset.input === inputPercent && preset.cache === cachePercent,
  );
  const selectedId = accounts.some((account) => account.id === profileId)
    ? profileId
    : "";
  const selectedQuotas = selectedId
    ? quotas.filter((quota) => quota.profileId === selectedId)
    : quotas;
  const summary = summarizeQuotas(selectedQuotas);
  const hasUsage = periods.some(({ key }) => summary[key].tokens !== null);
  const accountCount = selectedId
    ? 1
    : new Set(accounts.map((account) => account.accountId)).size;
  const stale = selectedQuotas.some(
    (quota) => quota.success && refreshErrors[quota.profileId],
  );
  const prices = pricing?.prices ?? [];
  const sortedPrices = [...prices].sort((a, b) =>
    modelOrder.compare(b.model, a.model),
  );
  const selectedPrice = prices.find((price) => price.model === model);
  const comparisonPrice = prices.find(
    (price) => price.model === comparisonModel,
  );
  const activePrices = [
    selectedPrice ? { badge: "A", price: selectedPrice } : null,
    comparisonPrice && comparisonPrice !== selectedPrice
      ? { badge: "B", price: comparisonPrice }
      : null,
  ].filter(Boolean) as { badge: string; price: ModelPrice }[];

  useEffect(() => {
    if (guideOpen) setTourStep(0);
  }, [guideOpen]);

  useEffect(() => {
    let cancelled = false;
    void getModelPrices()
      .then((value) => {
        if (!cancelled) setPricing(value);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function refresh() {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    try {
      setPricing(await getModelPrices(true));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const rate = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const formatMoney = (value: number | null | undefined) =>
    value == null
      ? "—"
      : value > 0 && value < 0.01
        ? `< ${money.format(0.01)}`
        : money.format(value);

  const noCacheRateModels = activePrices.filter(
    ({ price }) =>
      price.cachedInput === null &&
      cachePercent > 0 &&
      inputPercent > 0 &&
      periods.some(({ key }) => (summary[key].tokens ?? 0) > 0),
  );

  return (
    <section className="quota-cost-panel" aria-label={t("costTitle")}>
      <QuotaUsageNotice quotas={selectedQuotas} locale={locale} t={t} />

      <div className="cost-setup-card">
        <div className="cost-scope-row" data-cost-tour="account">
          <span className="cost-row-label" id={`${id}-account-label`}>
            {t("costAccountScope")}
          </span>
          {accounts.length <= 4 ? (
            <div
              className="cost-account-pills"
              role="group"
              aria-labelledby={`${id}-account-label`}
            >
              <button
                type="button"
                className="cost-pill-option"
                aria-pressed={selectedId === ""}
                onClick={() => setProfileId("")}
              >
                {t("quotaActivityAllAccounts")}
              </button>
              {accounts.map((account) => (
                <button
                  type="button"
                  key={account.id}
                  className="cost-pill-option"
                  aria-pressed={selectedId === account.id}
                  onClick={() => setProfileId(account.id)}
                >
                  {displayLabel(account.label)}
                </button>
              ))}
            </div>
          ) : (
            <div className="cost-account-select">
              <Select
                id={`${id}-account`}
                aria-labelledby={`${id}-account-label`}
                value={selectedId}
                onChange={(event) => setProfileId(event.target.value)}
              >
                <option value="">{t("quotaActivityAllAccounts")}</option>
                {accounts.map((account) => (
                  <option value={account.id} key={account.id}>
                    {displayLabel(account.label)}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        <div className="cost-models-block">
          <div className="cost-model-row" data-cost-tour="model">
            <label className="cost-row-label" htmlFor={`${id}-model`}>
              {compareOpen || comparisonPrice ? (
                <span className="cost-model-badge is-a">A</span>
              ) : null}
              {t("costReferenceModel")}
            </label>
            <div className="cost-model-controls">
              <div className="cost-model-select">
                <Select
                  id={`${id}-model`}
                  value={selectedPrice?.model ?? ""}
                  disabled={!prices.length}
                  onChange={(event) => {
                    setModel(event.target.value);
                    if (guideOpen && tourStep === 1 && event.target.value)
                      setTourStep(2);
                  }}
                >
                  <option value="">
                    {t(
                      loading && !prices.length
                        ? "costLoading"
                        : "costChooseModel",
                    )}
                  </option>
                  {sortedPrices.map((price) => (
                    <option value={price.model} key={price.model}>
                      {price.model}
                    </option>
                  ))}
                </Select>
              </div>
              {selectedPrice && (
                <span className="cost-rate-inline">
                  {formatRateTag(selectedPrice, rate, t)}
                </span>
              )}
              {!compareOpen && !comparisonPrice && (
                <button
                  type="button"
                  className="cost-add-compare"
                  disabled={!prices.length}
                  onClick={() => setCompareOpen(true)}
                >
                  <Plus size={14} aria-hidden="true" />
                  {t("costAddComparison")}
                </button>
              )}
            </div>
          </div>

          {(compareOpen || comparisonPrice) && (
            <div
              className="cost-model-row is-comparison"
              data-cost-tour="comparison"
            >
              <label className="cost-row-label" htmlFor={`${id}-comparison`}>
                <span className="cost-model-badge">B</span>
                {t("costComparisonModel")}
              </label>
              <div className="cost-model-controls">
                <div className="cost-model-select">
                  <Select
                    id={`${id}-comparison`}
                    value={comparisonPrice?.model ?? ""}
                    disabled={!prices.length}
                    onChange={(event) => setComparisonModel(event.target.value)}
                  >
                    <option value="">{t("costChooseComparison")}</option>
                    {sortedPrices.map((price) => (
                      <option value={price.model} key={price.model}>
                        {price.model}
                      </option>
                    ))}
                  </Select>
                </div>
                {comparisonPrice && (
                  <span className="cost-rate-inline">
                    {formatRateTag(comparisonPrice, rate, t)}
                  </span>
                )}
                <div className="cost-compare-actions">
                  {comparisonPrice && (
                    <button
                      type="button"
                      className="text-button cost-swap"
                      disabled={!selectedPrice}
                      onClick={() => {
                        setModel(comparisonModel);
                        setComparisonModel(model);
                      }}
                    >
                      <ArrowLeftRight size={13} aria-hidden="true" />
                      {t("costSwapModels")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-button cost-remove-compare"
                    aria-label={t("costRemoveComparison")}
                    title={t("costRemoveComparison")}
                    onClick={() => {
                      setComparisonModel("");
                      setCompareOpen(false);
                    }}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <fieldset className="cost-presets">
          <div className="cost-presets-header">
            <legend>{t("costTaskPresets")}</legend>
            <button
              type="button"
              className={`cost-ratio-toggle${!selectedPreset || advancedOpen ? " is-active" : ""}`}
              aria-expanded={advancedOpen}
              aria-controls={`${id}-ratio-drawer`}
              onClick={() => setAdvancedOpen((open) => !open)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>
                {!selectedPreset
                  ? t("costCustomRatioBadge", {
                      input: percent.format(inputPercent),
                      cache: percent.format(cachePercent),
                    })
                  : t("costAdjustRatios")}
              </span>
            </button>
          </div>
          <div className="cost-preset-options" data-cost-tour="presets">
            {taskPresets.map((preset) => (
              <button
                type="button"
                className="cost-preset"
                key={preset.label}
                aria-pressed={selectedPreset === preset}
                onClick={() => {
                  setInputPercent(preset.input);
                  setCachePercent(preset.cache);
                  if (guideOpen && tourStep === 2) setTourStep(3);
                }}
              >
                <span className="cost-preset-title">
                  <strong>{t(preset.label)}</strong>
                  <Check size={15} aria-hidden="true" />
                </span>
                <span className="cost-preset-desc">
                  {t(preset.description)}
                </span>
                <span className="cost-preset-ratios">
                  {t("costPresetBadge", {
                    input: percent.format(preset.input),
                    cache: percent.format(preset.cache),
                  })}
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        {advancedOpen && (
          <div id={`${id}-ratio-drawer`} className="cost-ratio-drawer">
            <div className="cost-controls">
              <RatioControl
                id={`${id}-input`}
                label={t("costInputRatio", {
                  input: percent.format(inputPercent),
                  output: percent.format(100 - inputPercent),
                })}
                value={inputPercent}
                onChange={setInputPercent}
              />
              <RatioControl
                id={`${id}-cache`}
                label={t("costCacheRatio", {
                  cache: percent.format(cachePercent),
                })}
                value={cachePercent}
                onChange={setCachePercent}
              />
            </div>
            <p className="cost-note">{t("costCacheRatioHint")}</p>
            <p className="cost-preset-hint">
              {t(selectedPreset?.hint ?? "costPresetCustomHint")}
            </p>
          </div>
        )}
      </div>

      {(stale ||
        failed ||
        pricing?.warning ||
        noCacheRateModels.length > 0) && (
        <div className="cost-banners">
          {stale && (
            <div className="cost-banner" role="status">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{t("costStaleUsage")}</span>
            </div>
          )}
          {(failed || pricing?.warning) && (
            <div className="cost-banner" role="status">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                {t(
                  failed
                    ? "costLoadFailed"
                    : pricing?.warning === "cacheWriteFailed"
                      ? "costCacheWriteFailed"
                      : "costRefreshFailed",
                )}
              </span>
            </div>
          )}
          {noCacheRateModels.map(({ price }) => (
            <div className="cost-banner" key={price.model} role="status">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>
                {price.model} · {t("costNoCacheRate")}
              </span>
              <button
                type="button"
                className="text-button"
                onClick={() => setCachePercent(0)}
              >
                {t("costUseNoCache")}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="cost-results" aria-busy={usageLoading}>
        <div className="cost-results-heading">
          <h3>{t("costResultsTitle")}</h3>
          <p className="cost-note">
            {t("costPresetRatios", {
              input: percent.format(inputPercent),
              cache: percent.format(cachePercent),
            })}
          </p>
        </div>
        {!hasUsage ? (
          <div
            className="cost-empty-state"
            data-cost-tour="result"
            role="status"
          >
            <strong>
              {t(usageLoading ? "costLoadingUsage" : "costUsageMissingTitle")}
            </strong>
            <p>{t("costNoQuotaUsage")}</p>
            <button
              type="button"
              className="button secondary"
              disabled={usageLoading}
              onClick={onRefreshUsage}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {t(usageLoading ? "costLoadingUsage" : "costRefreshUsage")}
            </button>
          </div>
        ) : !selectedPrice ? (
          <div
            className="cost-empty-state"
            data-cost-tour="result"
            role="status"
          >
            <strong>{t("costModelRequired")}</strong>
            <p>{t("costLiveEstimateHint")}</p>
          </div>
        ) : (
          <div className="cost-periods" data-cost-tour="result">
            {periods.map(({ key, labelKey, days }) => (
              <QuotaCostPeriod
                key={key}
                title={t(labelKey)}
                days={days}
                usage={summary[key]}
                accountCount={accountCount}
                referencePrice={selectedPrice}
                comparisonPrice={comparisonPrice}
                inputPercent={inputPercent}
                cachePercent={cachePercent}
                formatMoney={formatMoney}
                locale={locale}
                t={t}
              />
            ))}
          </div>
        )}
      </div>

      <footer className="cost-footer">
        <div className="cost-guide-note">
          <Info size={16} aria-hidden="true" />
          <p>{t("costResultGuide")}</p>
        </div>
        {comparisonPrice && (
          <p className="cost-note">{t("costComparisonHint")}</p>
        )}
        <div className="cost-footer-meta">
          <details className="cost-details">
            <summary>{t("costDetails")}</summary>
            <div className="cost-details-body">
              <p className="cost-note">{t("costModelGuide")}</p>
              <p className="cost-note">{t("costUsagePeriodHint")}</p>
              <p className="cost-note">{t("costAssumptionsHint")}</p>
              <p className="cost-note">{t("costScenariosHint")}</p>
              {activePrices.map(({ price }) => (
                <p className="cost-note" key={price.model}>
                  {t("costSelectedRates", {
                    model: price.model,
                    input: rate.format(price.input),
                    cached:
                      price.cachedInput === null
                        ? "—"
                        : rate.format(price.cachedInput),
                    output: rate.format(price.output),
                  })}
                </p>
              ))}
              <p className="cost-note">{t("costDisclaimer")}</p>
              <p className="cost-note">{t("costRatesHint")}</p>
              <div className="cost-source">
                <ExternalLink
                  className="text-button"
                  href="https://developers.openai.com/api/docs/pricing"
                  onOpen={() => setLinkFailed(false)}
                  onOpenError={() => setLinkFailed(true)}
                >
                  {t("costSource")}
                </ExternalLink>
                <ExternalLink
                  className="text-button"
                  href="https://developers.openai.com/api/docs/guides/prompt-caching#multi-turn-agent"
                  onOpen={() => setLinkFailed(false)}
                  onOpenError={() => setLinkFailed(true)}
                >
                  {t("costCacheSource")}
                </ExternalLink>
              </div>
              {linkFailed && (
                <p className="cost-warning" role="status">
                  {t("costLinkFailed")}
                </p>
              )}
            </div>
          </details>
          <div className="cost-pricing-status">
            <span>
              {pricing
                ? t(
                    pricing.source === "bundled"
                      ? "costBundledDate"
                      : "costUpdatedDate",
                    {
                      date: new Date(pricing.updatedAt * 1000).toLocaleString(
                        locale,
                      ),
                    },
                  )
                : t(loading ? "costLoading" : "costPricesUnavailable")}
            </span>
            <button
              type="button"
              className="text-button cost-refresh"
              disabled={isPublicDemo || loading}
              title={isPublicDemo ? t("demoDesktopOnly") : undefined}
              onClick={() => void refresh()}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {t(loading ? "costLoading" : "costRefresh")}
            </button>
          </div>
        </div>
      </footer>

      {guideOpen && (
        <GuideSpotlight
          targetSelector={
            tourStep === 3 && (!hasUsage || !selectedPrice)
              ? '[data-cost-tour="result"]'
              : tourSteps[tourStep].target
          }
          step={tourStep}
          total={tourSteps.length}
          title={t(tourSteps[tourStep].title)}
          description={t(tourSteps[tourStep].description)}
          hint={
            (tourStep === 0 || tourStep === 3) && !hasUsage
              ? t("costUsageRequired")
              : tourStep === 1 && !selectedPrice
                ? t("costModelRequired")
                : undefined
          }
          nextDisabled={tourStep === 1 && !selectedPrice}
          action={
            (tourStep === 0 || tourStep === 3) && !hasUsage
              ? {
                  label: t(
                    usageLoading ? "costLoadingUsage" : "costRefreshUsage",
                  ),
                  onClick: onRefreshUsage,
                  disabled: usageLoading,
                }
              : tourStep === 1 && !prices.length
                ? {
                    label: t(loading ? "costLoading" : "costRefresh"),
                    onClick: () => void refresh(),
                    disabled: isPublicDemo || loading,
                  }
                : undefined
          }
          onNext={() =>
            tourStep === tourSteps.length - 1
              ? onCloseGuide()
              : setTourStep(tourStep + 1)
          }
          onPrevious={
            tourStep > 0 ? () => setTourStep(tourStep - 1) : undefined
          }
          onClose={onCloseGuide}
          t={t}
        />
      )}
    </section>
  );
}
