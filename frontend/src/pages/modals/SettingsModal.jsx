import TimelineDialog from "./TimelineDialog";
import { supportedCurrencies } from "./currencies";

const languageNames = {
  en: "English",
  es: "Español",
  ja: "日本語",
  ko: "한국어",
};

function SettingsModal({
  open,
  onClose,
  user,
  t,
  language,
  currency,
  onLanguageChange,
  onCurrencyChange,
  onSubmit,
}) {
  return (
    <TimelineDialog
      open={open}
      onClose={onClose}
      labelledBy="settings-modal-title"
      closeLabel={t.dismiss}
    >
      <span className="timeline-eyebrow">SEIDER</span>
      <h2 id="settings-modal-title">{t.settingsTitle}</h2>
      <p className="dialog-description">{t.settingsIntro}</p>
      <form className="preferences-form" onSubmit={onSubmit}>
        <fieldset>
          <legend>{t.accountSection}</legend>
          <label>
            {t.profileName}
            <input value={user.name || ""} readOnly />
          </label>
          <label>
            {t.profileEmail}
            <input value={user.email || ""} readOnly />
          </label>
        </fieldset>
        <label>
          {t.language}
          <select value={language} onChange={(event) => onLanguageChange(event.target.value)}>
            {Object.entries(languageNames).map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          {t.baseCurrency}
          <select value={currency} onChange={(event) => onCurrencyChange(event.target.value)}>
            {supportedCurrencies.map(({ code, flag }) => (
              <option key={code} value={code}>{flag}  {code}</option>
            ))}
          </select>
        </label>
        <button className="timeline-primary-button" type="submit">
          {t.saveSettings}
        </button>
      </form>
    </TimelineDialog>
  );
}

export default SettingsModal;
