import { useEffect, useState } from "react";
import { apiRequest } from "../../api";
import ReportActions from "../modals/ReportActions";
import TimelineDialog from "../modals/TimelineDialog";
import "./ComparePeriods.css";

function localToday() {
  const day = new Date();
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

export default function ComparePeriods({ onClose, t, language, currency, amountsVisible }) {
  const [period, setPeriod] = useState("month");
  const [mode, setMode] = useState("elapsed");
  const [metric, setMetric] = useState("expense");
  const [group, setGroup] = useState("categories");
  const [historyId, setHistoryId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(false); setData(null);
    const params = new URLSearchParams({ today: localToday(), period, mode, currency });
    apiRequest(`/api/analytics/compare/?${params}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!controller.signal.aborted) setData(result);
    }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [period, mode, currency, retry]);

  const money = (value) => amountsVisible
    ? new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value))
    : "••••••";
  const dateLabel = (value, options = { dateStyle: "medium" }) =>
    new Intl.DateTimeFormat(language, options).format(new Date(`${value}T12:00:00`));
  const range = (item) => `${dateLabel(item.start)} – ${dateLabel(item.end)}`;
  const labelFor = (item) => item.isDefault
    ? (t[group === "categories" ? "categoryNames" : "subcategoryNames"]?.[item.key] || item.name)
    : item.name;
  const groups = data ? [...data[group]].sort((a, b) =>
    Math.abs(Number(b.current[metric]) - Number(b.previous[metric])) - Math.abs(Number(a.current[metric]) - Number(a.previous[metric]))) : [];
  const chartMax = data ? Math.max(1, ...data.history.flatMap((item) => [Number(item.totals.income), Number(item.totals.expense)])) : 1;
  const groupMax = Math.max(1, ...groups.slice(0, 8).flatMap((item) => [Number(item.current[metric]), Number(item.previous[metric])]));
  const missing = data ? data.history.reduce((sum, item) => sum + item.totals.unconverted, 0) : 0;
  const series = data ? (group === "categories" ? data.categoryHistory : data.subcategoryHistory) : [];
  const selectedSeries = series.find((item) => String(item.id) === historyId) || series[0];
  const seriesMax = selectedSeries ? Math.max(1, ...selectedSeries.values.map((item) => Number(item[metric]))) : 1;
  const biggest = groups.find((item) => Number(item.current[metric]) !== Number(item.previous[metric]));

  return <TimelineDialog open onClose={onClose} labelledBy="compare-periods-title" closeLabel={t.dismiss} className="compare-dialog">
    <span className="timeline-eyebrow">{t.toolsTitle}</span>
    <h2 id="compare-periods-title">{t.comparisonTool}</h2>
    <p className="dialog-description">{t.compareIntro}</p>
    <div className="compare-controls">
      <div className="compare-periods" role="group" aria-label={t.comparePeriod}>
        {["week", "month", "year"].map((value) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)}>{t[`compare_${value}`]}</button>)}
      </div>
      <label>{t.compareBasis}<select value={mode} onChange={(event) => setMode(event.target.value)}>
        <option value="elapsed">{t.compareElapsed}</option><option value="full">{t.compareFull}</option>
      </select></label>
      <span className="compare-currency"><i className="pi pi-wallet" aria-hidden="true" /> {currency}</span>
    </div>
    {loading ? <div className="compare-state" role="status"><i className="pi pi-spin pi-spinner" /> {t.compareLoading}</div>
      : error ? <div className="compare-state" role="alert"><p>{t.compareError}</p><button type="button" onClick={() => setRetry((value) => value + 1)}>{t.searchRetry}</button></div>
      : data && <>
        <ReportActions t={t} disabled={!amountsVisible} report={{ title: t.comparisonTool, language, subtitle: t[`compare_${period}`] + " · " + (mode === "elapsed" ? t.compareElapsed : t.compareFull) + " · " + currency, sections: [{ heading: t.compareCurrent + " · " + range(data.current), rows: ["income", "expense", "net"].map(k => t[`compare_${k}`] + ": " + money(data.current.totals[k])) }, { heading: t.comparePrevious + " · " + range(data.previous), rows: ["income", "expense", "net"].map(k => t[`compare_${k}`] + ": " + money(data.previous.totals[k])) }, { heading: t.compareGroup, rows: groups.map(item => labelFor(item) + " · " + money(item.current[metric]) + " / " + money(item.previous[metric])) }, { heading: t.compareGroupHistory, rows: data.history.map(item => range(item) + ": " + money(item.totals[metric])) }] }} />
        <div className="compare-ranges">
          <div><span>{t.compareCurrent}</span><strong>{range(data.current)}</strong></div>
          <div><span>{t.comparePrevious}</span><strong>{range(data.previous)}</strong></div>
        </div>
        {missing > 0 && <p className="compare-note"><i className="pi pi-info-circle" /> {t.compareMissing.replace("{count}", String(missing))}</p>}
        {!amountsVisible ? <p className="compare-note">{t.comparePrivate}</p> : <>
          <div className="compare-metrics">
            {["income", "expense", "net"].map((key) => {
              const current = Number(data.current.totals[key]), previous = Number(data.previous.totals[key]);
              const diff = current - previous;
              return <article key={key}><span>{t[`compare_${key}`]}</span><strong>{money(current)}</strong>
                <small>{t.comparePrevious}: {money(previous)}</small>
                <p>{diff === 0 ? t.compareUnchanged : `${diff > 0 ? "+" : "−"}${money(Math.abs(diff))}`}</p>
              </article>;
            })}
          </div>
          {!data.current.totals.count && !data.previous.totals.count && <p className="compare-note">{t.compareNoData}</p>}
          <section className="compare-panel">
            <h3>{t.compareHistory}</h3><p>{t.compareHistoryHint}</p>
            <div className="compare-legend"><span><i className="compare-dot income" /> {t.compare_income}</span><span><i className="compare-dot expense" /> {t.compare_expense}</span></div>
            <div className="compare-chart" role="img" aria-label={t.compareHistory}>
              {data.history.map((item) => <div className="compare-chart-column" key={item.start}>
                <div className="compare-bars">
                  <span className="income" style={{ height: `${Number(item.totals.income) / chartMax * 100}%` }} />
                  <span className="expense" style={{ height: `${Number(item.totals.expense) / chartMax * 100}%` }} />
                </div>
                <small>{dateLabel(item.start, period === "year" ? { year: "numeric" } : { month: "short", day: "numeric" })}</small>
              </div>)}
            </div>
            <details className="compare-data"><summary>{t.compareData}</summary>
              <table><thead><tr><th>{t.comparePeriod}</th><th>{t.compare_income}</th><th>{t.compare_expense}</th></tr></thead>
                <tbody>{data.history.map((item) => <tr key={item.start}><th>{range(item)}</th><td>{money(item.totals.income)}</td><td>{money(item.totals.expense)}</td></tr>)}</tbody></table>
            </details>
          </section>
          <section className="compare-panel">
            <h3>{t.compareBreakdown}</h3>
            <div className="compare-break-controls">
              <label>{t.compareGroup}<select value={group} onChange={(event) => { setGroup(event.target.value); setHistoryId(""); }}>
                <option value="categories">{t.entryCategory}</option><option value="subcategories">{t.entrySubcategory}</option>
              </select></label>
              <label>{t.compareMeasure}<select value={metric} onChange={(event) => setMetric(event.target.value)}>
                <option value="expense">{t.compare_expense}</option><option value="income">{t.compare_income}</option>
              </select></label>
            </div>
            {biggest && <p className="compare-insight"><i className="pi pi-info-circle" /> {t.compareLargest.replace("{name}", labelFor(biggest))}</p>}
            {!groups.length ? <p>{t.compareNoData}</p> : <>
              <div className="compare-legend"><span><i className="compare-dot current" /> {t.compareCurrent}</span><span><i className="compare-dot previous" /> {t.comparePrevious}</span></div>
              {groups.slice(0, 8).map((item) => <div className="compare-group" key={item.id}>
                <strong>{labelFor(item)}{group === "subcategories" && item.parent ? ` · ${item.parent}` : ""}</strong>
                {["current", "previous"].map((side) => <div className="compare-group-row" key={side}>
                  <span className="compare-track"><i className={side} style={{ width: `${Number(item[side][metric]) / groupMax * 100}%` }} /></span>
                  <small>{money(item[side][metric])}</small>
                </div>)}
              </div>)}
              {groups.length > 8 && <p>{t.compareTop.replace("{count}", "8")}</p>}
            </>}
          </section>
          {selectedSeries && <section className="compare-panel">
            <h3>{t.compareGroupHistory}</h3>
            <div className="compare-break-controls"><label>{t.compareGroup}<select value={String(selectedSeries.id)} onChange={(event) => setHistoryId(event.target.value)}>
              {series.map((item) => <option key={item.id} value={item.id}>
                {labelFor(item)}{group === "subcategories" && item.parent ? ` · ${item.parent}` : ""}
              </option>)}
            </select></label></div>
            <p>{t[`compare_${metric}`]} · {t.compareHistoryHint}</p>
            <div className="compare-chart" role="img" aria-label={t.compareGroupHistory}>
              {selectedSeries.values.map((value, index) => <div className="compare-chart-column" key={data.history[index].start}>
                <div className="compare-bars"><span className={metric} style={{ height: `${Number(value[metric]) / seriesMax * 100}%` }} /></div>
                <small>{dateLabel(data.history[index].start, period === "year" ? { year: "numeric" } : { month: "short", day: "numeric" })}</small>
              </div>)}
            </div>
            <details className="compare-data"><summary>{t.compareData}</summary><table>
              <thead><tr><th>{t.comparePeriod}</th><th>{t[`compare_${metric}`]}</th></tr></thead>
              <tbody>{selectedSeries.values.map((value, index) => <tr key={data.history[index].start}>
                <th>{range(data.history[index])}</th><td>{money(value[metric])}</td>
              </tr>)}</tbody>
            </table></details>
          </section>}
        </>}
      </>}
  </TimelineDialog>;
}
