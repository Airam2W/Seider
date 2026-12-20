import { useEffect, useRef, useState } from "react";
import en from "./locales/en.json";
import es from "./locales/es.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import { apiRequest } from "./api";
import "./Timeline.css";

const dictionaries = { en, es, ja, ko };
const currencies = ["USD", "CAD", "MXN", "EUR", "GBP", "JPY", "KRW", "AUD", "CHF"];
const languageNames = { en: "English", es: "Español", ja: "日本語", ko: "한국어" };

function Timeline({ user }) {
  const [language, setLanguage] = useState(() => dictionaries[localStorage.getItem("seider.language")] ? localStorage.getItem("seider.language") : "en");
  const [currency, setCurrency] = useState(() => currencies.includes(localStorage.getItem("seider.currency")) ? localStorage.getItem("seider.currency") : "USD");
  const [dark, setDark] = useState(() => localStorage.getItem("seider.darkMode") === "true");
  const [smartOpen, setSmartOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const [draftLanguage, setDraftLanguage] = useState(language);
  const [draftCurrency, setDraftCurrency] = useState(currency);
  const [rateData, setRateData] = useState(null);
  const [rateErrorCurrency, setRateErrorCurrency] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const dialogRef = useRef(null);
  const currentRates = rateData?.currency === currency ? rateData.rates : null;
  const t = dictionaries[language]?.timeline || dictionaries.en.timeline;
  const userName = user.name || user.email?.split("@")[0] || "";

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = `Seider — ${t.timelineLabel}`;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [language, t.timelineLabel]);

  useEffect(() => {
    if (modal) dialogRef.current?.showModal();
    else if (dialogRef.current?.open) dialogRef.current.close();
  }, [modal]);

  useEffect(() => {
    if (modal !== "exchange") return;
    let active = true;
    let hasRates = false;
    try { hasRates = Boolean(JSON.parse(localStorage.getItem(`seider.exchange.${currency}`) || "null")?.rates); }
    catch { /* Ignore an invalid local cache and request fresh data. */ }
    const cacheKey = `seider.exchange.${currency}`;
    fetch(`https://open.er-api.com/v6/latest/${currency}`)
      .then((response) => {
        if (!response.ok) throw new Error("Rates unavailable");
        return response.json();
      })
      .then((data) => {
        if (data.result !== "success" || !data.rates) throw new Error("Rates unavailable");
        if (!active) return;
        setRateData({ currency, rates: data.rates });
        localStorage.setItem(cacheKey, JSON.stringify({ rates: data.rates, fetchedAt: data.time_last_update_unix }));
      })
      .catch(() => { if (active && !hasRates) setRateErrorCurrency(currency); });
    return () => { active = false; };
  }, [modal, currency]);

  const openSettings = () => {
    setDraftLanguage(language);
    setDraftCurrency(currency);
    setModal("settings");
  };

  const openExchange = () => {
    try {
      const cached = JSON.parse(localStorage.getItem(`seider.exchange.${currency}`) || "null");
      if (cached?.rates) setRateData({ currency, rates: cached.rates });
    } catch { /* Ignore an invalid local cache. */ }
    setRateErrorCurrency("");
    setModal("exchange");
  };

  const changeExchangeCurrency = (nextCurrency) => {
    setCurrency(nextCurrency);
    localStorage.setItem("seider.currency", nextCurrency);
    setRateErrorCurrency("");
    try {
      const cached = JSON.parse(localStorage.getItem(`seider.exchange.${nextCurrency}`) || "null");
      if (cached?.rates) setRateData({ currency: nextCurrency, rates: cached.rates });
    } catch { /* Ignore an invalid local cache. */ }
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
      const response = await apiRequest("/api/auth/logout/", { method: "POST" });
      if (!response.ok) throw new Error("Sign out failed");
      window.location.replace(import.meta.env.BASE_URL);
    } catch {
      setNotice(t.signOutError);
      setLoggingOut(false);
    }
  };

  const top = () => window.scrollTo({ top: 0, behavior: "smooth" });
  const bottom = () => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  const tools = [
    ["futureTool", "pi pi-sparkles"],
    ["searchTool", "pi pi-search"],
    ["spendingTool", "pi pi-chart-pie"],
    ["comparisonTool", "pi pi-chart-line"],
  ];
  const toolModalTitle = tools.find(([key]) => key === modal)?.[0];

  return <div className={`timeline-app ${dark ? "dark-theme" : ""}`}>
    <header className="timeline-toolbar">
      <a className="timeline-brand" href={import.meta.env.BASE_URL} aria-label="Seider home"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="" width="30" height="30"/> <span>Seider</span></a>
      <div className="toolbar-account"><span className="account-avatar">{userName.slice(0, 1).toUpperCase()}</span><span className="account-greeting">{t.greeting.replace("{name}", userName)}</span></div>
      <div className="toolbar-actions">
        <button className="tool-button exchange-button" onClick={openExchange} aria-label={t.exchange}><i className="pi pi-arrow-right-arrow-left"/><span>{t.exchange}</span></button>
        <button className="tool-button logout-button" onClick={handleLogout} disabled={loggingOut} aria-label={loggingOut ? t.loggingOut : t.logout}>{loggingOut ? <><i className="pi pi-spin pi-spinner" aria-hidden="true"/><span className="sr-only">{t.loggingOut}</span></> : <><i className="pi pi-sign-out"/><span>{t.logout}</span></>}</button>
      </div>
    </header>

    <main className="timeline-main">
      <div className="timeline-heading"><span className="timeline-eyebrow">{t.timelineLabel}</span><h1>{t.greeting.replace("{name}", userName)}</h1><p>{t.welcome}</p></div>
      <div className="timeline-controls">
        <div className="smart-menu-wrap">
          <button className={`tool-button smart-toggle ${smartOpen ? "is-open" : ""}`} aria-expanded={smartOpen} onClick={() => setSmartOpen((open) => !open)}><i className="pi pi-sparkles"/><span>{t.smartTools}</span><i className="pi pi-angle-down caret"/></button>
          {smartOpen && <div className="smart-dropdown" role="menu">{tools.map(([key, icon]) => <button role="menuitem" key={key} onClick={() => { setSmartOpen(false); setModal(key); }}><i className={icon}/><span>{t[key]}</span><span className="coming-badge">{t.newBadge}</span></button>)}</div>}
        </div>
        <button className="tool-button" onClick={openSettings}><i className="pi pi-cog"/><span>{t.settings}</span></button>
      </div>

      <section className="timeline-track" aria-label={t.timelineLabel}>
        <article className="timeline-entry entry-start"><span className="timeline-node"><i className="pi pi-sparkles"/></span><div className="timeline-entry-card"><span className="entry-kicker">SEIDER</span><h2>{t.start}</h2></div></article>
        <article className="timeline-entry entry-empty"><span className="timeline-node"><i className="pi pi-plus"/></span><div className="timeline-entry-card empty-card"><span className="empty-illustration"><i className="pi pi-wallet"/></span><h2>{t.emptyTitle}</h2><p>{t.emptyText}</p><button className="add-entry-inline" onClick={() => setModal("entry")}><i className="pi pi-plus"/> {t.addEntry}</button></div></article>
        <article className="timeline-entry entry-welcome"><span className="timeline-node"><i className="pi pi-user"/></span><div className="timeline-entry-card"><span className="entry-kicker">{t.greeting.replace("{name}", userName)}</span><h2>{t.welcome}</h2></div></article>
        <article className="timeline-entry entry-balance"><span className="timeline-node"><i className="pi pi-wallet"/></span><div className="timeline-entry-card balance-entry"><div><span className="entry-kicker">SEIDER</span><h2>{t.balanceTitle}</h2><p>{t.balancePending}</p></div><i className="pi pi-chart-line balance-mark"/></div></article>
      </section>
    </main>

    <div className="timeline-floating-actions"><button className="floating-add" onClick={() => setModal("entry")}><i className="pi pi-plus"/><span>{t.addEntry}</span></button><button className="scroll-action" onClick={bottom} aria-label={t.scrollBottom}><i className="pi pi-angle-down"/></button></div>
    <div className="timeline-bottom-tools"><button className="theme-toggle" onClick={() => { const next = !dark; setDark(next); localStorage.setItem("seider.darkMode", String(next)); }} aria-label={t.darkMode}><i className={`pi ${dark ? "pi-sun" : "pi-moon"}`}/></button><button className="scroll-action" onClick={top} aria-label={t.scrollTop}><i className="pi pi-angle-up"/></button></div>

    <dialog className="timeline-dialog" ref={dialogRef} onCancel={(event) => event.preventDefault()} onClose={() => setModal(null)} aria-labelledby="timeline-modal-title">
      <button className="timeline-dialog-close" aria-label={t.dismiss} onClick={() => setModal(null)}><i className="pi pi-times"/></button>
      {modal === "settings" && <><span className="timeline-eyebrow">SEIDER</span><h2 id="timeline-modal-title">{t.settingsTitle}</h2><p className="dialog-description">{t.settingsIntro}</p><form className="preferences-form" onSubmit={saveSettings}><fieldset><legend>{t.accountSection}</legend><label>{t.profileName}<input value={user.name || ""} readOnly/></label><label>{t.profileEmail}<input value={user.email || ""} readOnly/></label></fieldset><label>{t.language}<select value={draftLanguage} onChange={(event) => setDraftLanguage(event.target.value)}>{Object.entries(languageNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label><label>{t.baseCurrency}<select value={draftCurrency} onChange={(event) => setDraftCurrency(event.target.value)}>{currencies.map((code) => <option key={code} value={code}>{code}</option>)}</select></label><button className="timeline-primary-button" type="submit">{t.saveSettings}</button></form></>}
      {modal === "exchange" && <><span className="timeline-eyebrow">SEIDER</span><h2 id="timeline-modal-title">{t.exchangeTitle}</h2><label className="exchange-base-label">{t.baseCurrency}<select value={currency} onChange={(event) => changeExchangeCurrency(event.target.value)} aria-label={t.baseCurrency}>{currencies.map((code) => <option key={code} value={code}>{code}</option>)}</select></label><p className="dialog-description">{t.exchangeIntro.replace("{currency}", currency)}</p>{!currentRates && rateErrorCurrency !== currency && <p className="rate-status" role="status"><i className="pi pi-spin pi-spinner" aria-hidden="true"/> {t.exchangeLoading}</p>}{rateErrorCurrency === currency && !currentRates && <p className="rate-status rate-error">{t.exchangeError}</p>}{currentRates && <div className="exchange-table-wrap"><table className="exchange-table"><thead><tr><th>{t.baseCurrency}</th><th>1 {currency} =</th></tr></thead><tbody>{currencies.filter((code) => code !== currency).map((code) => <tr key={code}><td>{code}</td><td>{Number(currentRates[code]).toLocaleString(language, { maximumFractionDigits: 4 })} {code}</td></tr>)}</tbody></table></div>}<small className="rate-attribution">{t.exchangeUpdated}</small></>}
      {toolModalTitle && <><span className="timeline-eyebrow">{t.toolsTitle}</span><h2 id="timeline-modal-title">{t[toolModalTitle]}</h2><p className="dialog-description">{t.toolPending}</p><div className="tool-placeholder"><i className={tools.find(([key]) => key === modal)?.[1]}/><p>{t.toolsIntro}</p></div></>}
      {modal === "entry" && <><span className="timeline-eyebrow">SEIDER</span><h2 id="timeline-modal-title">{t.entryTitle}</h2><p className="dialog-description">{t.entryIntro}</p></>}
      <button className="timeline-secondary-button" onClick={() => setModal(null)}>{t.close}</button>
    </dialog>
    {notice && <div className="timeline-toast" role="status"><span>{notice}</span><button onClick={() => setNotice("")} aria-label={t.close}><i className="pi pi-times"/></button></div>}
  </div>;
}

export default Timeline;
