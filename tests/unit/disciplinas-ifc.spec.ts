import { test, expect } from "@playwright/test";
import {
  agruparPorBase,
  posicaoDisciplina,
  corDisciplina,
} from "@/features/bim/disciplinas";

const ajustes = [0, 1, 2, 3].map((i) => ({
  x: i,
  y: 2 * i,
  z: i,
  giro: 10 * i,
  corte: 1.5,
}));
const visiveis = [true, false, true, true];
test("reabre as disciplinas por base sem inverter nem repetir pares", () => {
  expect(
    agruparPorBase([
      { base: "a", movel: "b" },
      { base: "a", movel: "c" },
      { base: "b", movel: "a" },
      { base: "a", movel: "b" },
    ]),
  ).toEqual([
    { base: "a", moveis: ["b", "c"] },
    { base: "b", moveis: ["a"] },
  ]);
});
test("mantém a base fixa e os ajustes independentes ao ocultar disciplinas", () => {
  const camadas = ajustes.map((_, i) =>
    posicaoDisciplina(i, 2, ajustes, visiveis, null),
  );
  expect(camadas.map((c) => c.visivel)).toEqual(visiveis);
  expect(camadas.map((c) => c.ajuste)).toEqual([null, ...ajustes.slice(1)]);
  expect(new Set(ajustes.map((_, i) => corDisciplina(i))).size).toBe(4);
});
test("isola apenas o modelo de cada etapa e aplica a prévia à disciplina ativa", () => {
  const previa = { ...ajustes[2], x: 33 };
  const etapa = (n: number) =>
    ajustes.map((_, i) =>
      posicaoDisciplina(
        i,
        2,
        ajustes,
        visiveis,
        n,
        n === 4 ? previa : undefined,
      ),
    );
  expect(etapa(1).map((c) => c.visivel)).toEqual([true, false, false, false]);
  expect(etapa(2).map((c) => c.visivel)).toEqual([false, false, true, false]);
  expect(etapa(3)[2].ajuste).toBeNull();
  expect(etapa(4).map((c) => c.visivel)).toEqual([true, false, true, false]);
  expect(etapa(4)[2].ajuste).toEqual(previa);
  expect(etapa(4)[3].ajuste).toEqual(ajustes[3]);
  expect(ajustes[2].x).toBe(2);
});
