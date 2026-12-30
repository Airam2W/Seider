import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import FutureInsights from "./FutureInsights";
import en from "../../locales/en.json";

const request = vi.hoisted(() => vi.fn());
vi.mock("../../api", () => ({ apiRequest: request }));
vi.mock("../modals/TimelineDialog", () => ({ default: ({ children }) => <div>{children}</div> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

// Al abrir la herramienta, la primera consulta debe ser para mañana.
describe("FutureInsights", () => {
  it("solicita Tomorrow por defecto", async () => {
    request.mockResolvedValue({ ok: true, json: async () => ({ entries: [], historyCount: 0 }) });
    render(<FutureInsights t={en.timeline} language="en" currency="USD" amountsVisible onClose={() => {}} />);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(JSON.parse(request.mock.calls[0][1].body).horizon).toBe("tomorrow");
    expect(screen.getByRole("combobox").value).toBe("tomorrow");
  });
});
