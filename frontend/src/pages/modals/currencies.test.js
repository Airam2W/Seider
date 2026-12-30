import { describe, expect, it } from "vitest";
import { currencyCodes, supportedCurrencies } from "./currencies";

// Las monedas del selector deben ser únicas y usables por Intl.
describe("Monedas disponibles", () => {
  it("incluye las monedas principales y no repite códigos", () => {
    expect(currencyCodes).toEqual(expect.arrayContaining(["USD", "MXN", "JPY", "KRW"]));
    expect(new Set(currencyCodes).size).toBe(currencyCodes.length);
    expect(supportedCurrencies.every(({ code }) => /^[A-Z]{3}$/.test(code))).toBe(true);
    for (const code of currencyCodes) {
      expect(() => new Intl.NumberFormat("es", { style: "currency", currency: code })).not.toThrow();
    }
  });
});
