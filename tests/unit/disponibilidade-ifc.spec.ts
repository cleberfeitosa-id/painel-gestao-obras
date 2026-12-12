import { test, expect } from "@playwright/test";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
test("controle IFC por ambiente e obra", () => {
  expect(visualizadorAtivo("abc", "true", "")).toBe(true);
  expect(visualizadorAtivo("abc", "false", "abc")).toBe(false);
  expect(visualizadorAtivo("abc", "true", " def , ABC ")).toBe(true);
  expect(visualizadorAtivo("abc", "true", "def,ab")).toBe(false);
  expect(visualizadorAtivo("abc", "invalido", "")).toBe(false);
});
