import { useState } from "react";
import TimelineDialog from "./TimelineDialog";
import ReportActions from "./ReportActions";

export default function TimelineReport({ entries, t, language, currency, onClose, amountsVisible }) {
  const [range, setRange] = useState("all");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const valid = range === "all" || (start && end && start <= end);
  const selected = entries.filter(e => range === "all" || (valid && e.date >= start && e.date <= end));
  const money = (n, code) => new Intl.NumberFormat(language, { style: "currency", currency: code }).format(Number(n));
  const date = d => new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(new Date(d + "T12:00:00"));
  const report = { title: t.timelineLabel, language, subtitle: range === "all" ? t.reportAll : (valid ? date(start) + " – " + date(end) : ""), sections: selected.map(e => ({
    heading: date(e.date), rows: [
      ...e.lines.map(l => (t.categoryNames?.[l.category.toLowerCase()] || l.category) + " / " + (t.subcategoryNames?.[l.subcategory.toLowerCase()] || l.subcategory) + " · +" + money(l.income, e.currency) + " − " + money(l.expense, e.currency)),
      t.futureEntryTotal + ": " + money(e.total, e.currency), ...(e.notes ? [new DOMParser().parseFromString(e.notes, "text/html").body.textContent] : [])
    ]
  })) };
  return <TimelineDialog open onClose={onClose} labelledBy="timeline-report-title" closeLabel={t.dismiss}>
    <h2 id="timeline-report-title">{t.reportTimeline}</h2>
    <label className="report-field">{t.reportScope}<select value={range} onChange={e => setRange(e.target.value)}><option value="all">{t.reportAll}</option><option value="range">{t.reportRange}</option></select></label>
    {range === "range" && <div className="report-actions"><label>{t.reportFrom}<input type="date" value={start} onChange={e => setStart(e.target.value)} /></label><label>{t.reportTo}<input type="date" min={start} value={end} onChange={e => setEnd(e.target.value)} /></label></div>}
    {!valid && <p role="alert">{t.reportDates}</p>}
    {!amountsVisible && <p>{t.comparePrivate}</p>}
    <ReportActions report={report} t={t} disabled={!valid || !selected.length || !amountsVisible} />
  </TimelineDialog>;
}
