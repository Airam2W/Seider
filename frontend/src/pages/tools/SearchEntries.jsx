import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../../api";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import TimelineDialog from "../modals/TimelineDialog";
import "./SearchEntries.css";

const emptyFilters = () => ({ q: "", start: "", end: "", min: "", max: "", kind: "all", sort: "newest", categories: [], subcategories: [] });

function plainText(html) {
  return new DOMParser().parseFromString(String(html || ""), "text/html").body.textContent || "";
}

export default function SearchEntries({ open, onClose, onEdit, t, language, amountsVisible }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [categories, setCategories] = useState([]);
  const [results, setResults] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [categoryError, setCategoryError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiRequest("/api/categories/").then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (active) { setCategories(data.categories || []); setCategoryError(false); }
    }).catch(() => { if (active) setCategoryError(true); });
    return () => { active = false; };
  }, [open, retry]);

  useEffect(() => {
    if (!open) return;
    if ((filters.start && filters.end && filters.start > filters.end) ||
        (filters.min !== "" && filters.max !== "" && Number(filters.min) > Number(filters.max))) {
      setLoading(false); setError(false); setResults([]); setCount(0);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ page: String(page), kind: filters.kind, sort: filters.sort });
      for (const key of ["q", "start", "end", "min", "max"]) if (filters[key]) params.set(key, filters[key]);
      filters.categories.forEach((id) => params.append("category", id));
      filters.subcategories.forEach((id) => params.append("subcategory", id));
      try {
        const response = await apiRequest(`/api/entries/search/?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) { setResults(data.entries); setCount(data.count); setPageSize(data.pageSize); }
      } catch {
        if (!controller.signal.aborted) { setError(true); setResults([]); setCount(0); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [filters, page, open, retry]);

  const update = (key, value) => {
    setPage(1);
    setFilters((old) => ({ ...old, [key]: value }));
  };
  const toggle = (key, id) => {
    setPage(1);
    setFilters((old) => {
      const selected = old[key].includes(id) ? old[key].filter((value) => value !== id) : [...old[key], id];
      if (key !== "categories") return { ...old, [key]: selected };
      const allowed = new Set(categories.filter((category) => selected.includes(String(category.id))).flatMap((category) => category.subcategories.map((sub) => String(sub.id))));
      return { ...old, categories: selected, subcategories: selected.length ? old.subcategories.filter((sub) => allowed.has(sub)) : old.subcategories };
    });
  };
  const subcategories = useMemo(() => categories
    .filter((category) => !filters.categories.length || filters.categories.includes(String(category.id)))
    .flatMap((category) => category.subcategories.map((sub) => ({ ...sub, parent: category }))), [categories, filters.categories]);
  const categoryName = (item) => item?.isDefault ? (t.categoryNames?.[item.key] || item.name) : item?.name;
  const subcategoryName = (item) => item?.isDefault ? (t.subcategoryNames?.[item.key] || item.name) : item?.name;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const reset = () => { setFilters(emptyFilters()); setPage(1); };
  const invalidDates = filters.start && filters.end && filters.start > filters.end;
  const invalidAmounts = filters.min !== "" && filters.max !== "" && Number(filters.min) > Number(filters.max);
  const money = (entry) => new Intl.NumberFormat(language, { style: "currency", currency: entry.currency, maximumFractionDigits: 2 }).format(Number(entry.total));
  const dateLabel = (value) => new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(new Date(`${value}T12:00:00`));

  return <TimelineDialog open={open} onClose={onClose} labelledBy="search-entries-title" closeLabel={t.dismiss} className="search-dialog">
    <span className="timeline-eyebrow">{t.toolsTitle}</span>
    <h2 id="search-entries-title">{t.searchTool}</h2>
    <p className="dialog-description">{t.searchIntro}</p>
    <div className="search-workspace">
      <section className="search-filters" aria-label={t.searchFilters}>
        <label className="search-query">{t.searchKeywords}
          <span><i className="pi pi-search" aria-hidden="true" /><input type="search" value={filters.q} maxLength={200} placeholder={t.searchPlaceholder} onChange={(event) => update("q", event.target.value)} /></span>
        </label>
        <details open={window.matchMedia("(min-width: 701px)").matches}>
          <summary>{t.searchFilters}</summary>
          <div className="search-filter-fields">
            <div className="search-pair">
              <label>{t.searchFrom}<input type="date" value={filters.start} onChange={(event) => update("start", event.target.value)} /></label>
              <label>{t.searchTo}<input type="date" value={filters.end} onChange={(event) => update("end", event.target.value)} /></label>
            </div>
            <label>{t.searchType}<select value={filters.kind} onChange={(event) => update("kind", event.target.value)}>
              {["all", "income", "expense", "mixed"].map((kind) => <option key={kind} value={kind}>{t[`searchKind_${kind}`]}</option>)}
            </select></label>
            <div className="search-pair">
              <label>{t.searchMin}<input type="number" step="0.01" value={filters.min} onChange={(event) => update("min", event.target.value)} /></label>
              <label>{t.searchMax}<input type="number" step="0.01" value={filters.max} onChange={(event) => update("max", event.target.value)} /></label>
            </div>
            <small>{t.searchAmountHint}</small>
            {(invalidDates || invalidAmounts) && <p className="search-error" role="alert">{t.searchRangeError}</p>}
            <fieldset><legend>{t.entryCategory}</legend>
              <div className="search-chips">{categories.map((category) => {
                const id = String(category.id);
                return <button key={id} type="button" aria-pressed={filters.categories.includes(id)} onClick={() => toggle("categories", id)}>{categoryName(category)}</button>;
              })}</div>
            </fieldset>
            <fieldset><legend>{t.entrySubcategory}</legend>
              <div className="search-chips">{subcategories.map((sub) => {
                const id = String(sub.id);
                return <button key={id} type="button" aria-pressed={filters.subcategories.includes(id)} onClick={() => toggle("subcategories", id)} title={categoryName(sub.parent)}>{subcategoryName(sub)}</button>;
              })}</div>
            </fieldset>
            {categoryError && <button type="button" className="search-retry" onClick={() => setRetry((value) => value + 1)}>{t.searchRetry}</button>}
          </div>
        </details>
        <button type="button" className="search-reset" onClick={reset}><i className="pi pi-filter-slash" /> {t.searchReset}</button>
      </section>
      <section className="search-results" aria-label={t.searchResults}>
        <div className="search-results-head">
          <strong aria-live="polite">{loading ? t.searchLoading : `${t.searchResults} · ${count}`}</strong>
          <label><span className="sr-only">{t.searchSort}</span><select value={filters.sort} onChange={(event) => update("sort", event.target.value)}>
            {["newest", "oldest", "highest", "lowest"].map((sort) => <option key={sort} value={sort}>{t[`searchSort_${sort}`]}</option>)}
          </select></label>
        </div>
        {error ? <div className="search-empty" role="alert"><p>{t.searchError}</p><button type="button" className="search-retry" onClick={() => setRetry((value) => value + 1)}>{t.searchRetry}</button></div>
          : loading ? <LoadingSkeleton label={t.searchLoading} rows={2} />
          : !results.length ? <div className="search-empty"><i className="pi pi-search" /><p>{t.searchEmpty}</p><button type="button" className="search-retry" onClick={reset}>{t.searchReset}</button></div>
          : <div className="search-result-list" aria-busy={loading}>{results.map((entry) => <article className="search-result-card" key={entry.id}>
            <div className="search-result-top"><time dateTime={entry.date}>{dateLabel(entry.date)}</time><strong>{amountsVisible ? money(entry) : "••••••"}</strong></div>
            <div className="search-result-tags">{[...new Set(entry.lines.map((line) => [t.categoryNames?.[line.category?.toLowerCase()] || line.category, t.subcategoryNames?.[line.subcategory?.toLowerCase()] || line.subcategory].filter(Boolean).join(" / ")))].map((label) => <span key={label}>{label}</span>)}</div>
            {entry.notes && <p>{plainText(entry.notes)}</p>}
            <div className="search-result-actions">
              {!!entry.receipts?.length && <span><i className="pi pi-paperclip" /> {entry.receipts.length}</span>}
              <button type="button" onClick={() => onEdit(entry)}><i className="pi pi-pencil" /> {t.entryEdit}</button>
            </div>
          </article>)}</div>}
        {!error && pages > 1 && <nav className="search-pagination" aria-label={t.searchResults}>
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} aria-label={t.searchPrevious}><i className="pi pi-angle-left" /></button>
          <span>{page} / {pages}</span>
          <button type="button" disabled={page >= pages || loading} onClick={() => setPage((value) => value + 1)} aria-label={t.searchNext}><i className="pi pi-angle-right" /></button>
        </nav>}
      </section>
    </div>
  </TimelineDialog>;
}
