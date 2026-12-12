import {
  impedancia,
  tipos,
  cargas,
  totais,
  possiveis,
} from "@/features/bim/cargas";
import { test, expect } from "@playwright/test";
import { deficit, vias } from "@/features/bim/rede";
import { perfil } from "@/features/bim/eletrica";
import { calcularCarga, materiais, montar } from "@/features/bim/quadro";
import type { Elemento } from "@/features/bim/quantitativos";
const e: Elemento = {
  nome: "QD",
  exp: 1,
  guid: "a",
  local: "A",
  classe: "IfcElectricDistributionBoard",
  tipo: "QD",
  materiais: [],
  caixas: [],
  faces: 0,
  colide: false,
  campos: [
    {
      conjunto: "AltoQi_Builder",
      nome: "Proteção - Peça",
      valor: "120 A - 12 kA",
    },
    {
      conjunto: "Itens_Associados",
      nome: "Quadro - In barr. 100 A",
      valor: 1,
      unidade: "un.",
    },
    {
      conjunto: "Itens_Associados",
      nome: "Disjuntor caixa moldada 60 A",
      valor: 1,
      unidade: "un.",
    },
    {
      conjunto: "Itens_Associados",
      nome: "DR bipolar",
      valor: 2,
      unidade: "un.",
    },
  ],
};
test("geral e barramento independentes, DR modular e caixa moldada em placa", () => {
  const m = montar(perfil(e), 3);
  expect([m.amp, m.barra]).toEqual([120, 100]);
  expect(m.pecas.filter((d) => d.dr)).toHaveLength(2);
  expect(m.pecas.filter((d) => d.caixa)).toHaveLength(1);
  expect(m.falta).toBeUndefined();
  expect(materiais([e, e])).toEqual(materiais([e]));
});
test("derivação pondera circuitos distintos e mantém cores separadas", () => {
  const entrada = new Map([
    ["azul", 1],
    ["verde", 3],
  ]);
  const ramo = (c: string) => ({ c: new Set([c]), q: new Map([["azul", 1]]) });
  expect(deficit(entrada, [ramo("1"), ramo("1")])).toBe(0);
  expect(deficit(entrada, [ramo("1"), ramo("2")])).toBe(1);
});
test("vias exigem múltiplos coerentes da extensão", () => {
  const p = perfil(e);
  p.comprimento = 2;
  p.cabos = [
    { cor: "Azul", tipo: "T", bitola: "1", m: 6 },
    { cor: "Vermelho", tipo: "T", bitola: "1", m: 2.45 },
  ];
  expect(Array.from(vias(p).values())).toEqual([3, undefined]);
});
test("queda de tensão exige dados de impedância e ida válida", () => {
  expect(calcularCarga(2200, 220, 1, false, 50, 2, 0)).toMatchObject({
    i: 10,
    queda: 2,
  });
  expect(calcularCarga(2200, 220, 1, false, 0, 2, 0)?.queda).toBeUndefined();
  expect(calcularCarga(2200, 220, 1.2, false, 50, 2, 0)).toBeUndefined();
  expect(
    calcularCarga(3800 * Math.sqrt(3), 380, 1, true, 100, 1, 0)?.queda,
  ).toBeCloseTo(Math.sqrt(3));
});

const tri = perfil({
  ...e,
  campos: [
    ...e.campos,
    { conjunto: "AltoQi_Builder", nome: "Esquema", valor: "3F+N" },
    { conjunto: "AltoQi_Builder", nome: "Tensão", valor: "380/220 V" },
  ],
});
test("sugestão de DPS trifásico é reversível e respeita itens existentes", () => {
  const m = montar(tri, 3, true, [4, 16, 0]);
  expect(m.propostos).toBe(4);
  expect(m.pecas.filter((p) => p.a === 63)).toHaveLength(1);
  expect(m.furos[1]).toBeGreaterThan(m.furos[0]);
  expect(montar(tri, 3, false).propostos).toBe(0);
  const ja = perfil({
    ...tri.e,
    campos: [
      ...tri.e.campos,
      { conjunto: "Itens_Associados", nome: "DPS", unidade: "un.", valor: 4 },
      {
        conjunto: "Itens_Associados",
        nome: "Disjuntor tripolar 63 A",
        unidade: "un.",
        valor: 1,
      },
    ],
  });
  expect(montar(ja, 3).propostos).toBe(0);
  expect(montar(ja, 3).pecas.filter((p) => p.a === 63)).toHaveLength(1);
});
test("fases seguem ordem natural, aceitam edição e preservam as demais sugestões", () => {
  const ps = ["10", "2", "1", "3"].map((nome) => ({
    ...tri,
    watts: 100,
    circuitos: new Map([[nome, { quadro: tri.nome, nome }]]),
  }));
  const ls = cargas(tri, ps, {});
  expect(ls.map((l) => l.nome)).toEqual(["1", "2", "3", "10"]);
  expect(ls.map((l) => l.fase)).toEqual(["R", "S", "T", "R"]);
  expect(totais(ls)).toEqual([200, 100, 100]);
  const [estimada] = cargas(tri, ps, {
    [ls[0].id]: { secao: "2.5", metros: "30", fp: "0.9" },
  });
  expect(estimada.calc?.percentual).toBeGreaterThan(0);
  expect(estimada.a.r).toBeUndefined();
  const mudadas = cargas(tri, ps, {
    [ls[0].id]: {
      fase: "T",
      metros: "30",
      rota: { m: 25, parcial: true, trechos: [], destino: "A" },
    },
  });
  expect(mudadas[0]).toMatchObject({ cor: "Vermelho", metros: "30", u: "220" });
  expect(totais(mudadas)).toEqual([100, 100, 200]);
});
test("cores filtram candidatos e cor desconhecida não cria atribuição", () => {
  const fases = { a: "R", b: "S", c: "RST" };
  expect(possiveis("Branco", Object.keys(fases), fases)).toEqual(["a", "c"]);
  expect(possiveis("Azul claro", Object.keys(fases), fases)).toHaveLength(3);
  expect(possiveis("Rosa", Object.keys(fases), fases)).toEqual([]);
});
test("geral, DR, DPS e retaguarda no topo e terminais mono e tri nas laterais", () => {
  const q = perfil({
    ...e,
    campos: [
      { conjunto: "AltoQi_Builder", nome: "Esquema", valor: "3F+N" },
      {
        conjunto: "AltoQi_Builder",
        nome: "Proteção - Grupo",
        valor: "Disjuntor tripolar",
      },
      { conjunto: "AltoQi_Builder", nome: "Proteção - Peça", valor: "63 A" },
      ...[
        "Disjuntor tripolar 63 A",
        "Disjuntor tripolar 32 A",
        "DR bipolar",
        "Disjuntor unipolar 10 A",
      ].map((nome) => ({
        conjunto: "Itens_Associados",
        nome,
        valor: 1,
        unidade: "un.",
      })),
    ],
  });
  const m = montar(q, 2);
  const g = m.pecas.find((p) => p.principal)!;
  expect(g.cx).toBe(m.W / 2);
  expect(m.pecas.filter((p) => p.a === 63)).toHaveLength(2);
  const topo = m.pecas.filter((p) => p.lado === 0);
  expect(topo).toHaveLength(7);
  expect(
    topo.every(
      (p) => p.cy === g.cy && (p.principal || p.dr || p.dps || p.retaguarda),
    ),
  ).toBeTruthy();
  expect(m.pecas.filter((p) => p.lado !== 0).map((p) => p.polos)).toEqual([
    3, 1,
  ]);
  expect(m.derivacoes).toBe(4);
  expect(m.trilhos.map((t) => t.lado)).toEqual([-1, 0, 1]);
  expect(
    m.pecas
      .filter((p) => p.lado !== 0)
      .every((p) => p.cy - p.largura / 2 > m.saidaGeral),
  ).toBeTruthy();
});

test("impedância por condutor respeita seção, isolação e edição independente", () => {
  expect(impedancia({ secao: "2.5" })).toMatchObject({
    r: "8.884",
    x: "0.096",
  });
  expect(impedancia({ secao: "10", cabo: tipos[1], x: "0" }).z).toBe(2.369);
  expect(impedancia({ secao: "4", r: "3", x: "4" }).z).toBe(5);
  expect(impedancia({ secao: "4", x: "" }).z).toBeUndefined();
  expect(impedancia({ secao: "4", cabo: tipos[2] }).r).toBe("");
  for (const secao of ["", "-1", "0", "Infinity", "abc"]) {
    expect(impedancia({ secao }).z).toBeUndefined();
  }
});

test("ajustes de geral, saídas e barramentos chegam à montagem sem mudar o IFC", () => {
  const q = {
    ...tri,
    protecoes: [
      "Disjuntor unipolar 10 A",
      "Disjuntor tripolar 32 A - 6 kA",
    ].map((nome) => ({
      nome,
      conjunto: "Itens_Associados",
      valor: 1,
      unidade: "un.",
    })),
  };
  const ps = ["1", "2 - Motor 3F"].map((nome) => ({
    ...q,
    circuitos: new Map([[nome, { quadro: q.nome, nome }]]),
  }));
  const linhas = cargas(q, ps, {});
  const m = montar(q, 2, true, [], linhas);
  const barras = Array<string>(16).fill("");
  barras.splice(2, 6, "19", "3", "", "", "9", "2");
  const ajustes = {
    [m.idGeral]: { protecao: "80", curva: "C", barras },
    [linhas[0].id]: { protecao: "15" },
    [linhas[1].id]: { protecao: "63", ruptura: "12", curva: "D" },
  };
  const novo = montar(q, 2, true, [], cargas(q, ps, ajustes), ajustes);
  expect(novo.pecas.find((p) => p.principal)).toMatchObject({
    polos: 3,
    a: 80,
    curva: "C",
  });
  expect(novo.pecas.find((p) => p.linha?.nome === "1")?.a).toBe(15);
  expect(novo.pecas.find((p) => p.id === linhas[1].id)).toMatchObject({
    polos: 3,
    a: 63,
    curva: "D",
    ruptura: "12",
    retaguarda: false,
  });
  expect(novo.pecas.filter((p) => p.retaguarda)).toHaveLength(1);
  expect(novo.tronco).toEqual({ largura: 19, espessura: 3 });
  expect(novo.derivacao).toEqual({ largura: 9, espessura: 2 });
  expect(m.pecas.find((p) => p.linha?.nome === "1")?.a).toBe(10);
  expect(m.pecas.find((p) => p.id === linhas[1].id)?.ruptura).toBe("6");
  expect(q.protecoes[0].nome).toBe("Disjuntor unipolar 10 A");
});
