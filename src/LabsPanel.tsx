import { FlaskConical } from "lucide-react";
import type { Locale, Translate } from "./i18n";
import type { AppStatus } from "./api";
import type { ThemePreferences } from "./themePreferences";
import { ThemePicker } from "./ThemePicker";
import { DiagnosticLogPanel } from "./DiagnosticLogPanel";
import { WindowsStartupRepairPanel } from "./WindowsStartupRepairPanel";
import { ProjectMergePanel } from "./ProjectMergePanel";

export function LabsPanel({
  status,
  privateMode,
  locale,
  desktopSupported,
  accountBusy,
  theme,
  onThemeChange,
  t,
}: {
  status: AppStatus | null;
  privateMode: boolean;
  locale: Locale;
  desktopSupported: boolean;
  accountBusy: boolean;
  theme: ThemePreferences;
  onThemeChange: (theme: ThemePreferences) => void;
  t: Translate;
}) {
  return (
    <div className="settings-page labs-page">
      <header className="page-heading">
        <span className="eyebrow">{t("labsEyebrow")}</span>
        <h2 className="labs-page-title">
          <FlaskConical size={25} aria-hidden="true" />
          {t("labsTab")}
        </h2>
        <p>{t("labsDescription")}</p>
      </header>

      <ProjectMergePanel
        status={status}
        privateMode={privateMode}
        locale={locale}
        desktopSupported={desktopSupported}
        accountBusy={accountBusy}
        t={t}
      />
      <WindowsStartupRepairPanel t={t} />
      <DiagnosticLogPanel t={t} />
      <ThemePicker value={theme} onChange={onThemeChange} t={t} />
    </div>
  );
}
