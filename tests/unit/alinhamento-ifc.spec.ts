import { test, expect } from "@playwright/test";
import { alinharDoisPontos, transformar } from "@/features/bim/alinhamento";

const inicio = { pdf: { x: 10, y: 20 }, ifc: { x: 500000, y: 9000000, z: 3 } };
const fim = { pdf: { x: 110, y: 20 }, ifc: { x: 500000, y: 9000002, z: 3 } };

test("PDF em pt para metros com giro, escala e cota do pavimento", () => {
  const { pdfParaIfc, ifcParaPdf } = alinharDoisPontos(inicio, fim);
  expect(transformar(pdfParaIfc, { x: 10, y: 70, z: 0 })).toEqual({
    x: 499999,
    y: 9000000,
    z: 3,
  });
  for (const p of [inicio.pdf, fim.pdf, { x: 3.14159, y: -0.125 }]) {
    const volta = transformar(
      ifcParaPdf,
      transformar(pdfParaIfc, { ...p, z: 0 }),
    );
    expect(Math.hypot(volta.x - p.x, volta.y - p.y, volta.z)).toBeLessThan(
      1e-6,
    );
  }
});
test("recusa pontos coincidentes, nao finitos ou em pavimentos distintos", () => {
  for (const ponto of [
    { ...fim, pdf: inicio.pdf },
    { ...fim, ifc: inicio.ifc },
    { ...fim, ifc: { ...fim.ifc, z: 4 } },
    { ...fim, pdf: { x: Infinity, y: 2 } },
  ])
    expect(() => alinharDoisPontos(inicio, ponto)).toThrow();
});
