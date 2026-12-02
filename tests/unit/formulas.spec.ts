import { expect, test } from "@playwright/test";
import { avaliarFormula } from "../../src/lib/orcamento/formulas";

test.describe("avaliarFormula", () => {
  test("respeita precedencia e parenteses", () => {
    expect(avaliarFormula("[quantidade] * ([unitario] + 2)", {
      quantidade: 3,
      unitario: 4,
    })).toBe(18);
  });

  test("aceita espacos em branco ao final da formula", () => {
    expect(avaliarFormula("[quantidade] * 2   ", { quantidade: 3 })).toBe(6);
  });

  test("rejeita divisao por zero", () => {
    expect(() => avaliarFormula("10 / 0", {})).toThrow("Divisao por zero.");
  });
});
