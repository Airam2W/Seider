import { useEffect, useRef, useState } from "react";
import en from "../locales/en.json";
import es from "../locales/es.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";
import { apiRequest } from "../api";
import { useNotifications, queueNotification } from "../components/Notifications";
import { ThemeToggle } from "../components/Theme";
import { useTheme } from "../components/ThemeContext";
import ScrollControls from "../components/ScrollControls";
import LoadingSkeleton from "../components/LoadingSkeleton";
import TimelineReport from "./modals/TimelineReport";
import ExchangeModal from "./modals/ExchangeModal";
import EntryModal from "./modals/EntryModal";
import SettingsModal from "./modals/SettingsModal";
import FutureInsights from "./tools/FutureInsights";
import SearchEntries from "./tools/SearchEntries";
import ComparePeriods from "./tools/ComparePeriods";
import SpendingInsights from "./tools/SpendingInsights";
import { currencyCodes } from "./modals/currencies";
import { sanitizeRichText } from "./richText";
import "./Timeline.css";

const dictionaries = { en, es, ja, ko };
function Timeline({ user }) {
  const [language, setLanguage] = useState(() =>
    dictionaries[localStorage.getItem("seider.language")]
      ? localStorage.getItem("seider.language")
      : "en",
  );
  const [currency, setCurrency] = useState(() =>
    currencyCodes.includes(user.baseCurrency) ? user.baseCurrency :
      currencyCodes.includes(localStorage.getItem("seider.currency")) ? localStorage.getItem("seider.currency") : "USD",
  );
  const { dark } = useTheme();
  const [smartOpen, setSmartOpen] = useState(false);
  const smartMenuRef = useRef(null);
  const [modal, setModal] = useState(null);
  const notify = useNotifications();
  const setNotice = (message, type = "success") => notify(message, type);
  const [draftLanguage, setDraftLanguage] = useState(language);
  const [draftCurrency, setDraftCurrency] = useState(currency);
  const [goal, setGoal] = useState(user.goal || "prefer_not_to_say");
  const [draftGoal, setDraftGoal] = useState(goal);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [draftProfileName, setDraftProfileName] = useState(user.name || "");
  const [loggingOut, setLoggingOut] = useState(false);
  const [entries, setEntries] = useState([]);
  const [entriesLoaded, setEntriesLoaded] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [deleteEntryId, setDeleteEntryId] = useState(null);
  const [amountsVisible, setAmountsVisible] = useState(() => localStorage.getItem("seider.amountsVisible") !== "false");
  const [profileName, setProfileName] = useState(user.name || "");
  const t = dictionaries[language]?.timeline || dictionaries.en.timeline;
  const userName = profileName || user.email?.split("@")[0] || "";

  useEffect(() => {
    if (!smartOpen) return undefined;
    const onPointerDown = (event) => {
      if (!smartMenuRef.current?.contains(event.target)) setSmartOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setSmartOpen(false);
        smartMenuRef.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [smartOpen]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `Seider — ${t.timelineLabel}`;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [language, t.timelineLabel]);

  const loadEntries = async () => {
    try {
      const response = await apiRequest("/api/entries/");
      if (!response.ok) throw new Error();
      const data = await response.json();
      setEntries([...(data.entries || [])].sort((a, b) => a.date.localeCompare(b.date) || Number(a.id) - Number(b.id)));
    } catch { notify(t.timelineLoadError, "error"); }
    finally { setEntriesLoaded(true); }
  };
  useEffect(() => { loadEntries(); }, []);
  useEffect(() => {
    if (!entriesLoaded) return undefined;
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    let frame = 0;
    let timer = 0;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
    };
    const scrollTo = (top) => window.scrollTo({ top, behavior: "instant" });
    const bottom = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    scrollTo(0);
    timer = window.setTimeout(() => {
      if (cancelled) return;
      const destination = bottom();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        scrollTo(destination);
        return;
      }
      let began;
      const duration = Math.min(1000, Math.max(600, destination * 0.45));
      const animate = (now) => {
        if (cancelled) return;
        if (began === undefined) began = now;
        const progress = Math.min(1, (now - began) / duration);
        const eased = progress * progress * (3 - 2 * progress);
        scrollTo(destination * eased);
        if (progress < 1) frame = window.requestAnimationFrame(animate);
      };
      frame = window.requestAnimationFrame(animate);
    }, 220);
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("touchstart", cancel, { passive: true });
    window.addEventListener("pointerdown", cancel, { passive: true });
    window.addEventListener("keydown", cancel);
    return () => {
      cancel();
      window.history.scrollRestoration = previousRestoration;
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchstart", cancel);
      window.removeEventListener("pointerdown", cancel);
      window.removeEventListener("keydown", cancel);
    };
  }, [entriesLoaded]);
  const formatEntryTotal = (entry) => {
    const value = Number(entry.total || 0);
    const rate = entry.rates?.[currency];
    const converted = rate ? value * Number(rate) : value;
    return new Intl.NumberFormat(language, { style: "currency", currency: rate ? currency : entry.currency, maximumFractionDigits: 2 }).format(converted);
  };

  const openSettings = () => {
    setDraftLanguage(language);
    setDraftCurrency(currency);
    setDraftGoal(goal);
    setDraftProfileName(profileName);
    setModal("settings");
  };

  const openExchange = () => {
    setModal("exchange");
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setSettingsSaving(true);
    try {
      const response = await apiRequest("/api/preferences/", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseCurrency: draftCurrency }),
      });
      if (!response.ok) throw new Error();
      setLanguage(draftLanguage); setCurrency(draftCurrency);
      localStorage.setItem("seider.language", draftLanguage);
      localStorage.setItem("seider.currency", draftCurrency);
      setModal(null);
      setNotice(dictionaries[draftLanguage].timeline.settingsSaved);
    } catch { setNotice(t.preferencesError, "error"); }
    finally { setSettingsSaving(false); }
  };

  const saveGoal = async () => {
    try {
      const response = await apiRequest("/api/preferences/", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: draftGoal }),
      });
      if (!response.ok) throw new Error();
      setGoal(draftGoal);
      setNotice(t.onboardSaved);
      return true;
    } catch { setNotice(t.preferencesError, "error"); return false; }
  };

  const changePreferredCurrency = async (nextCurrency) => {
    try {
      const response = await apiRequest("/api/preferences/", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseCurrency: nextCurrency }),
      });
      if (!response.ok) throw new Error();
      setCurrency(nextCurrency);
      localStorage.setItem("seider.currency", nextCurrency);
    } catch { setNotice(t.preferencesError, "error"); }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      const response = await apiRequest("/api/auth/logout/", {
        method: "POST",
      });
      if (!response.ok) throw new Error("Sign out failed");
      queueNotification(t.signedOut);
      window.location.replace(import.meta.env.BASE_URL);
    } catch {
      setNotice(t.signOutError, "error");
      setLoggingOut(false);
    }
  };

  const deleteEntry = async (entryId) => {
    try {
      const response = await apiRequest(`/api/entries/${entryId}/`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      setDeleteEntryId(null); await loadEntries(); setNotice(t.entryDeleted);
    } catch { setNotice(t.entryDeleteError, "error"); }
  };
  const tools = [
    ["futureTool", "pi pi-sparkles"],
    ["searchTool", "pi pi-search"],
    ["spendingTool", "pi pi-chart-pie"],
    ["comparisonTool", "pi pi-chart-line"],
  ];

  return (
    <div className={`timeline-app ${dark ? "dark-theme" : ""}`}>
      <header className="timeline-toolbar">
        <a
          className="timeline-brand"
          href={import.meta.env.BASE_URL}
          aria-label="Seider home"
        >
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt=""
            width="30"
            height="30"
          />{" "}
          <span>Seider</span>
        </a>
        <div className="toolbar-actions">
          <button className="tool-button" onClick={() => setModal("report")} aria-label={t.reportTimeline}><i className="pi pi-file-pdf" /> <span>{t.reportTimeline}</span></button>
          <div className="smart-menu-wrap header-smart-wrap" ref={smartMenuRef}>
            <button className={`tool-button smart-toggle ${smartOpen ? "is-open" : ""}`} aria-expanded={smartOpen} aria-label={t.smartTools} onClick={() => setSmartOpen((value) => !value)}><i className="pi pi-sparkles" /><span>{t.smartTools}</span><i className="pi pi-angle-down caret" /></button>
            {smartOpen && <div className="smart-dropdown header-smart-dropdown" role="menu">{tools.map(([key, icon]) => <button role="menuitem" key={key} onClick={() => { setSmartOpen(false); setModal(key); }}><i className={icon} /><span>{t[key]}</span>{}</button>)}</div>}
          </div>
          <button className="tool-button header-settings" onClick={openSettings} aria-label={t.settings}><i className="pi pi-cog" /><span>{t.settings}</span></button>
          <button
            className="tool-button exchange-button"
            onClick={openExchange}
            aria-label={t.exchange}
          >
            <i className="pi pi-arrow-right-arrow-left" />
            <span>{t.exchange}</span>
          </button>
          <button
            className="tool-button logout-button"
            onClick={handleLogout}
            disabled={loggingOut}
            aria-label={loggingOut ? t.loggingOut : t.logout}
          >
            {loggingOut ? (
              <>
                <i className="pi pi-spin pi-spinner" aria-hidden="true" />
                <span className="sr-only">{t.loggingOut}</span>
              </>
            ) : (
              <>
                <i className="pi pi-sign-out" />
                <span>{t.logout}</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="timeline-main">
        <div className="timeline-heading">
          <span className="timeline-eyebrow">{t.timelineLabel}</span>
          <div className="timeline-greeting"><span className="greeting-avatar"><i className="pi pi-user" /></span><h1>{t.greeting.replace("{name}", userName)}</h1><span className="greeting-sparkle"><i className="pi pi-sparkles" /></span></div>
        </div>

        <section className="timeline-track" aria-label={t.timelineLabel}>
          <article className="timeline-entry entry-start">
            <span className="timeline-node">
              <i className="pi pi-sparkles" />
            </span>
            <div className="timeline-entry-card">
              <span className="entry-kicker">SEIDER</span>
              <h2>{t.firstVisitTitle}</h2>
              <p>{t.firstVisitMessage.replace("{date}", new Intl.DateTimeFormat(language, { dateStyle: "long" }).format(user.createdAt ? new Date(user.createdAt) : new Date())).replace("{time}", new Intl.DateTimeFormat(language, { timeStyle: "short" }).format(user.createdAt ? new Date(user.createdAt) : new Date()))}</p>
            </div>
          </article>
          {!entriesLoaded && <LoadingSkeleton label={t.timelineLoading || t.sessionChecking} />}
          {entriesLoaded && entries.length === 0 && <article className="timeline-entry entry-empty">
            <span className="timeline-node">
              <i className="pi pi-plus" />
            </span>
            <div className="timeline-entry-card empty-card">
              <span className="empty-illustration">
                <i className="pi pi-wallet" />
              </span>
              <h2>{t.emptyTitle}</h2>
              <p>{t.emptyText}</p>
              <button
                className="add-entry-inline"
                onClick={() => setModal("entry")}
              >
                <i className="pi pi-plus" /> {t.addEntry}
              </button>
            </div>
          </article>}
          {entries.map((entry) => <article className="timeline-entry" key={entry.id}>
            <span className="timeline-node"><i className="pi pi-wallet" /></span>
            <div className="timeline-entry-card saved-entry-card">
              <div className="saved-entry-heading"><div><span className="entry-kicker">{new Date(`${entry.date}T12:00:00`).toLocaleDateString(language, { dateStyle: "medium" })}</span><h2>{entry.lines.map((line) => t.categoryNames?.[line.category?.toLowerCase()] || line.category).filter((name, index, list) => list.indexOf(name) === index).join(" · ") || t.entryTitle}</h2></div>
                <button className="entry-amount-toggle" onClick={() => { const next = !amountsVisible; setAmountsVisible(next); localStorage.setItem("seider.amountsVisible", String(next)); }} aria-label={amountsVisible ? t.hideAmounts : t.showAmounts}><i className={`pi ${amountsVisible ? "pi-eye" : "pi-eye-slash"}`} /></button>
                <strong className="saved-entry-total">{amountsVisible ? formatEntryTotal(entry) : "••••••"}</strong></div>
              {entry.notes && <div className="saved-entry-notes" dangerouslySetInnerHTML={{ __html: sanitizeRichText(entry.notes) }} />}
              <div className="saved-entry-actions"><button type="button" aria-label={t.entryEdit} title={t.entryEdit} onClick={() => { setEditingEntry(entry); setModal("edit-entry"); }}><i className="pi pi-pencil" /></button><button type="button" aria-label={t.entryDelete} title={t.entryDelete} onClick={() => setDeleteEntryId(String(entry.id))}><i className="pi pi-trash" /></button></div>
              {deleteEntryId === String(entry.id) && <div className="entry-delete-confirm" role="alertdialog"><span>{t.entryDeleteConfirm}</span><button type="button" onClick={() => deleteEntry(entry.id)}>{t.entryDelete}</button><button type="button" onClick={() => setDeleteEntryId(null)}>{t.cancel}</button></div>}
              <details className="saved-entry-details"><summary>{t.entryDetails} · {entry.lines.length}</summary><ul>{entry.lines.map((line, index) => <li key={index}><span>{line.category}{line.subcategory ? ` / ${line.subcategory}` : ""}</span><span>{amountsVisible ? `${line.income !== "0.00" ? `+${line.income}` : ""}${line.expense !== "0.00" ? ` −${line.expense}` : ""} ${entry.currency}` : "••••"}</span></li>)}</ul>{entry.receipts?.map((receipt) => <a key={receipt.id} href={`${import.meta.env.VITE_BACKEND_URL || "http://localhost:8000"}${receipt.url}`} target="_blank" rel="noreferrer">{receipt.contentType?.startsWith("image/") ? <img className="entry-receipt-thumb" src={`${import.meta.env.VITE_BACKEND_URL || "http://localhost:8000"}${receipt.url}`} alt={receipt.name} /> : <span><i className="pi pi-file-pdf" /> {receipt.name}</span>}</a>)}</details>
            </div>
          </article>)}
          <aside className="current-balance-sticky" aria-label={t.balanceTitle}>
            <strong>{entries.length ? (amountsVisible ? new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 2 }).format(entries.reduce((sum, item) => sum + (Number(item.total || 0) * Number(item.rates?.[currency] || 1)), 0)) : "••••••") : "—"}</strong>
              <button className="entry-amount-toggle balance-amount-toggle" onClick={() => { const next = !amountsVisible; setAmountsVisible(next); localStorage.setItem("seider.amountsVisible", String(next)); }} aria-label={amountsVisible ? t.hideAmounts : t.showAmounts}><i className={`pi ${amountsVisible ? "pi-eye" : "pi-eye-slash"}`} /></button>
          </aside>
        </section>
      </main>

      <div className="timeline-floating-actions">
        <button className="floating-add" onClick={() => setModal("entry")}><i className="pi pi-plus" /><span>{t.addEntry}</span></button>
      </div>
      <div className="timeline-bottom-tools">
        <ThemeToggle t={dictionaries[language]} className="theme-toggle" />
        <ScrollControls topLabel={t.scrollTop} bottomLabel={t.scrollBottom} />
      </div>

      {modal === "report" && <TimelineReport entries={entries} t={t} language={language} currency={currency} amountsVisible={amountsVisible} onClose={() => setModal(null)} />}
      {modal === "exchange" && <ExchangeModal
        open
        onClose={() => setModal(null)}
        language={language}
        preferredCurrency={currency}
        onPreferredCurrencyChange={changePreferredCurrency}
        t={t}
      />}
      {modal === "settings" && <SettingsModal
        open
        onClose={() => setModal(null)}
        user={user}
        name={draftProfileName}
        onNameChange={setDraftProfileName}
        onNameUpdated={setProfileName}
        onEntriesDeleted={() => setEntries([])}
        t={t}
        language={draftLanguage}
        currency={draftCurrency}
        onLanguageChange={setDraftLanguage}
        onCurrencyChange={setDraftCurrency}
        goal={draftGoal}
        onGoalChange={setDraftGoal}
        onSaveGoal={saveGoal}
        saving={settingsSaving}
        onSubmit={saveSettings}
      />}
      {modal === "entry" && <EntryModal
        open
        onClose={() => setModal(null)}
        t={t}
        currency={currency}
        language={language}
        onSaved={() => { loadEntries(); setNotice(t.entrySaved); }}
      />}
      {modal === "edit-entry" && <EntryModal open onClose={() => { setModal(null); setEditingEntry(null); }} t={t} currency={editingEntry?.currency || currency} language={language} initialEntry={editingEntry} onSaved={() => { loadEntries(); setModal(null); setEditingEntry(null); setNotice(t.entryUpdated); }} />}
      {modal === "searchTool" && <SearchEntries open onClose={() => setModal(null)} t={t} language={language} amountsVisible={amountsVisible} onEdit={(entry) => { setEditingEntry(entry); setModal("edit-entry"); }} />}
      {modal === "comparisonTool" && <ComparePeriods onClose={() => setModal(null)} t={t} language={language} currency={currency} amountsVisible={amountsVisible} />}
      {modal === "spendingTool" && <SpendingInsights onClose={() => setModal(null)} t={t} language={language} currency={currency} amountsVisible={amountsVisible} />}
      {modal === "futureTool" && <FutureInsights onClose={() => setModal(null)} t={t} language={language} currency={currency} amountsVisible={amountsVisible} />}
    </div>
  );
}

export default Timeline;
