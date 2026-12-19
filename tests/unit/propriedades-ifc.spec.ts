import { test, expect } from "@playwright/test";
import type { Campo, Elemento } from "@/features/bim/quantitativos";
import {
  atende,
  listarPropriedades,
  opcoesPropriedade,
  chavePropriedade,
} from "@/features/bim/propriedades-ifc";
const item = (...campos: Campo[]) => ({ campos }) as Elemento;
const campo = {
  nome: "Potência",
  conjunto: "Pset_Luminaria",
  unidade: "W",
  numerica: true,
};
const zero = {
  nome: campo.nome,
  conjunto: campo.conjunto,
  unidade: "W",
  valor: 0,
};
const a = { ...zero, valor: 25 };
const texto = { nome: "Circuito", conjunto: "Dados", valor: "2" };
test("descobre somente propriedades úteis e conta peças, não ocorrências, mesmo com referência comum", () => {
  const els = [item(a, a, texto), item(a, texto), item(texto)];
  const op = listarPropriedades(els);
  expect(op).toHaveLength(1);
  expect(op[0]).toMatchObject({ campo, n: 2 });
  expect(opcoesPropriedade(els, campo).map((o) => [o.id, o.n])).toEqual([
    ["25", 2],
    ["null", 1],
  ]);
  expect(listarPropriedades(els.slice(0, 2))).toEqual([]);
});
test("não mistura unidade, texto, origem ou campo vazio com zero", () => {
  const els = [
    item(zero),
    item({ ...zero, valor: "0" }),
    item({ ...zero, conjunto: "Tipo" }),
    item({ ...zero, unidade: "kW" }),
    item({ ...texto, valor: "  " }),
    item(),
  ];
  expect(
    new Set(listarPropriedades(els).map((x) => chavePropriedade(x.campo))).size,
  ).toBe(4);
  expect(els.filter((e) => atende(e, [{ ...campo, valor: 0 }]))).toEqual([
    els[0],
  ]);
  expect(els.filter((e) => atende(e, [{ ...campo, valor: null }]))).toEqual(
    els.slice(1),
  );
});
test("cruza dois campos com valor exato, inclusive após serialização da consulta", () => {
  const campos = [
    { ...campo, valor: 25 },
    { ...texto, unidade: "", numerica: false },
  ];
  const f = JSON.parse(JSON.stringify(campos));
  const els = [
    item(zero, a, texto),
    item(a),
    item(texto),
    item(a, { ...texto, valor: "22" }),
  ];
  expect(els.filter((e) => atende(e, f))).toEqual([els[0]]);
  expect(opcoesPropriedade(els, campo).map((o) => [o.id, o.n])).toEqual([
    ["0", 1],
    ["25", 3],
    ["null", 1],
  ]);
  expect(els.filter((e) => atende(e, []))).toEqual(els);
});
