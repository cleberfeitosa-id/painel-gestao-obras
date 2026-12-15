import { test, expect } from "@playwright/test";
import {
  esquemaAjuste,
  esquemaPar,
  listarPares,
  nomeCompatibilizacao,
} from "@/features/bim/compatibilizacao";

const par = { base: "a".repeat(64), movel: "b".repeat(64) };
const modelos = [par.base, par.movel].map((hash, i) => ({
  nome: i + ".ifc",
  hash,
  tamanho: 100,
}));
const arquivo = { name: nomeCompatibilizacao(par) };

test("compatibilização preserva a ordem e exige as duas versões da obra", () => {
  expect(listarPares([arquivo, { name: "outra.0" }], modelos)).toEqual([par]);
  expect(listarPares([arquivo], modelos.slice(1))).toEqual([]);
  expect(
    listarPares(
      [arquivo],
      [modelos[0], { ...modelos[1], hash: "c".repeat(64) }],
    ),
  ).toEqual([]);
  expect(nomeCompatibilizacao({ base: par.movel, movel: par.base })).not.toBe(
    arquivo.name,
  );
});
test("recusa referências inválidas e ajustes incompletos ou não finitos", () => {
  expect(esquemaPar.safeParse({ ...par, base: "../x" }).success).toBe(false);
  expect(esquemaPar.safeParse({ ...par, base: par.movel }).success).toBe(false);
  const ajuste = { x: 18.5, y: 68.1, z: 0, giro: 0, corte: 1.5 };
  expect(esquemaAjuste.parse(JSON.parse(JSON.stringify(ajuste)))).toEqual(
    ajuste,
  );
  for (const x of [Infinity, NaN, undefined, "0", null])
    expect(esquemaAjuste.safeParse({ ...ajuste, x }).success).toBe(false);
});
