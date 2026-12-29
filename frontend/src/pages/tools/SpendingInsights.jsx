import { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../../api";
import ReportActions from "../modals/ReportActions";
import TimelineDialog from "../modals/TimelineDialog";
import "./SpendingInsights.css";

function localToday() {
  const day = new Date();
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

export default function SpendingInsights({ onClose, t, language, currency, amountsVisible }) {
  const chartRef = useRef(null);
  const [range, setRange] = useState("30");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [point, setPoint] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(false); setData(null);
    const params = new URLSearchParams({ today: localToday(), range, currency });
    apiRequest(`/api/analytics/spending/?${params}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!controller.signal.aborted) { setData(result); setPoint(Math.max(0, result.series.length - 1)); }
    }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [range, currency, retry]);

  const money = (value) => new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value));
  const dateLabel = (value, options = { dateStyle: "medium" }) => new Intl.DateTimeFormat(language, options).format(new Date(`${value}T12:00:00`));
  const axisLabel = (value) => dateLabel(value, data?.step === "year" ? { year: "numeric" } :
    data?.step === "month" ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" });
  const categoryName = (item) => item.isDefault ? (t.categoryNames?.[item.key] || item.name) : item.name;
  const subcategoryName = (item) => item.isDefault ? (t.subcategoryNames?.[item.key] || item.name) : item.name;
  const selectedGroup = data && (subcategory
    ? data.subcategories.find((item) => String(item.id) === subcategory)
    : data.categories.find((item) => String(item.id) === category));
  const series = useMemo(() => data ? data.series.map((item) => ({
    ...item, value: Number(selectedGroup ? selectedGroup.series[item.key] || 0 : item.expense)
  })) : [], [data, selectedGroup]);
  const max = Math.max(1, ...series.map((item) => item.value));
  const coordinates = series.map((item, index) => [series.length <= 1 ? 300 : 8 + index * 584 / (series.length - 1), 142 - item.value / max * 126]);
  const line = coordinates.map(([x, y], index) => `${index ? "L" : "M"} ${x} ${y}`).join(" ");
  const area = coordinates.length ? `${line} L ${coordinates.at(-1)[0]} 142 L ${coordinates[0][0]} 142 Z` : "";
  const activeIndex = Math.min(point, Math.max(0, series.length - 1));
  const active = series[activeIndex];
  const previous = data?.previousExpense === null ? null : Number(data?.previousExpense);
  const change = data && previous !== null ? Number(data.expense) - previous : null;
  const subOptions = data?.subcategories.filter((item) => String(item.parentId) === category) || [];
  const top = data?.categories[0];
  const changeRange = (value) => { setRange(value); setCategory(""); setSubcategory(""); setShowAll(false); };

  return <TimelineDialog open onClose={onClose} labelledBy="spending-insights-title" closeLabel={t.dismiss} className="spending-dialog">
    <span className="timeline-eyebrow">{t.toolsTitle}</span>
    <h2 id="spending-insights-title">{t.spendingTool}</h2>
    <p className="dialog-description">{t.spendingIntro}</p>
    <div className="spending-controls">
      <div className="spending-ranges" role="group" aria-label={t.spendingRange}>
        {["7", "30", "90", "365", "all"].map((value) => <button type="button" key={value} aria-pressed={range === value} onClick={() => changeRange(value)}>
          {t[`spendingRange_${value}`]}
        </button>)}
      </div>
      <span className="spending-currency"><i className="pi pi-wallet" aria-hidden="true" /> {currency}</span>
    </div>
    {loading ? <div className="spending-state" role="status"><i className="pi pi-spin pi-spinner" /> {t.spendingLoading}</div>
      : error ? <div className="spending-state" role="alert"><p>{t.spendingError}</p><button type="button" onClick={() => setRetry((value) => value + 1)}>{t.searchRetry}</button></div>
      : data && <>
        <ReportActions t={t} disabled={!amountsVisible} report={{ title: t.spendingTool, language, subtitle: data.start + " – " + data.end + " · " + t[`spendingRange_${range}`], sections: [{ heading: currency, rows: [t.compare_expense + ": " + money(data.expense), t.spendingIncome + ": " + money(data.income), t.spendingNet + ": " + money(data.net)] }, { heading: t.spendingBreakdown, rows: data.categories.map(item => categoryName(item) + ": " + money(item.expense)) }, { heading: t.spendingTrend, rows: series.map(item => dateLabel(item.date) + ": " + money(item.value)) }] }} />
        <p className="spending-dates"><i className="pi pi-calendar" aria-hidden="true" /> {dateLabel(data.start)} – {dateLabel(data.end)}</p>
        {(data.unconverted > 0 || data.previousUnconverted > 0) && <p className="spending-note">{t.spendingMissing.replace("{count}", String(data.unconverted + data.previousUnconverted))}</p>}
        {!amountsVisible ? <p className="spending-note">{t.comparePrivate}</p> : <>
          <div className="spending-metrics">
            <article><span>{t.compare_expense}</span><strong>{money(data.expense)}</strong>
              <small>{change === null ? t.spendingAllHint : change === 0 ? t.compareUnchanged : `${change > 0 ? "+" : "−"}${money(Math.abs(change))}`}</small>
              {change !== null && <small>{t.spendingVsPrevious}{previous > 0 ? ` · ${new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 }).format(change / previous)}` : ""}</small>}
            </article>
            <article><span>{t.spendingAverage}</span><strong>{data.averageExpense === null ? "—" : money(data.averageExpense)}</strong><small>{t.spendingPerEntry}</small></article>
            <article><span>{t.spendingLargest}</span><strong>{data.largest ? money(data.largest.amount) : "—"}</strong><small>{data.largest ? dateLabel(data.largest.date) : t.spendingNoData}</small></article>
          </div>
          <div className="spending-context"><span>{t.spendingIncome} <strong>{money(data.income)}</strong></span><span>{t.spendingNet} <strong>{money(data.net)}</strong></span></div>
          {data.previousStart && <p className="spending-dates">{t.spendingPreviousRange}: {dateLabel(data.previousStart)} – {dateLabel(data.previousEnd)}</p>}
          {!data.expenseCount && <p className="spending-note">{t.spendingNoData}</p>}
          <section className="spending-panel" ref={chartRef}>
            <h3>{t.spendingTrend}</h3>
            <div className="spending-selectors">
              <label>{t.entryCategory}<select value={category} onChange={(event) => { setCategory(event.target.value); setSubcategory(""); setPoint(0); }}>
                <option value="">{t.spendingAllCategories}</option>
                {data.categories.map((item) => <option key={item.id} value={item.id}>{categoryName(item)}</option>)}
              </select></label>
              <label>{t.entrySubcategory}<select value={subcategory} disabled={!category} onChange={(event) => { setSubcategory(event.target.value); setPoint(0); }}>
                <option value="">{t.spendingAllSubcategories}</option>
                {subOptions.map((item) => <option key={item.id} value={item.id}>{subcategoryName(item)}</option>)}
              </select></label>
            </div>
            <div className="spending-chart-top"><span>{t.compare_expense}</span><strong>{money(active?.value || 0)}</strong></div>
            <svg className="spending-chart" viewBox="0 0 600 150" preserveAspectRatio="none" role="img" aria-label={t.spendingTrend}
              onPointerDown={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                setPoint(Math.max(0, Math.min(series.length - 1, Math.round((event.clientX - bounds.left) / bounds.width * (series.length - 1)))));
              }}>
              {[16, 58, 100, 142].map((y) => <line key={y} x1="0" x2="600" y1={y} y2={y} className="spending-gridline" />)}
              <path d={area} className="spending-area" />
              <path d={line} className="spending-line" />
              {coordinates[activeIndex] && <line x1={coordinates[activeIndex][0]} x2={coordinates[activeIndex][0]} y1="10" y2="142" className="spending-marker" />}
            </svg>
            <div className="spending-chart-labels"><span>{series[0] && axisLabel(series[0].date)}</span><span>{series.at(-1) && axisLabel(series.at(-1).date)}</span></div>
            {active && <label className="spending-scrubber">{dateLabel(active.date)} · {money(active.value)}
              <input type="range" min="0" max={Math.max(0, series.length - 1)} value={activeIndex} onChange={(event) => setPoint(Number(event.target.value))} />
            </label>}
            <details className="spending-data"><summary>{t.compareData}</summary><table>
              <thead><tr><th>{t.comparePeriod}</th><th>{t.compare_expense}</th></tr></thead>
              <tbody>{series.map((item) => <tr key={item.key}><th>{dateLabel(item.date)}</th><td>{money(item.value)}</td></tr>)}</tbody>
            </table></details>
          </section>
          <section className="spending-panel">
            <h3>{t.spendingBreakdown}</h3>
            {top && <p className="spending-note">{t.spendingTop.replace("{name}", categoryName(top))}</p>}
            {data.categories.slice(0, showAll ? undefined : 6).map((item) => {
              const share = Number(data.expense) ? Number(item.expense) / Number(data.expense) * 100 : 0;
              return <button className="spending-category" type="button" key={item.id} aria-pressed={category === String(item.id) && !subcategory} onClick={() => {
                setCategory(String(item.id)); setSubcategory(""); setPoint(0);
                chartRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
              }}>
                <span><strong>{categoryName(item)}</strong><small>{money(item.expense)} · {new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(share)}%</small></span>
                <i className="spending-track"><b style={{ width: `${Math.min(100, share)}%` }} /></i>
              </button>;
            })}
            {data.categories.length > 6 && <button type="button" className="spending-more" onClick={() => setShowAll(!showAll)}>{showAll ? t.spendingShowLess : t.spendingShowAll}</button>}
          </section>
        </>}
      </>}
  </TimelineDialog>;
}
