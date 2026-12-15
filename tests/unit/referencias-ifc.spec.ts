import { expect, test } from "@playwright/test";
import { calcularReferencias } from "@/features/bim/referencias-ifc";
const anterior = { x: 90, y: 70, z: 2, giro: 40, corte: 1.5 };
const p = (x: number, y: number, z = 0) => ({ x, y, z });
test("em planta recupera o deslocamento do HUV sem acumular o ajuste anterior", () => {
  const r = calcularReferencias(
    [p(18.5, 68.1), p(28.5, 68.1), p(0, 0), p(10, 0)],
    anterior,
    true,
  )!;
  expect(r.ajuste).toEqual({ x: 18.5, y: 68.1, z: 2, giro: 0, corte: 1.5 });
  expect(r.erro).toBeCloseTo(0);
});
test("gira em torno da origem e ancora a altura pelo primeiro ponto 3D", () => {
  const r = calcularReferencias(
    [p(5, 8, 6), p(5, 18, 8), p(2, 3, 1), p(12, 3, 3)],
    anterior,
    false,
  )!;
  expect(r.ajuste.giro).toBeCloseTo(90);
  expect(r.ajuste.x).toBeCloseTo(8);
  expect(r.ajuste.y).toBeCloseTo(6);
  expect(r.ajuste.z).toBe(5);
  expect(r.erro).toBeCloseTo(0);
});
test("preserva escala e mede o desvio do segundo par", () => {
  const r = calcularReferencias(
    [p(1, 2), p(11, 2, 4), p(1, 2), p(8, 2)],
    anterior,
    false,
  )!;
  expect(r.erro).toBeCloseTo(5);
  expect(r.ajuste.x).toBe(0);
});
test("recusa pontos ausentes, invalidos ou sobrepostos na horizontal", () => {
  const a = p(0, 0),
    b = p(1, 1);
  for (const ps of [
    [a, b],
    [a, a, a, b],
    [a, b, b, p(1, 1, 4)],
    [a, b, a, p(NaN, 0)],
  ])
    expect(calcularReferencias(ps, anterior, true)).toBeNull();
});
