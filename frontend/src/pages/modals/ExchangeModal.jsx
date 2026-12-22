import { useEffect, useState } from "react";
import TimelineDialog from "./TimelineDialog";
import { supportedCurrencies } from "./currencies";
import { isExchangeCacheFresh, readExchangeCache, writeExchangeCache } from "./exchangeRates";
import "./modals.css";

function ExchangeModal({
  open,
  onClose,
  language,
  preferredCurrency,
  onPreferredCurrencyChange,
  t,
}) {
  const [amount, setAmount] = useState("1");
  const [fromCurrency, setFromCurrency] = useState(preferredCurrency);
  const [toCurrency, setToCurrency] = useState(
    preferredCurrency === "USD" ? "CAD" : "USD",
  );
  const [rateData, setRateData] = useState(() => readExchangeCache(preferredCurrency));
  const [errorCurrency, setErrorCurrency] = useState("");
  const [offlineCurrency, setOfflineCurrency] = useState("");
  const currentRates = rateData?.baseCode === fromCurrency ? rateData.rates : null;

  useEffect(() => {
    if (!open) return;
    const cachedRates = readExchangeCache(fromCurrency);
    if (isExchangeCacheFresh(cachedRates)) return;

    let active = true;
    fetch(`https://open.er-api.com/v6/latest/${fromCurrency}`)
      .then((response) => {
        if (!response.ok) throw new Error("Exchange rates are unavailable.");
        return response.json();
      })
      .then((response) => {
        if (response.result !== "success" || !response.rates) {
          throw new Error("Exchange rates are unavailable.");
        }
        if (!active) return;
        const freshRates = writeExchangeCache(response);
        setRateData(freshRates);
        setErrorCurrency("");
        setOfflineCurrency("");
      })
      .catch(() => {
        if (!active) return;
        if (cachedRates) setOfflineCurrency(fromCurrency);
        else setErrorCurrency(fromCurrency);
      });

    return () => {
      active = false;
    };
  }, [open, fromCurrency]);

  const changeFromCurrency = (nextCurrency) => {
    setFromCurrency(nextCurrency);
    onPreferredCurrencyChange(nextCurrency);
    setRateData(readExchangeCache(nextCurrency));
    setErrorCurrency("");
    setOfflineCurrency("");
    setToCurrency((current) => current === nextCurrency ? fromCurrency : current);
  };

  const swapCurrencies = () => {
    const previousFrom = fromCurrency;
    changeFromCurrency(toCurrency);
    setToCurrency(previousFrom);
  };

  const parsedAmount = Number(amount);
  const exchangeRate = currentRates?.[toCurrency];
  const convertedAmount = Number.isFinite(parsedAmount) && exchangeRate
    ? parsedAmount * exchangeRate
    : null;
  const formattedResult = convertedAmount === null
    ? ""
    : new Intl.NumberFormat(language, {
        style: "currency",
        currency: toCurrency,
        maximumFractionDigits: 2,
      }).format(convertedAmount);
  const lastUpdated = rateData?.lastUpdateUnix
    ? new Intl.DateTimeFormat(language, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(new Date(rateData.lastUpdateUnix * 1000))
    : "";
  return (
    <TimelineDialog
      open={open}
      onClose={onClose}
      labelledBy="exchange-modal-title"
      closeLabel={t.dismiss}
      className="exchange-dialog"
    >
      <div className="exchange-modal-content">
        <span className="timeline-eyebrow">SEIDER</span>
        <h2 id="exchange-modal-title">{t.exchangeTitle}</h2>
        <p className="dialog-description">{t.exchangeIntro}</p>

        <label className="exchange-amount-field">
          <span>{t.amountToConvert}</span>
          <input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-label={t.amountToConvert}
          />
        </label>

        <div className="exchange-currency-row">
          <CurrencyPicker
            label={t.fromCurrency}
            value={fromCurrency}
            language={language}
            onChange={changeFromCurrency}
          />
          <button
            className="exchange-swap"
            type="button"
            onClick={swapCurrencies}
            aria-label={t.swapCurrencies}
            title={t.swapCurrencies}
          >
            <i className="pi pi-arrow-right-arrow-left" aria-hidden="true" />
          </button>
          <CurrencyPicker
            label={t.toCurrency}
            value={toCurrency}
            language={language}
            onChange={setToCurrency}
          />
        </div>

        <div className="exchange-result" aria-live="polite">
          {currentRates && convertedAmount !== null ? (
            <>
              <span>{amount} {fromCurrency} {t.convertedAmount}</span>
              <strong>{formattedResult}</strong>
              <small>
                1 {fromCurrency} = {Number(exchangeRate).toLocaleString(language, { maximumFractionDigits: 6 })} {toCurrency}
              </small>
            </>
          ) : errorCurrency === fromCurrency ? (
            <span className="exchange-error"><i className="pi pi-exclamation-circle" aria-hidden="true"/> {t.exchangeError}</span>
          ) : (
            <span className="exchange-loading" role="status"><i className="pi pi-spin pi-spinner" aria-hidden="true"/> {t.exchangeLoading}</span>
          )}
          {offlineCurrency === fromCurrency && currentRates && (
            <small className="exchange-offline-note">{t.exchangeOffline}</small>
          )}
        </div>

        <aside className="exchange-source-card" aria-label={t.exchangeProviderNotice}>
          <div className="exchange-source-heading">
            <i className="pi pi-info-circle" aria-hidden="true" />
            <strong>{t.exchangeProviderNotice}</strong>
          </div>
          <p>
            <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">
              Rates By Exchange Rate API <i className="pi pi-external-link" aria-hidden="true" />
            </a>
            <span className="exchange-source-separator"> · </span>
            <a href="https://www.exchangerate-api.com/docs/free" target="_blank" rel="noreferrer">
              {t.exchangeDocumentation}
            </a>
          </p>
          <small>
            {t.exchangeDailyUpdate}
            {lastUpdated && <> · {t.exchangeLastUpdated}: {lastUpdated} UTC</>}
            <br />{t.exchangeDisclaimer}
          </small>
        </aside>
      </div>
    </TimelineDialog>
  );
}

function CurrencyPicker({ label, value, language, onChange }) {
  return (
    <label className="exchange-currency-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {supportedCurrencies.map(({ code, flag }) => (
          <option key={code} value={code}>
            {flag}  {code} · {new Intl.DisplayNames([language], { type: "currency" }).of(code)}
          </option>
        ))}
      </select>
    </label>
  );
}

export default ExchangeModal;
