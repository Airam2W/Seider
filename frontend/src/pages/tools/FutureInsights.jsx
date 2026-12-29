import { useEffect, useState } from "react";
import { apiRequest } from "../../api";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import TimelineDialog from "../modals/TimelineDialog";
import "./FutureInsights.css";

function localToday() {
  const day = new Date();
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
}

export default function FutureInsights({ onClose, t, language, currency, amountsVisible }) {
  const [horizon, setHorizon] = useState("tomorrow");
  const [request, setRequest] = useState({ horizon: "tomorrow", revision: 0 });
  const [result, setResult] = useState(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    if (!amountsVisible) return;
    const controller = new AbortController();
    setState("loading"); setResult(null);
    apiRequest("/api/analytics/future/", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
      body: JSON.stringify({ horizon: request.horizon, currency, referenceDate: localToday() }),
    }).then(async (response) => {
      const body = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 422 && body.code === "insufficient_history") {
        setResult(body); setState("insufficient"); return;
      }
      if (!response.ok) throw new Error();
      setResult(body); setState("ready");
    }).catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, [request, currency, amountsVisible]);

  const generate = () => setRequest((old) => ({ horizon, revision: old.revision + 1 }));
  const money = (value) => new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value));
  const dayLabel = (value) => new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(new Date(`${value}T12:00:00`));
  const entries = result?.entries || [];
  const totals = entries.map((entry) => {
    const lines = entry.grupos.flatMap((group) => group.lineas);
    return { income: lines.reduce((sum, line) => sum + Number(line.income), 0),
      expense: lines.reduce((sum, line) => sum + Number(line.expense), 0) };
  });
  const income = totals.reduce((sum, item) => sum + item.income, 0);
  const expense = totals.reduce((sum, item) => sum + item.expense, 0);
  const max = Math.max(1, ...totals.flatMap((item) => [item.income, item.expense]));
  const categoryName = (name) => t.categoryNames?.[name.toLowerCase()] || name;
  const subcategoryName = (name) => t.subcategoryNames?.[name.toLowerCase()] || name;
  const projectedEntries = [...entries].sort((a, b) => a.fecha.localeCompare(b.fecha)).reduce((acc, entry) => {
    const previous = acc.length ? acc[acc.length - 1].projectedBalance : Number(result?.forecastBaseBalance ?? result?.currentBalance ?? 0);
    return [...acc, { ...entry, projectedBalance: previous + Number(entry.total_final) }];
  }, []);

  return <TimelineDialog open onClose={onClose} labelledBy="future-insights-title" closeLabel={t.dismiss} className="future-dialog">
    <span className="timeline-eyebrow">{t.toolsTitle}</span>
    <h2 id="future-insights-title">{t.futureTool}</h2>
    <p className="dialog-description">{t.futureIntro}</p>
    <div className="future-controls">
      <label>{t.futureHorizon}<select value={horizon} disabled={state === "loading"} onChange={(event) => setHorizon(event.target.value)}>
        {["today", "tomorrow", "week", "month"].map((value) => <option value={value} key={value}>{t[`future_${value}`]}</option>)}
      </select></label>
      <button type="button" disabled={state === "loading" || !amountsVisible} onClick={generate}>
        <i className={`pi ${state === "loading" ? "pi-spin pi-spinner" : "pi-sparkles"}`} aria-hidden="true" /> {t.futureGenerate}
      </button>
    </div>
    {!amountsVisible ? <p className="future-note">{t.comparePrivate}</p>
      : state === "loading" ? <LoadingSkeleton label={t.futureLoading} />
      : state === "error" ? <div className="future-state" role="alert"><p>{t.futureError}</p><button type="button" onClick={generate}>{t.searchRetry}</button></div>
      : state === "insufficient" ? <div className="future-state"><i className="pi pi-chart-line" /><h3>{t.futureNeedTitle}</h3>
          <p>{t.futureNeed.replace("{entries}", String(result.historyCount)).replace("{days}", String(result.historyDays)).replace("{minimumEntries}", String(result.minimumEntries)).replace("{minimumDays}", String(result.minimumDays))}</p>
        </div>
      : result && <>
        <p className="future-note"><i className="pi pi-info-circle" aria-hidden="true" /> {t.futureDisclaimer}</p>
        <p className="future-method">{t.futureMethod}: {result.method === "nearest" ? t.futureNearest : result.method === "random_forest" ? t.futureForest : t.futureFrequency} · {t.futureSamples.replace("{count}", String(result.historyCount))}</p>
        {result.method === "nearest" && <p className="future-note">{t.futureNearestNote}</p>}
        {result.skipped > 0 && <p className="future-note">{t.futureSkipped.replace("{count}", String(result.skipped))}</p>}
        {!entries.length ? <p className="future-state">{t.futureNoForecast}</p> : <>
          <div className="future-metrics">
            <article><span>{t.futureIncome}</span><strong>{money(income)}</strong></article>
            <article><span>{t.futureExpense}</span><strong>{money(expense)}</strong></article>
            <article><span>{t.futureNet}</span><strong>{money(income - expense)}</strong></article>
          </div>
          <section className="future-panel">
            <h3>{t.futureChart}</h3>
            <div className="future-legend"><span><i className="future-dot income" /> {t.futureIncome}</span><span><i className="future-dot expense" /> {t.futureExpense}</span></div>
            <div className="future-chart-scroll">
              <div className="future-chart" style={{ minWidth: `${Math.max(0, entries.length * 38)}px` }}>
                {entries.map((entry, index) => <div className="future-column" key={entry.fecha}>
                  <div className="future-bars" aria-hidden="true">
                    <i className="income" style={{ height: `${totals[index].income / max * 100}%` }} />
                    <i className="expense" style={{ height: `${totals[index].expense / max * 100}%` }} />
                  </div>
                  <small>{new Intl.DateTimeFormat(language, { month: "short", day: "numeric" }).format(new Date(`${entry.fecha}T12:00:00`))}</small>
                </div>)}
              </div>
            </div>
          </section>
          <section className="future-panel future-entry-list"><h3>{t.futureDetails}</h3>
            <p className="future-method">{t.futureStartingBalance}: <strong>{money(result.currentBalance || 0)}</strong></p>
            {request.horizon === "today" && <p className="future-note">{t.futureTodayBalanceNote}</p>}
            {result.balanceMissing > 0 && <p className="future-note">{t.futureIncompleteBalance}</p>}
            {projectedEntries.map((entry) => <article className="future-entry-card" key={entry.fecha}>
              <header className="future-entry-header"><div><span className="future-badge"><i className="pi pi-sparkles" /> {t.futurePredicted}</span><h4>{dayLabel(entry.fecha)}</h4></div></header>
              {entry.grupos.map((group) => <div className="future-group" key={group.categoria}>
                <h4>{categoryName(group.categoria)}</h4>
                {group.lineas.map((line, index) => <div className="future-line" key={index}>
                  <span>{subcategoryName(line.subcategoria)} {result.method !== "nearest" && <small>· {t.futureScore} {new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 0 }).format(line.confidence)}</small>}</span>
                  <span className="future-line-amount">
                    {Number(line.income) > 0 && <span>{t.futureIncome}: +{money(line.income)}</span>}
                    {Number(line.expense) > 0 && <span>{t.futureExpense}: −{money(line.expense)}</span>}
                  </span>
                </div>)}
              </div>)}
              <div className="future-entry-notes"><strong>{t.futureNotes}</strong><p>{entry.notas || t.futureNoNotes}</p></div>
              <footer className="future-entry-totals">
                <div><span>{t.futureEntryTotal}</span><strong>{money(entry.total_final)}</strong></div>
                <div><span>{t.futureProjectedBalance}</span><strong>{money(entry.projectedBalance)}</strong></div>
              </footer>
            </article>)}
          </section>
        </>}
      </>}
  </TimelineDialog>;
}
