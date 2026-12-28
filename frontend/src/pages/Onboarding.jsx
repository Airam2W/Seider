import { useState } from "react";
import { apiRequest } from "../api";
import { supportedCurrencies } from "./modals/currencies";
import { useNotifications } from "../components/Notifications";
import en from "../locales/en.json";
import es from "../locales/es.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";
import "./Onboarding.css";

const dictionaries = { en, es, ja, ko };
const languages = { en: "English", es: "Español", ja: "日本語", ko: "한국어" };
export const goals = ["daily_spending", "bills_and_income", "save_money", "prefer_not_to_say"];
const discoveries = ["friend_family", "social_media", "search_engine", "github_dev", "other", "prefer_not_to_say"];
const zones = {
  "America/Mexico_City": "MXN", "America/Cancun": "MXN", "America/Tijuana": "MXN",
  "Asia/Tokyo": "JPY", "Asia/Seoul": "KRW", "Asia/Shanghai": "CNY", "Asia/Hong_Kong": "CNY",
  "Europe/London": "GBP", "Europe/Paris": "EUR", "Europe/Berlin": "EUR", "Europe/Madrid": "EUR",
  "Europe/Amsterdam": "EUR", "Europe/Rome": "EUR", "Europe/Dublin": "EUR", "Europe/Lisbon": "EUR",
  "Europe/Zurich": "CHF", "Europe/Stockholm": "SEK", "America/Toronto": "CAD",
  "America/Vancouver": "CAD", "Australia/Sydney": "AUD", "Australia/Melbourne": "AUD", "Pacific/Auckland": "NZD",
};
const regions = { MX: "MXN", JP: "JPY", KR: "KRW", CN: "CNY", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD",
  CH: "CHF", SE: "SEK", DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", IE: "EUR", PT: "EUR", NL: "EUR",
  AT: "EUR", BE: "EUR", FI: "EUR", GR: "EUR", US: "USD" };

function suggestedCurrency() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zones[zone]) return zones[zone];
    for (const language of navigator.languages || [navigator.language]) {
      const region = new Intl.Locale(language).region;
      if (regions[region]) return regions[region];
    }
  } catch { /* Use the default when locale information is unavailable. */ }
  return "USD";
}

export function goalLabel(t, goal) {
  return t[`onboardGoal_${goal}`];
}

export default function Onboarding({ onComplete }) {
  const notify = useNotifications();
  const [language, setLanguage] = useState(() => dictionaries[localStorage.getItem("seider.language")] ? localStorage.getItem("seider.language") : "en");
  const [suggestion] = useState(suggestedCurrency);
  const [currency, setCurrency] = useState(suggestion);
  const [goal, setGoal] = useState("prefer_not_to_say");
  const [discovery, setDiscovery] = useState("prefer_not_to_say");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const t = dictionaries[language];
  const currencyName = (code) => {
    try { return new Intl.DisplayNames([language], { type: "currency" }).of(code) || code; }
    catch { return code; }
  };
  const changeLanguage = (value) => {
    localStorage.setItem("seider.language", value);
    document.documentElement.lang = value;
    setLanguage(value);
  };
  const finish = async () => {
    setBusy(true); setError(false);
    try {
      const response = await apiRequest("/api/onboarding/complete/", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseCurrency: currency, goal, discovery }),
      });
      if (!response.ok) throw new Error();
      const profile = await response.json();
      localStorage.setItem("seider.currency", profile.baseCurrency);
      notify(t.onboardSuccess, "success");
      onComplete(profile);
    } catch { setError(true); notify(t.onboardError, "error"); }
    finally { setBusy(false); }
  };
  const option = (value, selected, onSelect, label, description, icon, subtle = false) =>
    <button type="button" key={value} className={`onboard-option ${subtle ? "subtle" : ""}`} aria-pressed={selected === value} onClick={() => onSelect(value)}>
      {icon && <i className={`pi ${icon}`} aria-hidden="true" />}
      <span><strong>{label}</strong>{description && <small>{description}</small>}</span>
      <i className={`pi ${selected === value ? "pi-check-circle" : "pi-circle"} onboard-check`} aria-hidden="true" />
    </button>;

  return <main className="onboard-page">
    <div className="onboard-shell">
      <header className="onboard-header">
        <div className="onboard-brand"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="" /> Seider</div>
        <label className="onboard-language"><i className="pi pi-globe" aria-hidden="true" /><span className="sr-only">{t.language}</span>
          <select value={language} onChange={(event) => changeLanguage(event.target.value)}>{Object.entries(languages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>
        </label>
      </header>
      <section className="onboard-card" aria-labelledby="onboard-title">
        <div className="onboard-progress">
          <span>{t.onboardStep.replace("{step}", String(step + 1))}</span>
          <div className="onboard-progress-bars" role="progressbar" aria-label={t.onboardProgress} aria-valuemin={1} aria-valuemax={3} aria-valuenow={step + 1}>
            {[0, 1, 2].map((index) => <i key={index} className={index <= step ? "active" : ""} />)}
          </div>
        </div>
        <div className="onboard-step-content" key={step}>
          <span className="onboard-eyebrow">SEIDER</span>
          <h1 id="onboard-title">{[t.onboardCurrencyTitle, t.onboardGoalTitle, t.onboardDiscoveryTitle][step]}</h1>
          <p>{[t.onboardCurrencyIntro, t.onboardGoalIntro, t.onboardDiscoveryIntro][step]}</p>
          {step === 0 && <>
            <p className="onboard-suggestion"><i className="pi pi-sparkles" /> {t.onboardSuggested} · {suggestion}</p>
            <div className="onboard-options currency-options">
              {[...supportedCurrencies].sort((a, b) => Number(b.code === suggestion) - Number(a.code === suggestion)).map(({ code, flag }) =>
                option(code, currency, setCurrency, `${flag}  ${code}`, currencyName(code)))}
            </div>
          </>}
          {step === 1 && <div className="onboard-options">
            {goals.map((value, index) => option(value, goal, setGoal, t[`onboardGoal_${value}`],
              index < 3 ? t[`onboardGoalDesc_${value}`] : "", ["pi-wallet", "pi-calendar", "pi-bullseye", ""][index], index === 3))}
          </div>}
          {step === 2 && <div className="onboard-options discovery-options">
            {discoveries.map((value, index) => option(value, discovery, setDiscovery, t[`onboardDiscovery_${value}`], "",
              ["pi-users", "pi-share-alt", "pi-search", "pi-code", "pi-ellipsis-h", ""][index], index === 5))}
          </div>}
        </div>
        {error && <p className="onboard-error" role="alert">{t.onboardError}</p>}
        <div className="onboard-actions">
          {step > 0 && <button type="button" className="onboard-back" disabled={busy} onClick={() => setStep(step - 1)}><i className="pi pi-arrow-left" /> {t.onboardBack}</button>}
          <button type="button" className="onboard-next" disabled={busy} onClick={() => step < 2 ? setStep(step + 1) : finish()}>
            {busy ? <i className="pi pi-spin pi-spinner" /> : null}{step === 2 ? t.onboardFinish : t.onboardNext}
            {!busy && <i className="pi pi-arrow-right" />}
          </button>
        </div>
      </section>
      <p className="onboard-privacy"><i className="pi pi-lock" aria-hidden="true" /> {t.onboardPrivacy}</p>
    </div>
  </main>;
}
