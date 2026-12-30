import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider, ThemeToggle } from "./Theme";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

// La preferencia visual debe conservarse al volver a montar la aplicación.
describe("Tema", () => {
  it("persiste el cambio entre claro y oscuro", () => {
    localStorage.setItem("seider.darkMode", "false");
    const props = { themeLight: "Light", themeDark: "Dark" };
    const view = render(<ThemeProvider><ThemeToggle t={props} /></ThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("seider.darkMode")).toBe("true");
    view.unmount();
    render(<ThemeProvider><ThemeToggle t={props} /></ThemeProvider>);
    expect(screen.getByRole("button", { name: "Light" })).toBeTruthy();
  });
});
