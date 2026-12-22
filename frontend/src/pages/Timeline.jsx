import { useEffect, useState } from "react";
import en from "../locales/en.json";
import es from "../locales/es.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";
import { apiRequest } from "../api";
import ExchangeModal from "./modals/ExchangeModal";
import EntryModal from "./modals/EntryModal";
import SettingsModal from "./modals/SettingsModal";
import SmartToolModal from "./modals/SmartToolModal";
import { currencyCodes } from "./modals/currencies";
import "./Timeline.css";

const dictionaries = { en, es, ja, ko };
function Timeline({ user }) {
  const [language, setLanguage] = useState(() =>
    dictionaries[localStorage.getItem("seider.language")]
      ? localStorage.getItem("seider.language")
      : "en",
  );
  const [currency, setCurrency] = useState(() =>
    currencyCodes.includes(localStorage.getItem("seider.currency"))
      ? localStorage.getItem("seider.currency")
      : "USD",
  );
  const [dark, setDark] = useState(
    () => localStorage.getItem("seider.darkMode") === "true",
  );
  const [smartOpen, setSmartOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const [draftLanguage, setDraftLanguage] = useState(language);
  const [draftCurrency, setDraftCurrency] = useState(currency);
  const [loggingOut, setLoggingOut] = useState(false);
  const [entries, setEntries] = useState([]);
  const [amountsVisible, setAmountsVisible] = useState(() => localStorage.getItem("seider.amountsVisible") !== "false");
  const t = dictionaries[language]?.timeline || dictionaries.en.timeline;
  const userName = user.name || user.email?.split("@")[0] || "";

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `Seider — ${t.timelineLabel}`;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [language, t.timelineLabel]);

  const loadEntries = async () => {
    try {
      const response = await apiRequest("/api/entries/");
      if (response.ok) { const data = await response.json(); setEntries(data.entries || []); }
    } catch { /* Keep the timeline available if the entry service is temporarily offline. */ }
  };
  useEffect(() => { loadEntries(); }, []);
  const formatEntryTotal = (entry) => {
    const value = Number(entry.total || 0);
    const rate = entry.rates?.[currency];
    const converted = rate ? value * Number(rate) : value;
    return new Intl.NumberFormat(language, { style: "currency", currency: rate ? currency : entry.currency, maximumFractionDigits: 2 }).format(converted);
  };

  const openSettings = () => {
    setDraftLanguage(language);
    setDraftCurrency(currency);
    setModal("settings");
  };

  const openExchange = () => {
    setModal("exchange");
  };

  const saveSettings = (event) => {
    event.preventDefault();
    setLanguage(draftLanguage);
    setCurrency(draftCurrency);
    localStorage.setItem("seider.language", draftLanguage);
    localStorage.setItem("seider.currency", draftCurrency);
    setModal(null);
    setNotice(dictionaries[draftLanguage].timeline.settingsSaved);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      const response = await apiRequest("/api/auth/logout/", {
        method: "POST",
      });
      if (!response.ok) throw new Error("Sign out failed");
      window.location.replace(import.meta.env.BASE_URL);
    } catch {
      setNotice(t.signOutError);
      setLoggingOut(false);
    }
  };

  const top = () => window.scrollTo({ top: 0, behavior: "smooth" });
  const bottom = () =>
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  const tools = [
    ["futureTool", "pi pi-sparkles"],
    ["searchTool", "pi pi-search"],
    ["spendingTool", "pi pi-chart-pie"],
    ["comparisonTool", "pi pi-chart-line"],
  ];
  const toolModalTitle = tools.find(([key]) => key === modal)?.[0];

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
          <h1>{t.greeting.replace("{name}", userName)}</h1>
          <p>{t.welcome}</p>
        </div>
        <div className="timeline-controls">
          <div className="smart-menu-wrap">
            <button
              className={`tool-button smart-toggle ${smartOpen ? "is-open" : ""}`}
              aria-expanded={smartOpen}
              onClick={() => setSmartOpen((open) => !open)}
            >
              <i className="pi pi-sparkles" />
              <span>{t.smartTools}</span>
              <i className="pi pi-angle-down caret" />
            </button>
            {smartOpen && (
              <div className="smart-dropdown" role="menu">
                {tools.map(([key, icon]) => (
                  <button
                    role="menuitem"
                    key={key}
                    onClick={() => {
                      setSmartOpen(false);
                      setModal(key);
                    }}
                  >
                    <i className={icon} />
                    <span>{t[key]}</span>
                    <span className="coming-badge">{t.newBadge}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="tool-button" onClick={openSettings}>
            <i className="pi pi-cog" />
            <span>{t.settings}</span>
          </button>
        </div>

        <section className="timeline-track" aria-label={t.timelineLabel}>
          <article className="timeline-entry entry-start">
            <span className="timeline-node">
              <i className="pi pi-sparkles" />
            </span>
            <div className="timeline-entry-card">
              <span className="entry-kicker">SEIDER</span>
              <h2>{t.start}</h2>
            </div>
          </article>
          {entries.length === 0 && <article className="timeline-entry entry-empty">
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
              {entry.notes && <p>{entry.notes}</p>}
              <details className="saved-entry-details"><summary>{t.entryDetails} · {entry.lines.length}</summary><ul>{entry.lines.map((line, index) => <li key={index}><span>{line.category}{line.subcategory ? ` / ${line.subcategory}` : ""}</span><span>{amountsVisible ? `${line.income !== "0.00" ? `+${line.income}` : ""}${line.expense !== "0.00" ? ` −${line.expense}` : ""} ${entry.currency}` : "••••"}</span></li>)}</ul>{entry.receipts?.map((receipt) => <a key={receipt.id} href={`${import.meta.env.VITE_BACKEND_URL || "http://localhost:8000"}${receipt.url}`} target="_blank" rel="noreferrer">{receipt.contentType?.startsWith("image/") ? <img className="entry-receipt-thumb" src={`${import.meta.env.VITE_BACKEND_URL || "http://localhost:8000"}${receipt.url}`} alt={receipt.name} /> : <span><i className="pi pi-file-pdf" /> {receipt.name}</span>}</a>)}</details>
            </div>
          </article>)}
          <article className="timeline-entry entry-welcome">
            <span className="timeline-node">
              <i className="pi pi-user" />
            </span>
            <div className="timeline-entry-card">
              <span className="entry-kicker">
                {t.greeting.replace("{name}", userName)}
              </span>
              <h2>{t.welcome}</h2>
            </div>
          </article>
          <article className="timeline-entry entry-balance">
            <span className="timeline-node">
              <i className="pi pi-wallet" />
            </span>
            <div className="timeline-entry-card balance-entry">
              <div>
                <span className="entry-kicker">SEIDER</span>
                <h2>{t.balanceTitle}</h2>
                <p>{entries.length ? (amountsVisible ? new Intl.NumberFormat(language, { style: "currency", currency, maximumFractionDigits: 2 }).format(entries.reduce((sum, item) => sum + (Number(item.total || 0) * Number(item.rates?.[currency] || 1)), 0)) : "••••••") : t.balancePending}</p>
              </div>
              <button className="entry-amount-toggle balance-amount-toggle" onClick={() => { const next = !amountsVisible; setAmountsVisible(next); localStorage.setItem("seider.amountsVisible", String(next)); }} aria-label={amountsVisible ? t.hideAmounts : t.showAmounts}><i className={`pi ${amountsVisible ? "pi-eye" : "pi-eye-slash"}`} /></button>
              <i className="pi pi-chart-line balance-mark" />
            </div>
          </article>
        </section>
      </main>

      <div className="timeline-floating-actions">
        <button className="floating-add" onClick={() => setModal("entry")}>
          <i className="pi pi-plus" />
          <span>{t.addEntry}</span>
        </button>
        <button
          className="scroll-action"
          onClick={bottom}
          aria-label={t.scrollBottom}
        >
          <i className="pi pi-angle-down" />
        </button>
      </div>
      <div className="timeline-bottom-tools">
        <button
          className="theme-toggle"
          onClick={() => {
            const next = !dark;
            setDark(next);
            localStorage.setItem("seider.darkMode", String(next));
          }}
          aria-label={t.darkMode}
        >
          <i className={`pi ${dark ? "pi-sun" : "pi-moon"}`} />
        </button>
        <button
          className="scroll-action"
          onClick={top}
          aria-label={t.scrollTop}
        >
          <i className="pi pi-angle-up" />
        </button>
      </div>

      {modal === "exchange" && <ExchangeModal
        open
        onClose={() => setModal(null)}
        language={language}
        preferredCurrency={currency}
        onPreferredCurrencyChange={(nextCurrency) => {
          setCurrency(nextCurrency);
          localStorage.setItem("seider.currency", nextCurrency);
        }}
        t={t}
      />}
      {modal === "settings" && <SettingsModal
        open
        onClose={() => setModal(null)}
        user={user}
        t={t}
        language={draftLanguage}
        currency={draftCurrency}
        onLanguageChange={setDraftLanguage}
        onCurrencyChange={setDraftCurrency}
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
      {toolModalTitle && <SmartToolModal
        open
        onClose={() => setModal(null)}
        toolKey={toolModalTitle}
        t={t}
      />}
      {notice && (
        <div className="timeline-toast" role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label={t.close}>
            <i className="pi pi-times" />
          </button>
        </div>
      )}
    </div>
  );
}

export default Timeline;
