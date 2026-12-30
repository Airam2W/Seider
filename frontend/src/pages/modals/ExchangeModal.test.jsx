import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ExchangeModal from "./ExchangeModal";

const notify = vi.hoisted(() => vi.fn());
vi.mock("../../components/Notifications", () => ({ useNotifications: () => notify }));
vi.mock("./TimelineDialog", () => ({ default: ({ children }) => <div>{children}</div> }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url) => ({
    ok: true,
    json: async () => ({ result: "success", base_code: url.split("/").pop(),
      rates: { USD: 1, MXN: 20 }, time_next_update_unix: 9999999999 })
  })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// La calculadora recuerda su selección sin cambiar la preferencia del perfil.
describe("ExchangeModal", () => {
  it("conserva el intercambio de la calculadora por separado", async () => {
    localStorage.setItem("seider.currency", "USD");
    const t = { fromCurrency: "From", toCurrency: "To", swapCurrencies: "Swap" };
    render(<ExchangeModal open language="en" preferredCurrency="USD" t={t} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "MXN" } });
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    await waitFor(() => expect(localStorage.getItem("seider.exchange.from")).toBe("MXN"));
    expect(localStorage.getItem("seider.exchange.to")).toBe("USD");
    expect(localStorage.getItem("seider.currency")).toBe("USD");
  });
});
