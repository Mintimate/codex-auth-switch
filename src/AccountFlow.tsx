import {
  ArrowRight,
  ChevronDown,
  Database,
  EyeOff,
  FileCheck2,
  HardDrive,
  KeyRound,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { useState } from "react";
import { AppStatus } from "./api";
import { Translate } from "./i18n";
import { SceneCat } from "./SceneCat";

const FLOW_EXPANDED_STORAGE_KEY = "codex-auth-switch-account-flow-expanded-v3";
let sessionFlowExpanded: boolean | undefined;

function readFlowExpanded(defaultExpanded: boolean) {
  if (sessionFlowExpanded !== undefined) return sessionFlowExpanded;
  try {
    const stored = window.localStorage.getItem(FLOW_EXPANDED_STORAGE_KEY);
    if (stored === "true") return true;
    if (stored === "false") return false;
    return defaultExpanded;
  } catch {
    return defaultExpanded;
  }
}

function saveFlowExpanded(expanded: boolean) {
  // 优先记住本次运行的选择，避免存储写入失败后切页读回旧值。
  sessionFlowExpanded = expanded;
  try {
    window.localStorage.setItem(FLOW_EXPANDED_STORAGE_KEY, String(expanded));
  } catch {
    // 无法持久化时仍允许展开、收起，并在本次运行内保留选择。
  }
}

const fileNameOf = (path: string | undefined, fallback: string) => {
  if (!path) return fallback;
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.at(-1) ?? fallback;
};

type AccountFlowProps = {
  activeLabel: string | null;
  autoRestart?: boolean;
  defaultExpanded?: boolean;
  privateMode?: boolean;
  status: AppStatus | null;
  t: Translate;
};

type FlowIconKind =
  "account" | "switch" | "pairing" | "browser" | "file" | "codex";

function FlowIcon({ kind }: { kind: FlowIconKind }) {
  if (kind === "account") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="3.4" />
        <path d="M5.7 19c.7-4 2.8-6 6.3-6s5.6 2 6.3 6" />
      </svg>
    );
  }
  if (kind === "pairing") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
        <path d="M7 9.2h.1M10.3 9.2h.1M7 13h4M14.5 12l2 1.7-2 1.7" />
      </svg>
    );
  }
  if (kind === "browser") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <path d="M3 8h18M7 6h.1M10 6h.1M8 14l2.3 2.2L16.5 11" />
      </svg>
    );
  }
  if (kind === "switch") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 7h12M15 4l3 3-3 3M18 17H6M9 14l-3 3 3 3" />
      </svg>
    );
  }
  if (kind === "file") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 3.5h7l4 4V20H7zM14 3.5V8h4" />
        <path d="M10 12h5M10 15.5h5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.7 4.2a7.8 7.8 0 0 1 9.6 3.1M19.7 9.6a7.8 7.8 0 0 1-2.2 9.1M15.4 20.1a7.8 7.8 0 0 1-9.7-3M4.3 14.7A7.8 7.8 0 0 1 6.5 5.6" />
      <circle cx="12" cy="12" r="3.2" />
    </svg>
  );
}

function FlowArrow() {
  return (
    <svg className="flow-arrow" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2 8h11M9.5 4.5 13 8l-3.5 3.5" />
    </svg>
  );
}

function FlowConnector({ label }: { label: string }) {
  return (
    <div className="flow-connector" aria-hidden="true">
      <span className="flow-track">
        <span className="flow-line" />
        <FlowArrow />
      </span>
      <small>{label}</small>
    </div>
  );
}

export function AccountFlow({
  activeLabel,
  autoRestart = false,
  defaultExpanded = false,
  privateMode = false,
  status,
  t,
}: AccountFlowProps) {
  const [expanded, setExpanded] = useState(() =>
    readFlowExpanded(defaultExpanded),
  );
  const [activeStep, setActiveStep] = useState<0 | 1 | 2>(0);
  const [interacted, setInteracted] = useState(false);
  const toggleLabel = t(expanded ? "flowCollapse" : "flowExpand");
  const toggleExpanded = () => {
    const next = !expanded;
    setExpanded(next);
    saveFlowExpanded(next);
  };
  const selectStep = (step: 0 | 1 | 2) => {
    setActiveStep(step);
    setInteracted(true);
  };

  const accountCount = status?.accounts.length ?? 0;
  const vaultFile = fileNameOf(status?.vaultPath, "accounts.v1.json");
  const codexDir = fileNameOf(status?.codexHome, ".codex");
  const storageSupported = status ? status.supported : true;
  const storageBadge = !status
    ? t("flowLocalOnly")
    : status.supported
      ? t("flowBadgeFileStorage")
      : t("flowBadgeStorageUnsupported", { mode: status.storageMode });

  const steps = [
    {
      index: "01",
      icon: Database,
      title: t("flowStepVaultTitle"),
      detail: activeLabel
        ? t("flowStepVaultActive", { count: accountCount, active: activeLabel })
        : t("flowSavedDetail", { count: accountCount }),
      code: vaultFile,
      codeTitle: !privateMode ? status?.vaultPath : undefined,
      caption: t("flowStepVaultCaption"),
      connector: t("flowConnectorVerify"),
    },
    {
      index: "02",
      icon: FileCheck2,
      title: t("flowAtomicReplace"),
      detail: t("flowAuthFileDetail"),
      code: `${codexDir}/auth.json`,
      codeTitle:
        !privateMode && status?.codexHome
          ? `${status.codexHome}/auth.json`
          : undefined,
      caption: t("flowStepAtomicCaption"),
      connector: t("flowConnectorApply"),
    },
    {
      index: "03",
      icon: Terminal,
      title: t("flowStepCodexTitle"),
      detail: t(autoRestart ? "flowAutoRestartReady" : "flowNextRequest"),
      badge: t(autoRestart ? "flowBadgeAutoRestart" : "flowBadgeManualRestart"),
      badgePositive: autoRestart,
      caption: t("flowStepCodexCaption"),
      connector: null,
    },
  ];

  const guarantees = [
    {
      icon: HardDrive,
      title: t("flowGuaranteeLocalTitle"),
      detail: t("flowGuaranteeLocalDetail"),
    },
    {
      icon: EyeOff,
      title: t("flowGuaranteeNoProxyTitle"),
      detail: t("flowGuaranteeNoProxyDetail"),
    },
    {
      icon: KeyRound,
      title: t("flowGuaranteeIsolatedTitle"),
      detail: t("flowGuaranteeIsolatedDetail"),
    },
  ];

  return (
    <section
      className={`account-flow-section${expanded ? "" : " is-collapsed"}`}
      aria-labelledby="account-flow-title"
    >
      <button
        type="button"
        className="account-flow-trigger"
        aria-expanded={expanded}
        aria-controls="account-flow-content"
        aria-label={toggleLabel}
        onClick={toggleExpanded}
      >
        <div className="account-flow-trigger-main">
          <span className="account-flow-shield" aria-hidden="true">
            <ShieldCheck size={16} />
          </span>
          <div className="account-flow-trigger-copy">
            <div className="account-flow-title-row">
              <h2 id="account-flow-title">{t("flowTitle")}</h2>
              <span
                className={`account-flow-pill${storageSupported ? "" : " is-warn"}`}
              >
                {storageBadge}
              </span>
              <span className="account-flow-pill is-secondary">
                {t(
                  autoRestart
                    ? "flowBadgeAutoRestart"
                    : "flowBadgeManualRestart",
                )}
              </span>
            </div>
            {!expanded && (
              <p className="account-flow-summary-line">
                {t("flowDescription")}
              </p>
            )}
          </div>
        </div>
        <span className="account-flow-trigger-end">
          {!expanded && (
            <span className="account-flow-peek" aria-hidden="true">
              <SceneCat className="account-flow-peek-cat" />
            </span>
          )}
          <span className="account-flow-toggle-label">
            <span>{t(expanded ? "flowCollapseShort" : "flowExpandShort")}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </span>
      </button>

      <div
        id="account-flow-content"
        className="account-flow-content"
        hidden={!expanded}
      >
        {expanded && (
          <>
            <ol className="account-flow-pipeline">
              {steps.map((step, index) => {
                const Icon = step.icon;
                const stepIndex = index as 0 | 1 | 2;
                const isActive = activeStep === stepIndex;
                const isReached = activeStep > stepIndex;
                return (
                  <li className="account-flow-pipeline-item" key={step.index}>
                    <div
                      className={`account-flow-node${isActive ? " is-active" : ""}${isReached ? " is-passed" : ""}`}
                      aria-current={isActive ? "step" : undefined}
                      tabIndex={0}
                      onMouseEnter={() => selectStep(stepIndex)}
                      onFocus={() => selectStep(stepIndex)}
                      onClick={() => selectStep(stepIndex)}
                    >
                      <div className="account-flow-node-top">
                        <span
                          className="account-flow-node-icon"
                          aria-hidden="true"
                        >
                          <Icon size={16} />
                        </span>
                        <span className="account-flow-node-index">
                          {step.index}
                        </span>
                      </div>
                      <strong className="account-flow-node-title">
                        {step.title}
                      </strong>
                      <span className="account-flow-node-detail">
                        {step.detail}
                      </span>
                      {step.code && (
                        <code
                          className="account-flow-node-code"
                          title={step.codeTitle}
                        >
                          {step.code}
                        </code>
                      )}
                      {step.badge && (
                        <span
                          className={`account-flow-node-badge${step.badgePositive ? " is-positive" : ""}`}
                        >
                          {step.badge}
                        </span>
                      )}
                      <p className="account-flow-node-caption">
                        {step.caption}
                      </p>
                    </div>
                    {step.connector && (
                      <div
                        className={`account-flow-link${isReached ? " is-reached" : ""}`}
                        aria-hidden="true"
                      >
                        <span className="account-flow-link-line" />
                        <span className="account-flow-link-pill">
                          <span>{step.connector}</span>
                          <ArrowRight size={12} />
                        </span>
                        <span className="account-flow-link-line" />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>

            <div
              className={`account-flow-courier${interacted ? " is-interacted" : ""}`}
              data-step={activeStep}
              aria-hidden="true"
            >
              <span className="account-flow-courier-hint">
                {t("flowRailHoverHint")}
              </span>
              <span className="account-flow-courier-rail">
                <span className="account-flow-courier-progress" />
              </span>
              <span
                className={`account-flow-courier-stop is-start${activeStep >= 0 ? " is-reached" : ""}`}
                onMouseEnter={() => selectStep(0)}
                onClick={() => selectStep(0)}
              />
              <span
                className={`account-flow-courier-stop is-mid${activeStep >= 1 ? " is-reached" : ""}`}
                onMouseEnter={() => selectStep(1)}
                onClick={() => selectStep(1)}
              />
              <span
                className={`account-flow-courier-stop is-end${activeStep >= 2 ? " is-reached" : ""}`}
                onMouseEnter={() => selectStep(2)}
                onClick={() => selectStep(2)}
              />
              <span
                className={`account-flow-courier-label is-start${activeStep === 0 ? " is-active" : ""}`}
                onMouseEnter={() => selectStep(0)}
                onClick={() => selectStep(0)}
              >
                {t("flowRailStepVault")}
              </span>
              <span
                className={`account-flow-courier-label is-mid${activeStep === 1 ? " is-active" : ""}`}
                onMouseEnter={() => selectStep(1)}
                onClick={() => selectStep(1)}
              >
                {t("flowRailStepSwap")}
              </span>
              <span
                className={`account-flow-courier-label is-end${activeStep === 2 ? " is-active" : ""}`}
                onMouseEnter={() => selectStep(2)}
                onClick={() => selectStep(2)}
              >
                {t("flowRailStepReady")}
              </span>
              <div className="account-flow-courier-runner">
                <SceneCat className="account-flow-courier-cat" />
                <span className="account-flow-courier-badge">
                  <KeyRound size={11} />
                </span>
              </div>
              <span className="account-flow-courier-done">✓</span>
            </div>

            <div className="account-flow-guarantees">
              {guarantees.map((item) => {
                const Icon = item.icon;
                return (
                  <div className="account-flow-guarantee" key={item.title}>
                    <span
                      className="account-flow-guarantee-icon"
                      aria-hidden="true"
                    >
                      <Icon size={14} />
                    </span>
                    <div className="account-flow-guarantee-copy">
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function HostedCatScene({ t }: { t: Translate }) {
  return (
    <div className="oauth-scene" role="img" aria-label={t("hostedSceneAria")}>
      <div className="oauth-scene-stage" aria-hidden="true">
        <div className="oauth-scene-browser">
          <span className="scene-browser-bar">
            <i />
            <i />
            <i />
          </span>
          <strong>{t("loginSceneBrowser")}</strong>
          <span className="scene-code">Codex</span>
        </div>

        <div className="oauth-scene-route">
          <span className="scene-packet">•••</span>
        </div>

        <div className="oauth-scene-account">
          <span className="scene-check">✓</span>
          <strong>{t("loginSceneSaved")}</strong>
          <small>{t("hostedSceneVault")}</small>
        </div>

        <SceneCat className="oauth-cat" />
      </div>

      <div className="oauth-scene-steps" aria-hidden="true">
        <span>{t("hostedSceneStepBrowser")}</span>
        <span>{t("hostedSceneStepSave")}</span>
        <span>{t("hostedSceneStepSwitch")}</span>
      </div>
    </div>
  );
}

export function HostedLoginFlow({ t }: { t: Translate }) {
  const steps: { detail: string; icon: FlowIconKind; label: string }[] = [
    {
      detail: t("hostedFlowLaunchDetail"),
      icon: "codex",
      label: "Codex",
    },
    {
      detail: t("hostedFlowBrowserDetail"),
      icon: "browser",
      label: t("loginFlowBrowser"),
    },
    {
      detail: t("hostedFlowVaultDetail"),
      icon: "file",
      label: t("hostedFlowVault"),
    },
    {
      detail: t("hostedFlowSwitchDetail"),
      icon: "switch",
      label: t("hostedFlowSwitch"),
    },
  ];
  const connectors = [
    t("hostedFlowContinue"),
    t("loginFlowAuthorized"),
    t("hostedFlowReady"),
  ];

  return (
    <section
      className="login-flow-guide"
      aria-labelledby="hosted-login-flow-title"
    >
      <div className="login-flow-heading">
        <span className="eyebrow">Codex</span>
        <h2 id="hosted-login-flow-title">{t("hostedLoginTitle")}</h2>
        <p>{t("hostedLoginIntro")}</p>
      </div>

      <HostedCatScene t={t} />

      <div className="login-flow" role="list">
        {steps.map((step, index) => (
          <div className="login-flow-fragment" key={step.label}>
            <div className="flow-step" role="listitem">
              <div className={`flow-icon ${step.icon}`}>
                <FlowIcon kind={step.icon} />
              </div>
              <strong>{step.label}</strong>
              <span>{step.detail}</span>
            </div>
            {index < connectors.length && (
              <FlowConnector label={connectors[index]} />
            )}
          </div>
        ))}
      </div>

      <div className="login-flow-notes">
        <strong>{t("hostedFlowPrerequisiteTitle")}</strong>
        <span>{t("hostedPrerequisite")}</span>
      </div>
    </section>
  );
}

function OAuthCatScene({ t }: { t: Translate }) {
  return (
    <div className="oauth-scene" role="img" aria-label={t("loginSceneAria")}>
      <div className="oauth-scene-stage" aria-hidden="true">
        <div className="oauth-scene-browser">
          <span className="scene-browser-bar">
            <i />
            <i />
            <i />
          </span>
          <strong>{t("loginSceneBrowser")}</strong>
          <span className="scene-code">ABCD-EFGH</span>
        </div>

        <div className="oauth-scene-route">
          <span className="scene-packet">•••</span>
        </div>

        <div className="oauth-scene-account">
          <span className="scene-check">✓</span>
          <strong>{t("loginSceneSaved")}</strong>
          <small>Codex</small>
        </div>

        <SceneCat className="oauth-cat" />
      </div>

      <div className="oauth-scene-steps" aria-hidden="true">
        <span>{t("loginSceneStepCode")}</span>
        <span>{t("loginSceneStepAuthorize")}</span>
        <span>{t("loginSceneStepSaved")}</span>
      </div>
    </div>
  );
}

export function LoginFlow({ t }: { t: Translate }) {
  const steps: { detail: string; icon: FlowIconKind; label: string }[] = [
    {
      detail: t("loginFlowPairingDetail"),
      icon: "pairing",
      label: t("loginFlowPairing"),
    },
    {
      detail: t("loginFlowBrowserDetail"),
      icon: "browser",
      label: t("loginFlowBrowser"),
    },
    {
      detail: t("loginFlowAuthFileDetail"),
      icon: "file",
      label: "auth.json",
    },
    {
      detail: t("loginFlowCodexDetail"),
      icon: "codex",
      label: t("loginFlowCodex"),
    },
  ];
  const connectors = [
    t("loginFlowContinue"),
    t("loginFlowAuthorized"),
    t("flowNextRequest"),
  ];

  return (
    <section className="login-flow-guide" aria-labelledby="login-flow-title">
      <div className="login-flow-heading">
        <span className="eyebrow">{t("loginFlowEyebrow")}</span>
        <h2 id="login-flow-title">{t("loginFlowTitle")}</h2>
        <p>{t("loginFlowDescription")}</p>
      </div>

      <OAuthCatScene t={t} />

      <div className="login-flow" role="list">
        {steps.map((step, index) => (
          <div className="login-flow-fragment" key={step.label}>
            <div className="flow-step" role="listitem">
              <div className={`flow-icon ${step.icon}`}>
                <FlowIcon kind={step.icon} />
              </div>
              <strong>{step.label}</strong>
              <span>{step.detail}</span>
            </div>
            {index < connectors.length && (
              <FlowConnector label={connectors[index]} />
            )}
          </div>
        ))}
      </div>

      <div className="login-flow-notes">
        <strong>{t("loginFlowSharedAuth")}</strong>
        <span>{t("loginFlowPrivacyNote")}</span>
      </div>
    </section>
  );
}
