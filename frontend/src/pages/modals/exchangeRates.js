function normalizeRates(baseCode, value) {
  if (!value || typeof value.rates !== "object" || !value.rates) return null;
  const lastUpdateUnix = Number(
    value.time_last_update_unix || value.lastUpdateUnix || value.fetchedAt || 0,
  );
  return {
    baseCode,
    rates: value.rates,
    lastUpdateUnix,
    nextUpdateUnix: Number(value.time_next_update_unix || value.nextUpdateUnix || 0),
    lastUpdateUtc:
      value.time_last_update_utc ||
      value.lastUpdateUtc ||
      (lastUpdateUnix ? new Date(lastUpdateUnix * 1000).toUTCString() : ""),
  };
}

export function readExchangeCache(baseCode) {
  try {
    const saved = localStorage.getItem(`seider.exchange.${baseCode}`);
    if (saved) return normalizeRates(baseCode, JSON.parse(saved));
    if (baseCode === "USD") {
      const legacy = localStorage.getItem("exchangeRates");
      if (legacy) return normalizeRates("USD", { rates: JSON.parse(legacy) });
    }
  } catch {
    // Discard invalid local data and request a fresh response.
  }
  return null;
}

export function writeExchangeCache(response) {
  const rates = normalizeRates(response.base_code, response);
  if (rates) {
    localStorage.setItem(
      `seider.exchange.${rates.baseCode}`,
      JSON.stringify(response),
    );
  }
  return rates;
}

export function isExchangeCacheFresh(rates) {
  if (!rates) return false;
  const refreshAt = rates.nextUpdateUnix || rates.lastUpdateUnix + 24 * 60 * 60;
  return refreshAt > Date.now() / 1000;
}
