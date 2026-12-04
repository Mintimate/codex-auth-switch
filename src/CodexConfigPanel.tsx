import { isPublicDemo } from "./runtime";
import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, Copy, FileCode2 } from "lucide-react";
import {
  CodexConfigChoice,
  CodexConfigKey,
  CodexContextMode,
  CodexManagedConfig,
  getCodexManagedConfig,
  setCodexConfigChoice,
  setCodexContextMode,
} from "./api";
import { localizeBackendError, Locale, Translate } from "./i18n";
import {
  GuideButton,
  GuideInvitation,
  PageGuide,
  usePageGuide,
} from "./PageGuide";

type Option = { label: string; value: string; danger?: boolean };

const CONFIG_TOML_KEYS: Record<CodexConfigKey, string> = {
  credentialStorage: "cli_auth_credentials_store",
  approvalPolicy: "approval_policy",
  sandboxMode: "sandbox_mode",
  serviceTier: "service_tier",
  reasoningEffort: "model_reasoning_effort",
  reasoningSummary: "model_reasoning_summary",
  modelVerbosity: "model_verbosity",
  personality: "personality",
  webSearch: "web_search",
};

const CONFIG_PREVIEW_ORDER: CodexConfigKey[] = [
  "credentialStorage",
  "approvalPolicy",
  "sandboxMode",
  "serviceTier",
  "reasoningEffort",
  "reasoningSummary",
  "modelVerbosity",
  "personality",
  "webSearch",
];

function ConfigChoiceControl({
  customLabel,
  disabled,
  label,
  onChange,
  options,
  value,
}: {
  customLabel: string;
  disabled: boolean;
  label: string;
  onChange: (value: string) => void;
  options: Option[];
  value: string;
}) {
  const visibleOptions =
    value === "custom"
      ? [...options, { label: customLabel, value: "custom" }]
      : options;
  return (
    <div
      className="settings-segmented config-choice-control"
      role="group"
      aria-label={label}
    >
      {visibleOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`${value === option.value ? "active" : ""}${option.danger ? " is-danger" : ""}`}
          aria-pressed={value === option.value}
          disabled={disabled || option.value === "custom"}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const choiceLine = (key: string, choice: CodexConfigChoice, t: Translate) => {
  if (choice.value === "default") {
    return `# ${key} ${t("configChoiceDefaultPreview")}`;
  }
  if (choice.value === "custom") {
    return `# ${key} ${t("configChoiceCustomPreview")}`;
  }
  return `${key} = "${choice.value}"`;
};

export function CodexConfigPanel({
  locale,
  onCredentialStorageChange,
  t,
}: {
  locale: Locale;
  onCredentialStorageChange: () => Promise<void>;
  t: Translate;
}) {
  const [config, setConfig] = useState<CodexManagedConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const guideReady = !loading && savingKey === null && Boolean(config || error);
  const guide = usePageGuide({
    page: "config",
    variant: error ? "error" : "overview",
    ready: guideReady,
  });
  const guideSteps = error
    ? [
        {
          target: '[data-guide="config-error"]',
          title: t("configGuideErrorTitle"),
          description: t("configGuideErrorDescription"),
          interactive: true,
        },
      ]
    : [
        {
          target: '[data-guide="config-credentialStorage"]',
          title: t("configGuideStorageTitle"),
          description: t("configGuideStorageDescription"),
        },
        {
          target: '[data-guide="config-context"]',
          title: t("configGuideContextTitle"),
          description: t("configGuideContextDescription"),
        },
        {
          target: '[data-guide="config-reasoningEffort"]',
          title: t("configGuideOutputTitle"),
          description: t("configGuideOutputDescription"),
        },
        {
          target: '[data-guide="config-webSearch"]',
          title: t("configGuideSearchTitle"),
          description: t("configGuideSearchDescription"),
        },
      ];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setConfig(await getCodexManagedConfig());
    } catch (reason) {
      setError(
        localizeBackendError(
          reason instanceof Error ? reason.message : String(reason),
          locale,
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeChoice = async (key: CodexConfigKey, value: string) => {
    if (!config || config[key].value === value || value === "custom") return;
    setSavingKey(key);
    setError(null);
    try {
      const nextConfig = await setCodexConfigChoice(key, value);
      setConfig(nextConfig);
      if (key === "credentialStorage") {
        await onCredentialStorageChange();
      }
    } catch (reason) {
      setError(
        localizeBackendError(
          reason instanceof Error ? reason.message : String(reason),
          locale,
        ),
      );
    } finally {
      setSavingKey(null);
    }
  };

  const changeContext = async (mode: string) => {
    if (!config || mode === "custom" || config.context.mode === mode) return;
    setSavingKey("context");
    setError(null);
    try {
      const context = await setCodexContextMode(
        mode as Exclude<CodexContextMode, "custom">,
      );
      setConfig((current) => (current ? { ...current, context } : current));
    } catch (reason) {
      setError(
        localizeBackendError(
          reason instanceof Error ? reason.message : String(reason),
          locale,
        ),
      );
    } finally {
      setSavingKey(null);
    }
  };

  const contextOptions: Option[] = [
    { label: t("contextModeDefault"), value: "default" },
    { label: t("contextModeOneMillion"), value: "oneMillion" },
  ];

  const activeOverrideCount = config
    ? CONFIG_PREVIEW_ORDER.filter((key) => config[key].value !== "default")
        .length + (config.context.mode !== "default" ? 1 : 0)
    : 0;

  const fullTomlPreview = config
    ? [
        ...CONFIG_PREVIEW_ORDER.map((key) =>
          choiceLine(CONFIG_TOML_KEYS[key], config[key], t),
        ),
        config.context.contextWindow === null
          ? `# model_context_window ${t("contextConfigValueNotSet")}`
          : `model_context_window = ${config.context.contextWindow}`,
        config.context.autoCompactTokenLimit === null
          ? `# model_auto_compact_token_limit ${t("contextConfigValueNotSet")}`
          : `model_auto_compact_token_limit = ${config.context.autoCompactTokenLimit}`,
      ].join("\n")
    : `# ${t("contextConfigLoading")}`;

  const copyTomlPreview = async () => {
    try {
      await navigator.clipboard.writeText(fullTomlPreview);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略剪贴板权限拒绝。
    }
  };

  const actualChoiceValue = (choice: CodexConfigChoice) => {
    if (choice.value === "default") return t("configUseDefault");
    if (choice.value === "custom") return t("contextModeCustom");
    return `= "${choice.value}"`;
  };

  const actualContextValue = config
    ? config.context.contextWindow === null &&
      config.context.autoCompactTokenLimit === null
      ? t("configUseDefault")
      : `${config.context.contextWindow ?? "—"} / ${config.context.autoCompactTokenLimit ?? "—"}`
    : "…";

  const row = (
    key: CodexConfigKey,
    title: string,
    hint: string,
    options: Option[],
  ) => (
    <div className="settings-row config-row" data-guide={`config-${key}`}>
      <div className="config-row-copy">
        <div className="config-row-title">
          <strong>{title}</strong>
          <code className="config-key-tag">{CONFIG_TOML_KEYS[key]}</code>
        </div>
        <span>{hint}</span>
      </div>
      <div className="config-row-control">
        <ConfigChoiceControl
          customLabel={t("contextModeCustom")}
          disabled={isPublicDemo || loading || savingKey !== null || !config}
          label={title}
          options={options}
          value={config?.[key].value ?? "default"}
          onChange={(value) => void changeChoice(key, value)}
        />
        <code
          className={`config-actual-value${config && config[key].value !== "default" ? " is-set" : ""}`}
        >
          {config ? actualChoiceValue(config[key]) : "…"}
        </code>
      </div>
    </div>
  );

  return (
    <div className="settings-page config-page">
      <header className="page-heading page-heading-with-guide">
        <div>
          <span className="eyebrow">config.toml</span>
          <h2>{t("codexConfigPageTitle")}</h2>
          <p>{t("codexConfigPageDescription")}</p>
        </div>
        <GuideButton onClick={guide.start} disabled={!guideReady} t={t} />
      </header>
      {!error && <GuideInvitation guide={guide} t={t} />}

      {error && (
        <section
          className="alert error"
          data-guide="config-error"
          role="status"
        >
          <strong>{t("operationFailed")}</strong>
          <span>{error}</span>
          <button
            type="button"
            className="text-button"
            disabled={loading || savingKey !== null}
            onClick={() => void load()}
          >
            {t("configGuideReload")}
          </button>
        </section>
      )}

      <div className="settings-grid">
        <section className="settings-group">
          <div className="settings-group-heading">
            <h3>{t("configModelPerformance")}</h3>
            <p>{t("configModelPerformanceHint")}</p>
          </div>
          <div className="settings-row config-row" data-guide="config-context">
            <div className="config-row-copy">
              <div className="config-row-title">
                <strong>{t("contextWindow")}</strong>
                <code className="config-key-tag">model_context_window</code>
              </div>
              <span>{t("contextConfigPageHint")}</span>
            </div>
            <div className="config-row-control">
              <ConfigChoiceControl
                customLabel={t("contextModeCustom")}
                disabled={
                  isPublicDemo || loading || savingKey !== null || !config
                }
                label={t("contextWindow")}
                options={contextOptions}
                value={config?.context.mode ?? "default"}
                onChange={(value) => void changeContext(value)}
              />
              <code
                className={`config-actual-value${config && config.context.mode !== "default" ? " is-set" : ""}`}
              >
                {actualContextValue}
              </code>
            </div>
          </div>
          {row("serviceTier", t("serviceTier"), t("serviceTierHint"), [
            { label: t("configUseDefault"), value: "default" },
            { label: t("serviceTierFast"), value: "fast" },
            { label: t("serviceTierFlex"), value: "flex" },
          ])}
          {row(
            "reasoningEffort",
            t("reasoningEffort"),
            t("reasoningEffortHint"),
            [
              { label: t("configUseDefault"), value: "default" },
              { label: t("reasoningMinimal"), value: "minimal" },
              { label: t("reasoningLow"), value: "low" },
              { label: t("reasoningMedium"), value: "medium" },
              { label: t("reasoningHigh"), value: "high" },
              { label: t("reasoningXHigh"), value: "xhigh" },
            ],
          )}
        </section>

        <section className="settings-group">
          <div className="settings-group-heading">
            <h3>{t("configSecurityAndAccount")}</h3>
            <p>{t("configSecurityAndAccountHint")}</p>
          </div>
          {row(
            "credentialStorage",
            t("credentialStorageMode"),
            config?.credentialStorage.value === "file" ||
              config?.credentialStorage.value === "default"
              ? t("credentialStorageFileHint")
              : t("credentialStorageModeHint"),
            [
              { label: t("configUseDefault"), value: "default" },
              { label: t("credentialStorageFile"), value: "file" },
              { label: t("credentialStorageAuto"), value: "auto" },
              { label: t("credentialStorageKeyring"), value: "keyring" },
            ],
          )}
          {row("approvalPolicy", t("approvalPolicy"), t("approvalPolicyHint"), [
            { label: t("configUseDefault"), value: "default" },
            { label: t("approvalOnRequest"), value: "on-request" },
            { label: t("approvalGranular"), value: "granular" },
            { label: t("approvalNever"), value: "never", danger: true },
          ])}
          {row("sandboxMode", t("sandboxMode"), t("sandboxModeHint"), [
            { label: t("configUseDefault"), value: "default" },
            { label: t("sandboxReadOnly"), value: "read-only" },
            { label: t("sandboxWorkspaceWrite"), value: "workspace-write" },
            {
              label: t("sandboxDangerFull"),
              value: "danger-full-access",
              danger: true,
            },
          ])}
        </section>

        <section className="settings-group">
          <div className="settings-group-heading">
            <h3>{t("configOutputAndTools")}</h3>
            <p>{t("configOutputAndToolsHint")}</p>
          </div>
          {row(
            "reasoningSummary",
            t("reasoningSummary"),
            t("reasoningSummaryHint"),
            [
              { label: t("configUseDefault"), value: "default" },
              { label: t("configAuto"), value: "auto" },
              { label: t("summaryConcise"), value: "concise" },
              { label: t("summaryDetailed"), value: "detailed" },
              { label: t("configNone"), value: "none" },
            ],
          )}
          {row("modelVerbosity", t("modelVerbosity"), t("modelVerbosityHint"), [
            { label: t("configUseDefault"), value: "default" },
            { label: t("reasoningLow"), value: "low" },
            { label: t("reasoningMedium"), value: "medium" },
            { label: t("reasoningHigh"), value: "high" },
          ])}
          {row("personality", t("personalityMode"), t("personalityModeHint"), [
            { label: t("configUseDefault"), value: "default" },
            { label: t("personalityPragmatic"), value: "pragmatic" },
            { label: t("personalityFriendly"), value: "friendly" },
            { label: t("configNone"), value: "none" },
          ])}
          {row("webSearch", t("webSearchMode"), t("webSearchModeHint"), [
            { label: t("configUseDefault"), value: "default" },
            { label: t("webSearchDisabled"), value: "disabled" },
            { label: t("webSearchCached"), value: "cached" },
            { label: t("webSearchIndexed"), value: "indexed" },
            { label: t("webSearchLive"), value: "live" },
          ])}
        </section>

        <details className="config-toml-card">
          <summary>
            <span className="config-toml-summary-title">
              <FileCode2 size={16} aria-hidden="true" />
              <strong>{t("configTomlPreviewTitle")}</strong>
              {config && (
                <span className="config-override-badge">
                  {t("configActiveOverrides", { count: activeOverrideCount })}
                </span>
              )}
            </span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="config-toml-body">
            <div className="config-toml-toolbar">
              <span>{t("configTomlPreviewHint")}</span>
              <button
                type="button"
                className="text-button config-copy-button"
                disabled={!config}
                onClick={() => void copyTomlPreview()}
              >
                {copied ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                {t(copied ? "configTomlCopied" : "configTomlCopy")}
              </button>
            </div>
            <pre className="config-toml-pre">
              <code>{fullTomlPreview}</code>
            </pre>
          </div>
        </details>
      </div>
      <PageGuide guide={guide} steps={guideSteps} t={t} />
    </div>
  );
}
