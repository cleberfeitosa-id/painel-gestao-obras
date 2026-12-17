import { test, expect } from "@playwright/test";
import { conferirAlinhamento, transformar } from "@/features/bim/alinhamento";
import {
  lerSimbolos,
  compararSimbolos,
  type Simbolo,
} from "@/features/bim/simbolos-planta";
import type { Elemento } from "@/features/bim/quantitativos";
import { proporRegistro } from "@/features/bim/referencias-hvu";

const controle = (x: number, y: number, erro = 0) => ({
  pdf: { x, y },
  ifc: { x: 400 - y * 0.1 + erro, y: 300 + x * 0.1, z: 8 },
});
const pontos = [controle(0, 0), controle(50, 0), controle(0, 75)];
test("reserva o ultimo ponto, rejeita desvios e preserva a inversa", () => {
  expect(conferirAlinhamento(pontos).valido).toBe(false);
  const ok = conferirAlinhamento([...pontos, controle(60, 20, 0.01)]);
  expect(ok.valido).toBe(true);
  expect(ok.controle).toBeCloseTo(0.01, 7);
  const ruim = conferirAlinhamento([...pontos, controle(60, 20, 0.09)]);
  expect(ruim.valido).toBe(false);
  expect(ruim.pdfParaIfc).toEqual(ok.pdfParaIfc);
  const p = transformar(ok.ifcParaPdf, controle(60, 20).ifc);
  expect(p.x).toBeCloseTo(60);
  expect(p.y).toBeCloseTo(20);
});
test("nao aceita alinhamento degenerado nem controle repetido", () => {
  expect(() => conferirAlinhamento([...pontos, pontos[0]])).toThrow();
  expect(
    conferirAlinhamento([
      controle(0, 0),
      controle(30, 0),
      controle(40, 0),
      controle(60, 25),
    ]).valido,
  ).toBe(false);
  expect(
    conferirAlinhamento(
      [...pontos, controle(80, 30), controle(100, 30, 0.055)],
      2,
    ).valido,
  ).toBe(true);
  expect(
    conferirAlinhamento(
      [...pontos, controle(80, 30), controle(100, 30, 0.06)],
      2,
    ).valido,
  ).toBe(false);
});
const ponto = {
  xy: [10, 1610],
  ancora: [12, 1611],
  familia: "Tomadas",
  qtd: 1,
  linha: 3,
  regra: "vetor",
};
const lote = {
  versao: "HVU-4",
  modelo: { revisao: "A" },
  vistas: [{ pagina: 1, pdf: "P", pontos: [ponto] }],
};
const limites = [0, 0, 2384, 1684];
test("o HVU-4 ja tem Y crescente para cima, sem espelhamento na leitura", () => {
  const [s] = lerSimbolos(lote, "P", 1, limites, 0, "A");
  expect(s.pdf).toEqual({ x: 10, y: 1610 });
  expect(s.ancora).toEqual({ x: 12, y: 1611 });
});
test("recusa mistura de revisoes, paginas, rotacoes e vistas duplicadas", () => {
  for (const [pdf, n, rot, ifc] of [
    ["Q", 1, 0, "A"],
    ["P", 2, 0, "A"],
    ["P", 1, 90, "A"],
    ["P", 1, 0, "B"],
  ] as const)
    expect(() => lerSimbolos(lote, pdf, n, limites, rot, ifc)).toThrow();
  expect(() =>
    lerSimbolos(
      { ...lote, vistas: [...lote.vistas, ...lote.vistas] },
      "P",
      1,
      limites,
      0,
      "A",
    ),
  ).toThrow();
});
const simbolo = (x: number): Simbolo => ({
  ...ponto,
  pdf: { x, y: 0 },
  ancora: { x, y: 0 },
});
const item = (guid: string): Elemento => ({
  guid,
  nome: "Tomada",
  tipo: "",
  exp: 1,
  campos: [],
  caixas: [],
  materiais: [],
  local: "Térreo",
  classe: "IfcOutlet",
  faces: 1,
  colide: false,
});
const objeto = (x: number, guid = "a") => ({
  familia: "Tomadas",
  item: item(guid),
  centro: { x, y: 0 },
});
const identidade = conferirAlinhamento(
  [0, 1].map((x) => ({ pdf: { x, y: 0 }, ifc: { x, y: 0, z: 0 } })),
).pdfParaIfc;
test("disputas nos dois sentidos, GUID repetido, conjuntos e raio", () => {
  const ver = (itens: ReturnType<typeof objeto>[], p = [simbolo(1)]) =>
    compararSimbolos(p, itens, identidade)[0];
  expect(ver([objeto(1.02), objeto(1.05, "b")]).estado).toBe("Disputa");
  expect(ver([objeto(1)], [simbolo(1), simbolo(1.01)]).estado).toBe("Disputa");
  expect(ver([objeto(1), objeto(5)]).estado).toBe("GUID ambíguo");
  expect(ver([objeto(1.31)]).item).toBeUndefined();
  expect(ver([objeto(1)], [{ ...simbolo(1), qtd: 2 }]).estado).toBe(
    "Rever conjunto",
  );
  expect(ver([{ ...objeto(1), familia: "Quadros" }]).item).toBeUndefined();
});
test("12 simbolos e 11 pecas com saldo de um escondem tres diferencas", () => {
  const s = Array.from({ length: 12 }, (_, i) => simbolo(i));
  const o = Array.from({ length: 11 }, (_, i) =>
    objeto(i === 10 ? 30 : i, String(i)),
  );
  const r = compararSimbolos(s, o, identidade);
  const ids = new Set(r.flatMap((p) => (p.item ? [p.item.guid] : [])));
  expect(ids.size).toBe(10);
  expect(r.filter((p) => !p.item)).toHaveLength(2);
  expect(o.filter((q) => !ids.has(q.item.guid))).toHaveLength(1);
});
test("recalcula pelo centro da geometria e bloqueia a troca de IFC ou identidade", () => {
  const dados = Array.from({ length: 12 }, (_, i) =>
    controle(50 * (i % 4), 50 * Math.floor(i / 4)),
  );
  const objetos = dados.map(({ ifc }, i) => ({
    item: item("g" + i),
    centro: ifc,
    familia: "Iluminação",
  }));
  const itens = dados.map(({ pdf }, i) => ({
    i,
    guid: "g" + i,
    simbolo: { ...ponto, familia: "Iluminação", xy: [pdf.x, pdf.y] },
    objeto: { xyz: [0, 0, 3] },
  }));
  const ajuste = {
    modo: "Automático",
    valido: true,
    pares: itens.map(({ i, guid }) => [i, guid, i >= 9]),
  };
  const json = {
    assinatura: "HVU-4|teste",
    modelo: "A",
    vistas: [{ pdf: "P", pagina: 1, ajuste, itens, opcoes: { area: limites } }],
  };
  const propor = (modelo: string) =>
    proporRegistro(json, modelo, "P", 1, limites, 0, objetos);
  expect(propor("A").resultado.valido).toBe(true);
  expect(() => propor("B")).toThrow();
  objetos[10].centro.x += 1;
  expect(propor("A").resultado.valido).toBe(false);
  objetos[0].item.colide = true;
  expect(() => propor("A")).toThrow();
});
