import { test, expect } from "@playwright/test";
import type { Elemento } from "@/features/bim/quantitativos";
import {
  buscarResumo,
  elementosLinha,
  exportarResumo,
  linhasResumo,
  ordenarResumo,
  totaisResumo,
  type FonteTabela,
} from "@/features/bim/resumo-tabela";
import { tubos, csvTubos } from "@/features/bim/tubos-dn";
import { csvPecas } from "@/features/bim/escopo-trabalho";
const peca = (
  exp: number,
  nivel: string,
  dn: number,
  metros?: number,
): Elemento => ({
  exp,
  id: exp,
  guid: `ID${exp}`,
  nome: `Tubo ${exp}`,
  nivel,
  local: nivel,
  classe: "IfcPipeSegment",
  materiais: ["PVC", "Revestimento"],
  tipo: "Tubo soldável",
  campos: [
    { conjunto: "Dados", nome: "DN", valor: dn },
    ...(metros == null
      ? []
      : [
          {
            conjunto: "Quantidades",
            nome: "Comprimento",
            unidade: "m",
            valor: metros,
          },
        ]),
  ],
  faces: 0,
  caixas: [],
  colide: false,
});
const pecas = [
  peca(1, "Térreo", 25, 0.125),
  peca(2, "2º", 25, 4.25),
  peca(3, "Térreo", 250),
];
const fonte: FonteTabela = {
  pecas,
  servico: 'campo:["Quantidades","Comprimento","m"]',
  regra: "Comprimento (m)",
};
test("uma parcela por elemento, mesmo com camadas; distingue zero, parcial e sem medida", () => {
  for (const por of ["tipo", "pavimento", "peca"] as const) {
    const l = linhasResumo(fonte, por);
    expect(totaisResumo(l)).toMatchObject({
      valor: 4.375,
      medidos: 2,
      quantidade: 3,
    });
    expect(
      l
        .flatMap(elementosLinha)
        .map((x) => x.exp)
        .sort(),
    ).toEqual([1, 2, 3]);
  }

  expect(
    linhasResumo(buscarResumo(fonte, "terreo"), "pavimento")[0],
  ).toMatchObject({
    medidos: 1,
    quantidade: 2,
    valor: 0.125,
  });
  const faltou = linhasResumo({ ...fonte, pecas: [pecas[2]] }, "tipo");
  expect(totaisResumo(faltou).valor).toBeUndefined();
  expect(exportarResumo(fonte, "tipo", faltou, "x")).toMatch(/;$/);
  expect(
    totaisResumo(
      linhasResumo({ ...fonte, pecas: [peca(6, "Térreo", 25, 0)] }, "peca"),
    ).valor,
  ).toBe(0);
  expect(linhasResumo({ ...fonte, pecas: [] }, "pavimento")).toHaveLength(0);
});
test("ordenar e buscar não muda as peças; CSV individual conserva o contrato e o agregado não executa fórmulas", () => {
  const lista = linhasResumo(fonte, "peca");
  const ordem = ordenarResumo(lista, "valor", true);
  expect(ordem.map((x) => x.valor)).toEqual([4.25, 0.125, undefined]);
  expect(lista[0].valor).toBe(0.125);
  const filtrada = ordenarResumo(
    linhasResumo(buscarResumo(fonte, "dn25 soldavel"), "peca"),
    "valor",
    true,
  );
  expect(filtrada.length).toBe(2);
  expect(exportarResumo(fonte, "peca", filtrada, "x")).toBe(
    csvPecas([pecas[1], pecas[0]], fonte.servico, fonte.regra, "x"),
  );
  const f = { ...fonte, pecas: [{ ...pecas[0], tipo: ' =1;"x"' }] };
  expect(exportarResumo(f, "tipo", linhasResumo(f, "tipo"), "x")).toContain(
    `"' =1;""x"""`,
  );
});
test("a lista de materiais usa o mesmo agrupamento e precisão do CSV nos três modos", () => {
  const f = { tubos: tubos(pecas) };
  for (const k of ["total", "pavimento", "trecho"] as const) {
    const todas = linhasResumo(f, k);
    expect(exportarResumo(f, k, todas, "r")).toBe(csvTubos(f.tubos, k, "r"));
    const filtradas = linhasResumo(buscarResumo(f, "DN 25"), k);
    expect(totaisResumo(filtradas)).toMatchObject({
      quantidade: 2,
      medidos: 2,
      valor: 4.375,
    });
    expect(exportarResumo(f, k, filtradas, "r")).toBe(
      csvTubos(f.tubos.slice(0, 2), k, "r"),
    );
  }
});

test("mudar agrupamento não inclui DN 250 na pesquisa por DN 25 do térreo", () => {
  for (const k of ["tipo", "pavimento", "peca"] as const) {
    const filtro = buscarResumo(fonte, "DN 25 terreo");
    const l = linhasResumo(filtro, k);
    expect(totaisResumo(l)).toMatchObject({
      quantidade: 1,
      medidos: 1,
      valor: 0.125,
    });
  }
});
