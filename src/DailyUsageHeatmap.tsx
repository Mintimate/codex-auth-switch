import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { AccountUsageDailyBucket } from "./api";
import type { Locale, Translate } from "./i18n";
import {
  formatCalendarDay,
  formatTokenUnit,
  normalizeDailyUsage,
  parseIsoDay,
} from "./quotaView";

function HeatmapTooltip({ cell }: { cell: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  // 原生模态框位于顶层，挂到 body 的提示会被它遮住。
  const dialog = cell.closest("dialog");
  useLayoutEffect(() => {
    const tooltip = ref.current!;
    const scroller = cell.closest(".quota-heatmap-scroll");
    // 刷新账号用量时日期格可能复用，等 DOM 更新后再取当前内容和尺寸。
    if (!scroller || !cell.dataset.tooltip) {
      tooltip.style.visibility = "hidden";
      return;
    }
    tooltip.textContent = cell.dataset.tooltip;
    const panel = cell.closest('[role="tabpanel"]');
    const position = () => {
      const rect = cell.getBoundingClientRect();
      const bounds = scroller.getBoundingClientRect();
      const { width, height } = tooltip.getBoundingClientRect();
      const left = Math.max(8, bounds.left);
      const right = Math.min(window.innerWidth - 8, bounds.right);
      const panelRect = panel?.getBoundingClientRect();
      const top = Math.max(0, panelRect?.top ?? 0);
      const bottom = Math.min(
        window.innerHeight,
        panelRect?.bottom ?? window.innerHeight,
      );
      const x = rect.left + (rect.width - width) / 2;
      tooltip.style.left = `${Math.max(left, Math.min(x, right - width))}px`;
      tooltip.style.top = `${rect.top - height - 7 >= top ? rect.top - height - 7 : rect.bottom + 7}px`;
      const outside =
        rect.right < left ||
        rect.left > right ||
        rect.bottom < top ||
        rect.top > bottom;
      tooltip.style.visibility = outside ? "hidden" : "visible";
    };
    position();
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  });

  return createPortal(
    <div className="quota-heatmap-tooltip" ref={ref} aria-hidden="true" />,
    dialog ?? document.body,
  );
}

function HeatmapScroll({ children }: { children: ReactNode }) {
  const [cell, setCell] = useState<HTMLElement | null>(null);
  function inspect(target: EventTarget) {
    setCell(
      target instanceof HTMLElement && target.dataset.tooltip ? target : null,
    );
  }

  return (
    <div
      className="quota-heatmap-scroll"
      onMouseOver={(event) => inspect(event.target)}
      onMouseLeave={() => setCell(null)}
      onFocus={(event) => inspect(event.target)}
      onBlur={() => setCell(null)}
    >
      {children}
      {cell && <HeatmapTooltip cell={cell} />}
    </div>
  );
}

type DailyUsageHeatmapProps = {
  buckets: AccountUsageDailyBucket[];
  locale: Locale;
  t: Translate;
  controls?: ReactNode;
};

export function DailyUsageHeatmap({
  buckets,
  locale,
  t,
  controls,
}: DailyUsageHeatmapProps) {
  const usageByDate = normalizeDailyUsage(buckets);

  const dates = [...usageByDate.keys()].sort();
  const lastUsageDate = dates.at(-1) ? parseIsoDay(dates.at(-1)!) : null;
  if (!lastUsageDate) return null;

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const rangeEnd = new Date(Math.max(today.getTime(), lastUsageDate.getTime()));
  const rangeStart = new Date(rangeEnd);
  rangeStart.setUTCDate(rangeStart.getUTCDate() - 364);

  const gridStart = new Date(rangeStart);
  gridStart.setUTCDate(gridStart.getUTCDate() - gridStart.getUTCDay());
  const gridEnd = new Date(rangeEnd);
  gridEnd.setUTCDate(gridEnd.getUTCDate() + (6 - gridEnd.getUTCDay()));

  const calendarDays: Date[] = [];
  for (
    const date = new Date(gridStart);
    date <= gridEnd;
    date.setUTCDate(date.getUTCDate() + 1)
  ) {
    calendarDays.push(new Date(date));
  }

  const numberFormatter = new Intl.NumberFormat(locale);
  const visibleUsage = [...usageByDate.entries()].filter(([dateKey]) => {
    const date = parseIsoDay(dateKey)!;
    return date >= rangeStart && date <= rangeEnd;
  });
  const maxTokens = Math.max(...visibleUsage.map(([, tokens]) => tokens), 0);
  const activeDayCount = visibleUsage.filter(([, tokens]) => tokens > 0).length;
  const weekdayFormatter = new Intl.DateTimeFormat(locale, {
    weekday: "narrow",
    timeZone: "UTC",
  });
  const monthFormatter = new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  });
  const weekCount = Math.ceil(calendarDays.length / 7);
  const monthLabels: { column: number; label: string }[] = [];
  for (const date of calendarDays) {
    const isFirstRangeDay = date.getTime() === rangeStart.getTime();
    if (
      date < rangeStart ||
      date > rangeEnd ||
      (!isFirstRangeDay && date.getUTCDate() !== 1)
    ) {
      continue;
    }
    const column = Math.floor(
      (date.getTime() - gridStart.getTime()) / (7 * 24 * 60 * 60 * 1000),
    );
    if (
      monthLabels.length &&
      column - monthLabels[monthLabels.length - 1].column < 2
    ) {
      monthLabels.pop();
    }
    monthLabels.push({
      column,
      label: monthFormatter.format(date),
    });
  }
  const activityLevel = (tokens: number) =>
    tokens <= 0 || maxTokens <= 0
      ? 0
      : Math.max(1, Math.min(4, Math.ceil((tokens / maxTokens) * 4)));

  return (
    <div
      className="quota-daily-usage"
      style={{ "--heatmap-week-count": weekCount } as CSSProperties}
    >
      <div className="quota-daily-usage-heading">
        <strong>{t("dailyTokenActivity")}</strong>
        <div className="quota-daily-usage-tools">
          <span>
            {t("dailyUsageRange", {
              start: formatCalendarDay(rangeStart, locale),
              end: formatCalendarDay(rangeEnd, locale),
            })}
          </span>
          {controls}
        </div>
      </div>
      <HeatmapScroll>
        <div className="quota-heatmap-layout">
          <div
            className="quota-heatmap-months"
            aria-hidden="true"
            style={{
              gridTemplateColumns: `repeat(${weekCount}, var(--heatmap-cell-size))`,
            }}
          >
            {monthLabels.map((month) => (
              <span
                key={`${month.column}-${month.label}`}
                style={{ gridColumn: month.column + 1 }}
              >
                {month.label}
              </span>
            ))}
          </div>
          <div className="quota-heatmap-weekdays" aria-hidden="true">
            {[1, 3, 5].map((weekday) => (
              <span key={weekday} style={{ gridRow: weekday + 1 }}>
                {weekdayFormatter.format(
                  new Date(Date.UTC(2026, 7, 2 + weekday)),
                )}
              </span>
            ))}
          </div>
          <div
            className="quota-heatmap-grid"
            role="grid"
            aria-label={t("dailyTokenActivityAria")}
            style={{
              gridTemplateColumns: `repeat(${weekCount}, var(--heatmap-cell-size))`,
            }}
          >
            {calendarDays.map((date, index) => {
              const column = Math.floor(index / 7);
              const dateKey = date.toISOString().slice(0, 10);
              const tokens = usageByDate.get(dateKey);
              const tooltip =
                tokens === undefined
                  ? undefined
                  : t("dailyTokenTooltip", {
                      date: formatCalendarDay(date, locale),
                      tokens: formatTokenUnit(tokens, locale),
                    });
              const ariaLabel =
                tokens === undefined
                  ? undefined
                  : t("dailyTokenTooltip", {
                      date: formatCalendarDay(date, locale),
                      tokens: numberFormatter.format(tokens),
                    });
              return (
                <span
                  className={`quota-heatmap-day${
                    tokens === undefined
                      ? " is-empty"
                      : ` level-${activityLevel(tokens)}`
                  }`}
                  key={dateKey}
                  data-tooltip={tooltip}
                  style={{
                    gridColumn: column + 1,
                    gridRow: (index % 7) + 1,
                  }}
                  aria-label={ariaLabel}
                  aria-hidden={tokens === undefined}
                  tabIndex={tokens === undefined ? -1 : 0}
                  role={tokens === undefined ? undefined : "gridcell"}
                />
              );
            })}
          </div>
        </div>
      </HeatmapScroll>
      <div className="quota-heatmap-footer">
        <span className="quota-heatmap-summary">
          {t("dailyActivitySummary", {
            active: activeDayCount,
            recorded: visibleUsage.length,
          })}
        </span>
        <div className="quota-heatmap-legend" aria-hidden="true">
          <span>{t("usageLess")}</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <i className={`level-${level}`} key={level} />
          ))}
          <span>{t("usageMore")}</span>
        </div>
      </div>
    </div>
  );
}
