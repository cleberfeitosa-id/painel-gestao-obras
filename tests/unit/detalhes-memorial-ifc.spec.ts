import { expect, test } from "@playwright/test";
import { colunasMemorial } from "@/features/bim/colunas-memorial";
import {
  compararDetalhes,
  indiceMemorial,
  medirDetalhe,
} from "@/features/bim/evidencias-memorial";
import { inventarioMemorial } from "@/features/bim/inventario-memorial";
import {
  servicosUfca,
  type DetalhePdf,
  type ServicoPdf,
  type Continuacao,
} from "@/features/bim/memorial-projetista";
import type { Elemento } from "@/features/bim/quantitativos";
import { chaveCampo } from "@/features/bim/execucao";

const linha = { id: "i" };
function detalhe(texto: string, resultado: number): DetalhePdf {
  return {
    tipo: "parcela",
    local: "Bloco O",
    pagina: 7,
    secao: "Térreo · Quantidade",
    texto,
    resultado,
    fatores: [String(resultado)],
  };
}
const pdf: ServicoPdf = {
  item: "1.2",
  codigo: "991",
  fonte: "SINAPI",
  pagina: 7,
  descricao: "Tomada baixa de embutir (1 módulo), 2P+T 10 A, incluir placa",
  quantidade: 2,
  unidade: "un.",
  detalhes: [detalhe("Sala 01", 1), detalhe("Sala 02", 1)],
};
function elemento(n: number): Elemento {
  return {
    exp: n,
    guid: n.toString().padStart(22, "0"),
    classe: "IfcJunctionBox",
    origem: "Elétrico",
    local: "Térreo",
    colide: false,
    nome: "2P+T 10 A - baixa",
    tipo: "Tomada",
    materiais: [],
    faces: 0,
    caixas: [],
    campos: [],
  };
}
const planta = {
  id: "p",
  nome: "Infraestrutura elétrica - Luz e Força Terreo - ELE-1",
};
test("resolve ITEM importado como codigo sem confiar na posicao ou em celula divergente", () => {
  const op = [
    { id: "coluna_10", nome: "CÓDIGO DA COMPOSIÇÃO" },
    { id: "coluna_1", funcao: "codigo", nome: "Item" },
    { id: "coluna_2", nome: "Fonte" },
  ];
  const resolver = colunasMemorial(op)!;
  const dados = {
    coluna_1: "1.2",
    coluna_10: "0001",
    coluna_2: "SINAPI",
    preco: 20,
  };
  expect(resolver({ item: null, codigo: "1.2" }, dados)).toEqual({
    item: "1.2",
    codigo: "0001",
    fontePlanilha: "SINAPI",
  });
  expect(resolver({ item: null, codigo: "3" }, dados)).toBeUndefined();
  expect(colunasMemorial([...op, op[0]])).toBeUndefined();
});
test("le quadro, parcela em outra pagina e total sem carregar o grupo para o proximo capitulo", () => {
  const x = [15, 35, 52, 81, 102, 126, 307, 352, 394, 437];
  const estado: Continuacao = {};
  const h = [
    "HEAD3",
    "HEAD3",
    "1.2",
    "SINAPI",
    "991",
    "TOMADA",
    "UN",
    "1,00",
    "2",
    "2,00",
  ].map((t, i) => ({ t, x: x[i] }));
  const { servicos } = servicosUfca(
    [
      ...h,
      { t: "HEAD4", x: 15 },
      { t: "HEAD4", x: 35 },
      { t: "TÉRREO", x: 126 },
      { t: "Quantidade", x: 307 },
    ],
    7,
    x,
    estado,
  );
  servicosUfca(
    [
      { t: "Bloco O", x: 15 },
      { t: "Sala", x: 126 },
      { t: "01", x: 126 },
      { t: "2,00", x: 394 },
      { t: "TOTAL", x: 15 },
      { t: "2", x: 394 },
      { t: "HEAD2", x: 15 },
      { t: "Ignorar", x: 15 },
    ],
    8,
    x,
    estado,
  );
  const d = servicos[0].detalhes!;
  expect(d.map((v) => v.tipo)).toEqual(["quadro", "parcela", "total"]);
  expect(d[1]).toMatchObject({
    texto: "Sala 01",
    secao: "TÉRREO · Quantidade",
    pagina: 8,
    resultado: 2,
  });
  expect(
    compararDetalhes({ linha, pdf: servicos[0] }, indiceMemorial([]), [])
      ?.somaPdf,
  ).toBe(2);
});
test("circuito compartilhado nao reparte as pecas mesmo com coincidencia no pavimento", () => {
  const modelo = [elemento(1), elemento(2)].map((e) => ({
    ...e,
    campos: [
      {
        conjunto: "Eletrica",
        nome: "Circuito_1",
        valor: "1 - iluminação sala 01, 02",
      },
    ],
  }));
  const a = compararDetalhes({ linha, pdf }, indiceMemorial(modelo), [planta])!;
  expect(a.porPiso[0]).toMatchObject({ previsto: 2, valor: 2 });
  expect(a.localizadas).toBe(0);
  expect(a.circuitos).toMatchObject([{ previsto: 2, valor: 2 }]);
  expect(a.detalhes[0].sugestoes).toEqual([planta]);
  expect(a.detalhes[0].planta).toBeUndefined();
});
test("localizacao declarada precede circuito; circuito nao autoriza delta por sala", () => {
  const e = {
    ...elemento(2),
    campos: [
      { conjunto: "Eletrica", nome: "Circuito_1", valor: "4 - Sala 02" },
    ],
  };
  const a = compararDetalhes(
    { linha, pdf },
    indiceMemorial([{ ...elemento(1), ambiente: "Sala 01" }, e]),
    [],
  )!;
  expect(a.detalhes[0]).toMatchObject({ valor: 1, delta: 0 });
  expect(a.detalhes[1].valor).toBe(1);
  expect(a.detalhes[1].delta).toBeUndefined();
});
test("bloqueia recorte duplicado em duas linhas e planta alheia; recalcula por GUID e unidade", () => {
  const e = elemento(1);
  const ix = indiceMemorial([e]);
  const dec = { regra: "elemento" as const, guids: [e.guid], planta: "outra" };
  const a = compararDetalhes({ linha, pdf }, ix, [planta], {
    "i:0": dec,
    "i:1": dec,
  })!;
  expect(a.localizadas).toBe(0);
  expect(a.detalhes[0].base).toContain("mais de uma");
  expect(a.detalhes[0].planta).toBeUndefined();
  expect(medirDetalhe([e.guid], "elemento", ix, "kg")).toBeUndefined();
});
test("inventario exclui identidade e propriedade ambiguas, cota isolada e preserva insumo em metros", () => {
  const c = {
    conjunto: "Fabricante_Itens_Associados",
    nome: "Cabos",
    valor: 11.2,
    unidade: "m",
  };
  const ix = indiceMemorial([
    { ...elemento(1), campos: [c, c] },
    { ...elemento(2), campos: [c, { ...c, conjunto: "Qto", nome: "Width" }] },
    elemento(3),
    elemento(3),
  ]);
  const grupos = inventarioMemorial(ix);
  expect(grupos).toHaveLength(2);
  expect(grupos.find((g) => g.regra === chaveCampo(c))?.total).toBe(11.2);
  expect(grupos.find((g) => g.regra === "elemento")?.total).toBe(2);
});
test("o acessorio 3x3 nao vira uma caixa 4x4 e a quantidade faltante nao vira zero", () => {
  const c = {
    conjunto: "Acessórios",
    nome: 'Caixa PVC octogonal - 3x3"',
    unidade: "un.",
    valor: 1,
  };
  const ix = indiceMemorial([
    { ...elemento(2), classe: "IfcLightFixture", campos: [c] },
  ]);
  const a = compararDetalhes(
    { linha, pdf: { ...pdf, descricao: 'Caixa octogonal 4" X 4"' } },
    ix,
    [],
  )!;
  expect(a.avisos[0]).toContain("3×3");
  expect(a.detalhes[0].valor).toBeUndefined();
  expect(a.extracao).toBeUndefined();
});
test("quadro percentual preserva observacao numerica sem confundir com parcela do servico", () => {
  const p = {
    ...pdf,
    detalhes: [],
    quantidade: null,
    unidade: "%",
  } as ServicoPdf;
  servicosUfca(
    [
      { t: "Bloco", x: 14 },
      { t: "100%", x: 140 },
      { t: "14", x: 316 },
    ],
    1,
    [14, 35, 52, 81, 102, 126, 307, 352, 394, 437],
    { servico: p },
  );
  expect(p.detalhes?.[0]).toMatchObject({
    tipo: "nota",
    fatores: ["14"],
    texto: "100%",
  });
  expect(
    compararDetalhes({ linha, percentual: p }, indiceMemorial([]), [])
      ?.parcelas,
  ).toBe(0);
});
