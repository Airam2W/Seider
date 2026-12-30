import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import LanguagePicker from "./LanguagePicker";

afterEach(cleanup);

// El selector debe ofrecer los cuatro idiomas y comunicar la elección al padre.
describe("LanguagePicker", () => {
  it("selecciona un idioma y cierra el menú", () => {
    const change = vi.fn();
    render(<LanguagePicker value="en" label="Language" onChange={change} />);
    fireEvent.click(screen.getByRole("button", { name: /Language: English/ }));
    // jsdom no representa la capa superior de los popovers del navegador.
    expect(screen.getAllByRole("option", { hidden: true })).toHaveLength(4);
    fireEvent.click(screen.getByText("Español"));
    expect(change).toHaveBeenCalledWith("es");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("permite cerrar el menú con Escape", () => {
    render(<LanguagePicker value="ja" label="Language" onChange={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Language: 日本語/ }));
    fireEvent.keyDown(screen.getByRole("listbox", { hidden: true }), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
