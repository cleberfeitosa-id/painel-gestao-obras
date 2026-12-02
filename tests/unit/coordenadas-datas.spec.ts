import { expect, test } from "@playwright/test";
import { medirArea, medirPerimetro } from "../../src/lib/pdf/coordenadas";
import { dataValida, formatarData } from "../../src/lib/datas";

test.describe("coordenadas de desenho", () => {
  test("calcula área poligonal com a escala aplicada duas vezes", () => {
    const quadrado = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
    ];
    expect(medirArea(quadrado, { unidadesPorPonto: 0.5, unidade: "m" })).toBe(4);
    expect(medirPerimetro(quadrado, { unidadesPorPonto: 0.5, unidade: "m" })).toBe(8);
  });

  test("retorna zero para geometria insuficiente", () => {
    expect(medirArea([{ x: 0, y: 0 }, { x: 2, y: 2 }], {
      unidadesPorPonto: 1,
      unidade: "pt",
    })).toBe(0);
  });
});

test.describe("datas e fuso de negocio", () => {
  test("rejeita datas impossíveis sem normalizá-las para outro dia", () => {
    expect(dataValida("2025-02-29")).toBe(false);
    expect(dataValida("2024-02-29")).toBe(true);
    expect(formatarData("2024-02-29")).toBe("29/02/2024");
  });
});
