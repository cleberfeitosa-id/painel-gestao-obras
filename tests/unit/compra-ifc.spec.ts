import { test, expect } from "@playwright/test";
import { cabecalhoNfe, produtoNfe } from "@/components/compras/integracao-ifc";

const nota = {
  hash: "a".repeat(64),
  chave: "23261200000000000000550010000000421111111111",
  cnpj: "00000000000000",
  numeroNota: "42",
  serie: "1",
  fornecedor: "Demonstração",
  data: "2026-12-17",
  alertas: [],
};
const produto = {
  n: 1,
  quantidade: 1,
  unitario: 15.5,
  total: 15.5,
  codigo: "FORN-01",
  descricao: "Lâmpada",
  unidade: "UN",
  ncm: "85395200",
  cfop: "5102",
  ajuste: false,
  bloqueio: "",
};

test("NF-e confere emitente, número, série e data com a referência escolhida", () => {
  expect(
    cabecalhoNfe.parse({ ...nota, produtos: [produto], xml: "bruto" }),
  ).toEqual(nota);
  for (const alteracao of [
    { serie: "2" },
    { numeroNota: "43" },
    { cnpj: "11111111111111" },
    { data: "2026-02-30" },
    { hash: "incompleto" },
    { alertas: ["Protocolo pendente"] },
  ]) {
    expect(cabecalhoNfe.safeParse({ ...nota, ...alteracao }).success).toBe(
      false,
    );
  }
});
test("NF-e persiste apenas os dados da linha e recusa ajustes ou perda de precisão", () => {
  expect(produtoNfe.parse({ ...produto, xml: "bruto", outras: [] })).toEqual(
    produto,
  );
  for (const alteracao of [
    { n: 0 },
    { n: 991 },
    { quantidade: 0 },
    { quantidade: 1.00001 },
    { unitario: -1 },
    { unitario: 1.00001 },
    { codigo: " " },
    { ajuste: true },
    { bloqueio: "Divergência" },
  ]) {
    expect(produtoNfe.safeParse({ ...produto, ...alteracao }).success).toBe(
      false,
    );
  }
});
