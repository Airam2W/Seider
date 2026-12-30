import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import Home from "./Home";
import { ThemeProvider } from "../components/Theme";
import en from "../locales/en.json";
import es from "../locales/es.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";

vi.mock("../components/Notifications", () => ({ useNotifications: () => () => {} }));

afterEach(() => { cleanup(); localStorage.clear(); });

// La presentación debe conservar las secciones principales en los cuatro idiomas.
describe("Presentación de Home", () => {
  it.each([["en", en], ["es", es], ["ja", ja], ["ko", ko]])(
    "muestra el contenido localizado en %s", (language, copy) => {
      localStorage.setItem("seider.language", language);
      render(<ThemeProvider><Home /></ThemeProvider>);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(copy.title);
      expect(screen.getByRole("heading", { name: copy.homeToolsTitle })).toBeTruthy();
      expect(screen.getByRole("heading", { name: copy.homeStartTitle })).toBeTruthy();
      for (const key of ["spending", "compare", "search", "future"]) {
        expect(screen.getByRole("heading", { name: copy[`homeTool_${key}`] })).toBeTruthy();
        expect(copy[`homeTool_${key}Text`]).toBeTruthy();
      }
    },
  );
});
