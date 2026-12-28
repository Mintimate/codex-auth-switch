import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import type { LocalUsageStats, TokenBreakdown } from "./api";
import type { Translate } from "./i18n";

type Props = {
  usage: LocalUsageStats;
  selectedDay: LocalUsageStats["daily"][number] | undefined;
  onSelect: (date: string | null) => void;
  compactNumber: Intl.NumberFormat;
  fullNumber: Intl.NumberFormat;
  t: Translate;
};

export function UsageTrend({
  usage,
  selectedDay,
  onSelect,
  compactNumber,
  fullNumber,
  t,
}: Props) {
  const chart = useRef<HTMLElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinnedHour, setPinnedHour] = useState<number | null>(null);
  const { daily } = usage;
  const dayIndex = selectedDay ? daily.indexOf(selectedDay) : -1;
  const points = selectedDay
    ? selectedDay.hourly
    : daily.map((day) => day.tokens);
  const peak = Math.max(0, ...points.map((point) => point.totalTokens));
  const average =
    !selectedDay && points.length
      ? Math.round(
          points.reduce((sum, point) => sum + point.totalTokens, 0) /
            points.length,
        )
      : 0;
  const peakHour =
    selectedDay && peak > 0
      ? points.findIndex((point) => point.totalTokens === peak)
      : null;
  const inspectedIndex =
    hovered ?? (selectedDay ? (pinnedHour ?? peakHour) : null);
  const inspected = inspectedIndex !== null ? points[inspectedIndex] : null;
  const hourLabel = (hour: number) => String(hour).padStart(2, "0");
  const legend = (point: TokenBreakdown) =>
    t("usageInputOutputLegend", {
      input: compactNumber.format(point.inputTokens),
      output: compactNumber.format(point.outputTokens),
    });

  useEffect(() => {
    if (selectedDay) chart.current?.scrollIntoView({ block: "nearest" });
  }, [selectedDay?.date]);

  function select(date: string | null) {
    setHovered(null);
    setPinnedHour(null);
    onSelect(date);
    if (!date) {
      requestAnimationFrame(() => {
        chart.current
          ?.querySelectorAll<HTMLButtonElement>(".trend-column")
          [dayIndex]?.focus({ preventScroll: true });
      });
    }
  }

  return (
    <article
      className="trend-card"
      ref={chart}
      onKeyDown={(event) => {
        if (selectedDay && event.key === "Escape") select(null);
      }}
    >
      <div className="usage-card-title">
        {selectedDay ? (
          <>
            <div aria-live="polite">
              <strong>{selectedDay.date}</strong>
              <span>
                {t("usageHourlyTrend")} ·{" "}
                {compactNumber.format(selectedDay.tokens.totalTokens)} tokens
              </span>
            </div>
            <div className="trend-navigation">
              <button
                type="button"
                className="text-button"
                autoFocus
                onClick={() => select(null)}
              >
                <ArrowLeft size={15} aria-hidden="true" /> {t("trend14Days")}
              </button>
              <button
                type="button"
                className="text-button"
                aria-label={t("usagePreviousDay")}
                title={t("usagePreviousDay")}
                disabled={dayIndex === 0}
                onClick={() => select(daily[dayIndex - 1].date)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="text-button"
                aria-label={t("usageNextDay")}
                title={t("usageNextDay")}
                disabled={dayIndex === daily.length - 1}
                onClick={() => select(daily[dayIndex + 1].date)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <strong>{t("trend14Days")}</strong>
              <span>
                {t("usageEvents", { count: usage.eventsCount })} ·{" "}
                {t("sessionFiles", { count: usage.filesScanned })}
              </span>
            </div>
            {(inspected || peak > 0) && (
              <div className="trend-meta-badge">
                {inspected && inspectedIndex !== null ? (
                  <>
                    <strong>{daily[inspectedIndex].date.slice(5)}</strong>
                    <span>{compactNumber.format(inspected.totalTokens)}</span>
                  </>
                ) : (
                  <span>
                    {t("usagePeakDay", { tokens: compactNumber.format(peak) })}
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <div className="trend-chart-wrap">
        {average > 0 && (
          <div
            className="trend-avg-line"
            style={{
              bottom: `calc(${Math.min(96, Math.max(6, (average / peak) * 100))}% + 18px)`,
            }}
            aria-hidden="true"
          >
            <span>
              {t("usageDailyAvg", { tokens: compactNumber.format(average) })}
            </span>
          </div>
        )}
        <div
          className={`trend-bars${selectedDay ? " is-hourly" : ""}`}
          role="group"
          aria-label={selectedDay ? t("usageHourlyTrend") : t("trendAria")}
          onMouseLeave={() => setHovered(null)}
          onBlur={() => setHovered(null)}
        >
          {points.map((point, index) => {
            const total = point.totalTokens;
            const height = total > 0 ? Math.max(6, (total / peak) * 100) : 0;
            const sum = point.inputTokens + point.outputTokens;
            const output = sum > 0 ? (point.outputTokens / sum) * 100 : 0;
            const label = selectedDay
              ? `${hourLabel(index)}:00`
              : daily[index].date;
            const detail = `${label} · ${fullNumber.format(total)} tokens (${legend(point)})`;
            const active = inspectedIndex === index;
            const latest = !selectedDay && index === points.length - 1;
            return (
              <button
                type="button"
                className={`trend-column${latest ? " is-latest" : ""}${peak > 0 && total === peak ? " is-peak" : ""}${active ? " is-hovered" : ""}`}
                key={label}
                onMouseEnter={() => setHovered(index)}
                onFocus={() => setHovered(index)}
                onClick={() =>
                  selectedDay
                    ? setPinnedHour(pinnedHour === index ? null : index)
                    : select(label)
                }
                aria-label={
                  selectedDay ? detail : `${detail} · ${t("usageViewHourly")}`
                }
                aria-pressed={selectedDay ? index === pinnedHour : undefined}
                title={detail}
              >
                <span className="trend-bar-slot">
                  {height > 0 && (
                    <span
                      className="trend-bar-stack"
                      style={{ height: `${height}%` }}
                    >
                      {output > 0 && (
                        <span
                          className="trend-bar-output"
                          style={{ height: `${output}%` }}
                        />
                      )}
                      <span className="trend-bar-input" />
                    </span>
                  )}
                </span>
                <small>
                  {selectedDay
                    ? index % 3 === 0
                      ? hourLabel(index)
                      : ""
                    : label.slice(8)}
                </small>
              </button>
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
        <span className="trend-legend-detail">
          {selectedDay && inspected && inspectedIndex !== null && (
            <b>
              {hourLabel(inspectedIndex)}:00 ·{" "}
              {inspected.totalTokens === peak && peak > 0
                ? t("usagePeakDay", { tokens: compactNumber.format(peak) })
                : compactNumber.format(inspected.totalTokens)}
            </b>
          )}
          {inspected
            ? legend(inspected)
            : t(selectedDay ? "usageDayEmpty" : "usageViewHourly")}
        </span>
      </div>
    </article>
  );
}
