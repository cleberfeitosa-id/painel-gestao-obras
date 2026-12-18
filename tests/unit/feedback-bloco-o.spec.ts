import { expect, test } from "@playwright/test";
import {
  catalogoModelos,
  prefixoModelo,
} from "../../src/features/bim/partes-ifc";
import { indiceVertices } from "../../src/features/bim/snap-planta";
import {
  producaoUnica,
  sugerirTarefas,
  pontosDaSelecao,
  type Candidata,
} from "../../src/features/bim/tarefas-existentes";
import {
  insumos,
  grupoArmadura,
  tipicas,
} from "../../src/features/bim/tipicas";
import { unirSelecao } from "../../src/features/bim/selecao-integrada";
import type { Elemento } from "../../src/features/bim/quantitativos";

const item: Elemento = {
  exp: 11,
  id: 11,
  guid: "1".repeat(22),
  nome: "Tomada",
  classe: "IfcOutlet",
  local: "Sala",
  tipo: "Tomada baixa",
  campos: [],
  materiais: [],
  colide: false,
  caixas: [],
  faces: 0,
};

test("padrão por obra, troca, desvinculação reversível e partes incompletas", () => {
  const id = (n: string) =>
    prefixoModelo({ nome: n + ".ifc", hash: n.repeat(64), tamanho: 100 });
  const objeto = (name: string, data: string, size = 1) => ({
    name,
    created_at: data,
    updated_at: data,
    metadata: { size },
  });
  const itens = [
    objeto(id("a") + ".0", "01", 100),
    objeto(id("b") + ".0", "02", 100),
    objeto(id("c") + ".0", "03", 50),
  ];
  expect(catalogoModelos(itens).modelos.map((m) => m.nome)).toEqual([
    "b.ifc",
    "a.ifc",
  ]);
  itens.push(objeto("padrao." + id("a"), "04"));
  expect(catalogoModelos(itens).modelos[0].nome).toBe("a.ifc");
  itens.push(objeto("padrao." + id("b"), "05"));
  expect(catalogoModelos(itens).modelos[0].nome).toBe("b.ifc");
  const oculto = catalogoModelos([
    ...itens,
    objeto("desvinculado." + id("b"), "06"),
  ]);
  expect(oculto.modelos.map((m) => m.nome)).toEqual(["a.ifc"]);
  expect(oculto.desvinculados.map((m) => m.nome)).toEqual(["b.ifc"]);
});

test("snap usa o vértice mais próximo, não o quadrado da tolerância, e respeita o zoom", () => {
  const buscar = indiceVertices([
    { x: 3, y: 4 },
    { x: 2, y: 3 },
    { x: 1, y: 5 },
  ]);
  expect(buscar({ x: 0, y: 0 }, 5)).toEqual({ x: 2, y: 3 });
  expect(buscar({ x: 0, y: 0 }, 3)).toBeUndefined();
  expect(buscar({ x: 0, y: 0 }, 5 / 2)).toBeUndefined();
  expect(indiceVertices([])({ x: 5, y: 5 }, 10)).toBeUndefined();
});

test("proximidade só compara pontos da prancha e página da seleção; títulos iguais não confirmam nada", () => {
  const pdf = { hash: "b".repeat(64), pagina: 1, x: 4, y: 5 };
  const folha = {
    planta: "A",
    hash: pdf.hash,
    pagina: 1,
    converter: (x: number, y: number) => ({ x: x * 10, y: y * 10 }),
  };
  const pontos = pontosDaSelecao([{ item, pdf }], folha);
  expect(pontos).toEqual([{ planta: "A", pagina: 1, x: 40, y: 50 }]);
  expect(pontosDaSelecao([{ item, pdf }], { ...folha, hash: "outra" })).toEqual(
    [],
  );
  expect(pontosDaSelecao([{ item, pdf }], { ...folha, pagina: 2 })).toEqual([]);
  const t: Candidata = {
    id: "1",
    titulo: "Tomada baixa",
    planta_id: "A",
    pagina: 1,
    ponto_x: 43,
    ponto_y: 54,
    status: "concluido",
    aprovacao: "aprovado",
    atualizado_em: "2026-12-10",
  };
  const lista = sugerirTarefas(
    [{ ...t, id: "2", planta_id: "B" }, { ...t, id: "3", pagina: 2 }, t],
    pontos,
    item.nome,
  );
  expect(lista.map((i) => i.distancia)).toEqual([5, Infinity, Infinity]);
  expect(lista.map((i) => i.noPonto)).toEqual([1, 1, 1]);
  expect(
    sugerirTarefas([t, { ...t, id: "outra" }], pontos, item.nome).map(
      (i) => i.noPonto,
    ),
  ).toEqual([2, 2]);
  expect(lista[0].t.id).toBe("1");
});

test("produção: não repetir peça nem somar duas parcelas concorrentes e manter serviços distintos", () => {
  const base = { guid: "X", servico: "elemento", quantidade: 1, unidade: "UN" };
  const outro = { ...base, servico: "reboco", unidade: "m²", quantidade: 3 };
  expect(producaoUnica(["X", "X"], [base, outro])).toEqual({
    ambiguas: 0,
    registros: [base, outro],
  });
  expect(producaoUnica(["X", "X"], [base, base, outro])).toEqual({
    ambiguas: 1,
    registros: [outro],
  });
  expect(producaoUnica(["X", "X"], []).registros).toEqual([base]);
});

test("localização visual de uma ocorrência duplicada não libera o vínculo", () => {
  expect(() => unirSelecao([], [{ item: { ...item, colide: true } }])).toThrow(
    /ambíguo/,
  );
});

test("armaduras: tipologia, diâmetro, comprimento e lacunas não inferidas pelo título", () => {
  const barra = {
    ...item,
    classe: "IfcReinforcingBar",
    tipo: "CA-50",
    campos: [
      {
        conjunto: "IfcReinforcingBar",
        nome: "Comprimento",
        unidade: "m",
        valor: 6,
      },
      {
        conjunto: "IfcReinforcingBar",
        nome: "Diâmetro nominal",
        unidade: "m",
        valor: 0.0125,
      },
    ],
  };
  expect(grupoArmadura(barra)).toBe("Ø 12,5 mm · CA-50");
  expect(
    tipicas([barra]).some((x) => x.nome.includes("metros de barras")),
  ).toBeTruthy();
  expect(grupoArmadura({ ...barra, campos: [] })).toContain("não informada");
  expect(
    grupoArmadura({
      ...barra,
      campos: [
        ...barra.campos,
        { conjunto: "Pset", nome: "Bitola", valor: 8, unidade: "mm" },
      ],
    }),
  ).toContain("divergentes");
});

test("reboco e caixas nas perguntas de obra; insumos sem traço não produzem estimativa", () => {
  const perguntas = tipicas([
    { ...item, classe: "IfcWall", faces: 2 },
    { ...item, caixas: [{ conjunto: "P", nome: "caixa", valor: 1 }] },
  ]).map((p) => p.servico);
  expect(perguntas).toEqual(expect.arrayContaining(["caixa42", "reboco"]));
  expect(insumos(2, 0.8, 300)).toEqual({ m3: 1.6, kg: 600 });
  for (const n of [NaN, Infinity, -2, 0])
    expect(insumos(2, n, 300)).toBeUndefined();
});
