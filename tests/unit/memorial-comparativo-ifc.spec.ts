import { expect, test } from "@playwright/test";
import * as IFC from "web-ifc";
import { chaveCampo } from "@/features/bim/execucao";
import { medidasEstaca, type Elemento } from "@/features/bim/quantitativos";
import { tipicas } from "@/features/bim/tipicas";
import {
  cabecalhoUfca,
  servicosUfca,
  type MemorialPdf,
} from "@/features/bim/memorial-projetista";
import {
  compararMemorial,
  consolidarModelo,
} from "@/features/bim/memorial-comparativo";
import { csvComparativo } from "@/features/bim/exportar-comparativo";
import {
  aplicarRevisao,
  prepararParcelas,
  type CatalogoIfc,
  type FonteMemorial,
} from "@/features/bim/memorial-orcamento";
import type { VinculoIfc } from "@/features/bim/avanco-ifc";

const x = [15, 35, 52, 81, 102, 126, 307, 352, 394, 437];
const cab = [
  "Obra:",
  "Teste",
  "Local:",
  "Cidade",
  "MEMÓRIA DE CÁLCULO",
  "Bloco",
  "Ambiente",
  "ITEM",
  "FONTE",
  "CÓDIGO",
  "DISCRIMINAÇÃO DO SERVIÇO",
  "UN",
  "VALOR UNITÁRIO",
  "QUANT.",
  "VALOR TOTAL",
].map((t, k) => ({ t, x: x[k - 5] ?? 52 }));
const registro = (q: string, unidade = "M3") =>
  [
    "HEAD3",
    "HEAD3",
    "1.2.",
    "SINAPI",
    "901",
    "CONCRETAGEM",
    unidade,
    "10,00",
    q,
    "20,00",
  ].flatMap((t, i) =>
    i === 2
      ? [
          { t, x: x[i] },
          { t: "10", x: x[i] },
        ]
      : [{ t, x: x[i] }],
  );

test("reconhece quantidade brasileira e item quebrado, sem incluir subtotais do PDF", () => {
  expect(cabecalhoUfca(cab)).toEqual({ x, obra: "Teste" });
  expect(() => cabecalhoUfca(cab.slice(0, -1))).toThrow();
  const l = servicosUfca(
    [
      ...registro("1.234,50"),
      { t: "TOTAL", x: 15 },
      { t: "5", x: 394 },
      ...registro("100,00%", "%"),
      ...registro("1,21,3"),
    ],
    12,
    x,
  );
  expect(l.servicos).toHaveLength(2);
  expect(l.servicos[0]).toMatchObject({
    quantidade: 1234.5,
    item: "1.2.10",
    pagina: 12,
  });
  expect(l.servicos[1].quantidade).toBeNull();
  expect(l.falhas).toEqual([12]);
});
const data = "2026-12-01T12:00:00Z";
const volume = {
  conjunto: "Qto_FootingBaseQuantities",
  nome: "NetVolume",
  valor: 2.5,
  unidade: "m³",
};
const fonte: FonteMemorial = {
  obra: { nome: "Obra", id: "obra" },
  modelo: "teste.ifc",
  sha: "a".repeat(64),
  servico: chaveCampo(volume)!,
  recorte: "Filtro",
};
const servico = {
  item: "1.2.10",
  codigo: "901",
  descricao: "Concretagem",
  unidade: "M3",
  quantidade: 7,
  fonte: "SINAPI",
  pagina: 12,
};
const pdf: MemorialPdf = {
  arquivo: "teste.pdf",
  obra: "Obra",
  paginas: 12,
  servicos: [servico],
  falhas: [],
};
const linha = {
  ...servico,
  id: "a",
  quantidade: 8,
  preco: 120,
  composicao_id: "c",
  composicao_versao: data,
  atualizacaoComposicao: data,
  unidadeComposicao: "m³",
};
const cat: CatalogoIfc = {
  usuario: "teste",
  revisao: "1",
  lista: [],
  atual: { id: "orc", nome: "teste", versao: 1, atualizado_em: data },
  linhas: [
    linha,
    { ...linha, id: "b", item: "2.1", codigo: "901", quantidade: 3 },
  ],
};
function e(n: number): Elemento {
  return {
    exp: n,
    guid: String(n).padStart(22, "0"),
    colide: false,
    classe: "IfcFooting",
    nome: "Sapata " + n,
    tipo: "Sapata",
    origem: "Bloco",
    local: "Térreo",
    ambiente: n === 3 ? "Sala 2" : "Sala 1",
    campos: [volume, { ...volume, nome: "Width", valor: 1.1, unidade: "m" }],
    materiais: [],
    caixas: [],
    faces: 0,
  };
}
const pecas = [e(1), e(2), e(3)];
const base = prepararParcelas(pecas, fonte.servico, cat);
const ps = aplicarRevisao(base, cat, new Map());
const v = {
  obra_id: "obra",
  sha: fonte.sha,
  orcamento_id: "orc",
  versao: 1,
  guid: e(1).guid,
  servico: fonte.servico,
  decisao: "conferir",
  item_id: "a",
  composicao_id: "c",
  composicao_versao: data,
  unidade: "m3",
  quantidade: 2.5,
  tarefa_id: "t",
  status: "concluido",
  aprovacao: "aprovado",
  vigente: true,
  duplicado: false,
} as VinculoIfc;

test("compara as três origens na ordem do orçamento; agrupa por local e mostra cotas sem recalcular o volume", () => {
  const r = compararMemorial(fonte, cat, ps, pdf, "a");
  const [i, j] = r.itens;
  expect(r.comparados).toBe(1);
  expect(i).toMatchObject({
    orcado: 8,
    deltaOrcado: -0.5,
    deltaPdf: 0.5,
    deltaProjeto: -1,
    conta: { total: 7.5, equipe: 0 },
  });
  expect(i.conta?.locais.map((l) => l.subtotal)).toEqual([5, 2.5]);
  expect(i.conta?.locais[0].contas[0]).toMatchObject({
    origem: "Simulação",
    dimensoes: "Larg. 1,1 m",
    total: 5,
  });
  expect(i.conta?.aprovado).toBeUndefined();
  expect(j.conta).toBeUndefined();
  expect(j.deltaOrcado).toBeUndefined();
  expect(j.pdf).toBeUndefined();
});

test("não casa pelo código isolado, nem por itens repetidos, unidades diferentes ou escala percentual", () => {
  for (const servicos of [
    [servico, servico],
    [{ ...servico, unidade: "M2" }],
    [{ ...servico, codigo: "999" }],
    [{ ...servico, quantidade: null }],
  ]) {
    const r = compararMemorial(fonte, cat, [], { ...pdf, servicos });
    expect(r.comparados).toBe(0);
    expect(r.semPar).toHaveLength(servicos.length);
    expect(r.itens[0].alerta).toBeTruthy();
  }
  expect(
    compararMemorial(
      fonte,
      { ...cat, linhas: [linha, { ...linha, id: "z" }] },
      [],
      pdf,
    ).comparados,
  ).toBe(0);
  expect(
    compararMemorial(fonte, cat, [], {
      ...pdf,
      servicos: [{ ...servico, descricao: "Outro serviço" }],
    }).itens[0].alerta,
  ).toContain("Descrições");
});

test("a prévia preserva decisões de equipe, exclusões e rascunhos e não inclui GUID sem medida", () => {
  const revisao = aplicarRevisao(
    base,
    cat,
    new Map([
      [e(2).guid, "b"],
      [e(3).guid, null],
    ]),
    [v],
  );
  const [a, b] = compararMemorial(fonte, cat, revisao, pdf, "a").itens;
  expect(a.conta).toMatchObject({ total: 2.5, equipe: 2.5, aprovado: 2.5 });
  expect(b.conta?.locais[0].contas[0].origem).toBe("Rascunho");
  const incompletas = aplicarRevisao(
    prepararParcelas(
      [
        { ...e(4), campos: [] },
        { ...e(5), colide: true },
      ],
      fonte.servico,
      cat,
    ),
    cat,
    new Map(),
  );
  expect(
    compararMemorial(fonte, cat, incompletas, pdf, "a").itens[0].conta,
  ).toBeUndefined();
});

test("simular sem composição é possível apenas na mesma unidade; versão divergente segue bloqueada", () => {
  for (const [l, valor] of [
    [{ ...linha, composicao_id: null }, 7.5],
    [{ ...linha, composicao_id: null, unidade: "UN" }, undefined],
    [{ ...linha, composicao_versao: null }, undefined],
  ] as const) {
    expect(
      compararMemorial(fonte, { ...cat, linhas: [l] }, ps, pdf, "a").itens[0]
        .conta?.total,
    ).toBe(valor);
  }
});

test("modelo inteiro recalcula só vínculos desta revisão e não conta duas vezes a mesma peça por item", () => {
  const lote = consolidarModelo(fonte, cat, pecas, [
    v,
    { ...v, guid: e(2).guid, aprovacao: null },
    { ...v, sha: "outro" },
    { ...v, guid: e(4).guid },
  ]);
  expect(lote.semOrigem).toBe(1);
  expect(lote.parcelas).toHaveLength(2);
  expect(
    compararMemorial(fonte, cat, lote.parcelas).itens[0].conta,
  ).toMatchObject({ total: 5, aprovado: 2.5 });
  expect(
    compararMemorial(fonte, cat, [...lote.parcelas, lote.parcelas[0]]).itens[0]
      .conta?.total,
  ).toBe(2.5);
  const mudou = consolidarModelo(fonte, cat, pecas, [
    { ...v, composicao_versao: null },
  ]);
  expect(
    compararMemorial(fonte, cat, mudou.parcelas).itens[0].conta,
  ).toBeUndefined();
});

test("CSV detalha cada GUID sem multiplicar totais nem exportar preço sem permissão", () => {
  const r = compararMemorial(fonte, cat, ps, pdf, "a");
  const rel = {
    fonte,
    catalogo: cat,
    itens: r.itens,
    filtro: "=teste",
    pendencias: 0,
    excluidas: 0,
    financeiro: false,
  };
  const csv = csvComparativo(rel);
  expect(csv).not.toContain("Unitário orçado");
  expect(csv).toContain("'=teste");
  expect(csv).toContain(e(3).guid);
  expect(csv.match(/"7,5"/g)).toHaveLength(1);
  expect(csvComparativo({ ...rel, financeiro: true })).toContain('"900"');
});

test("estaca com extrusão circular única usa escala do arquivo, sem presumir comprimento de perfuração", () => {
  type L = ReturnType<Parameters<typeof medidasEstaca>[1]>;
  const partes: L[] = [
    { expressID: 0, type: 0, Representations: [{ value: 1 }] },
    {
      expressID: 1,
      type: 0,
      RepresentationIdentifier: { value: "Body" },
      Items: [{ value: 2 }],
    },
    {
      expressID: 2,
      type: IFC.IFCEXTRUDEDAREASOLID,
      Depth: { value: 515 },
      SweptArea: { value: 3 },
    },
    { expressID: 3, type: IFC.IFCCIRCLEPROFILEDEF, Radius: { value: 12.5 } },
  ];
  const ler = (id: number) => partes[id];
  const campos = medidasEstaca(0, ler, 0.01);
  expect(campos.map((c) => c.valor)).toEqual([5.15, 0.25]);
  expect(
    tipicas([{ ...e(1), classe: "IfcPile", campos }]).find((t) =>
      t.nome.includes("extrusão"),
    )?.servico,
  ).toBe(chaveCampo(campos[0]));
  expect(medidasEstaca(0, ler)).toEqual([]);
  partes[1].Items!.push({ value: 2 });
  expect(medidasEstaca(0, ler, 0.01)).toEqual([]);
});
