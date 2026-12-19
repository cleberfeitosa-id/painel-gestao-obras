import { Box3, Line3, Vector3 } from "three";
import { inferir, eixosDoTrecho } from "@/features/bim/rede";
import {
  perfil,
  linhasEletricas,
  recortar,
  somarEletrica,
} from "@/features/bim/eletrica";
import { test, expect } from "@playwright/test";
import {
  reunirNiveis,
  caixa42,
  type Elemento,
} from "@/features/bim/quantitativos";
import { tipicas } from "@/features/bim/tipicas";
import {
  somasDaSelecao,
  chaveCampo,
  resumo,
  conferirExecucao,
} from "@/features/bim/execucao";

const item: Elemento = {
  guid: "1".repeat(22),
  exp: 1,
  nome: "Parede",
  classe: "IfcWall",
  tipo: "Parede",
  local: "A",
  campos: [],
  materiais: [],
  caixas: [],
  faces: 2,
  area: 10,
  colide: false,
};
const sha256 = "a".repeat(64);

test("separa caixas por dimensao e exige item agregado contado", () => {
  const campo = {
    nome: 'Caixa alumínio 4"x2" - 3x4"',
    conjunto: "AltoQi_QiBuilder-Itens_Associados",
    valor: 1,
  };
  expect(caixa42(campo)).toBeTruthy();
  expect(caixa42({ ...campo, nome: "Caixa PVC - 4 × 2" })).toBeTruthy();
  expect(caixa42({ ...campo, nome: "Caixa 4x20" })).toBeFalsy();
  expect(caixa42({ ...campo, nome: "Espelho 4x2" })).toBeFalsy();
  expect(caixa42({ ...campo, conjunto: "Dados" })).toBeFalsy();
});
test("area ausente nao vira zero executado e as camadas multiplicam a area", () => {
  const outro = { ...item, guid: "2".repeat(22), area: undefined };
  const itens = [item, outro];
  const r = resumo(itens, "reboco", new Map());
  expect(r.total).toBe(20);
  expect(r.medidos).toBe(1);
  expect(r.informados).toBe(0);
  const registros = [
    { guid: item.guid, servico: "reboco", quantidade: 0, aprovado: true },
    { guid: outro.guid, servico: "reboco", quantidade: 4, aprovado: false },
  ];
  const dados = conferirExecucao({ sha256, registros }, sha256, itens);
  expect(resumo(itens, "reboco", dados)).toMatchObject({
    informados: 1,
    executado: 0,
  });
  expect(() =>
    conferirExecucao({ sha256, registros }, "b".repeat(64), itens),
  ).toThrow();
  expect(() =>
    conferirExecucao(
      { sha256, registros: [...registros, ...registros] },
      sha256,
      itens,
    ),
  ).toThrow();
  expect(() =>
    conferirExecucao({ sha256, registros }, sha256, [
      { ...item, colide: true },
      outro,
    ]),
  ).toThrow();
});

test("soma apenas a mesma propriedade e unidade, sinaliza duplicatas e separa apontamentos", () => {
  const c = { conjunto: "Cotas", nome: "Área", valor: 2.5, unidade: "m²" };
  const e = {
    ...item,
    campos: [c, { ...c, unidade: "m" }, { ...c, conjunto: "Outro" }],
  };
  const servico = chaveCampo(c)!;
  expect(chaveCampo({ ...c, unidade: undefined })).toBeUndefined();
  expect(
    resumo([e, { ...item, campos: [c, c] }], servico, new Map()),
  ).toMatchObject({ total: 2.5, medidos: 1 });
  const json = {
    sha256,
    registros: [{ guid: e.guid, servico, quantidade: 1.2, aprovado: true }],
  };
  const dados = conferirExecucao(json, sha256, [e]);
  expect(resumo([e], servico, dados).executado).toBe(1.2);
  expect(resumo([e], "elemento", dados).informados).toBe(0);
  expect(() => conferirExecucao(json, sha256, [item])).toThrow();
});

test("atalhos separam fontes, classes e unidades e as somas descartam campos ambiguos", () => {
  const c = { conjunto: "Cotas", nome: "Volume", valor: 5, unidade: "m³" };
  const q = { ...c, conjunto: "Qto_ColumnBaseQuantities", nome: "NetVolume" };
  const pilar = { ...item, classe: "IfcColumn", campos: [c, q] };
  const outro = { ...pilar, campos: [c, c, { ...q, unidade: "m" }] };
  const lista = tipicas([pilar, outro, { ...item, classe: "IfcDoor" }]);
  expect(lista).toHaveLength(3);
  expect(lista.map((x) => x.servico)).toContain(chaveCampo(q));
  const somas = somasDaSelecao([pilar, outro]);
  expect(somas.get(chaveCampo(c)!)).toMatchObject({ total: 5, medidos: 1 });
  expect(somas.get(chaveCampo(q)!)).toMatchObject({ total: 5, medidos: 1 });
});

test("faixas de cota preservam auxiliares, nomes e origens sem encadear tolerancias", () => {
  const niveis: Elemento[] = [
    ["TÉRREO", 0.03],
    ["Terréo", 0],
    ["CALÇADA", 0],
    ["Superior", 3.37],
    ["TERREO", 3.32],
    ["Pav. Superior", 3.41],
    ["Outro", 3.46],
    ["Sem cota", undefined],
  ].map(([local, cota], i) => ({
    ...item,
    local: String(local),
    origem: String(i),
    cota: typeof cota === "number" ? cota : undefined,
  }));
  reunirNiveis(niveis);
  expect(niveis[0].nivel).toBe(niveis[1].nivel);
  expect(niveis[2].nivel).not.toBe(niveis[1].nivel);
  expect(niveis[3].nivel).toBe(niveis[4].nivel);
  expect(niveis[3].nivel).toBe(niveis[5].nivel);
  expect(niveis[6].nivel).not.toBe(niveis[5].nivel);
  expect(niveis[7].nivel).toBeUndefined();
  expect(niveis[4]).toMatchObject({ origem: "4", local: "TERREO" });
});

test("cabos associados somam metros sem duplicar trechos e ignoram tampas e unidades erradas", () => {
  const campo = {
    nome: "Cabo cobre - 2,5 mm² - Azul claro",
    valor: 3,
    unidade: "m",
    conjunto: "AltoQi_QiBuilder-Itens_Associados",
  };
  const p = perfil({
    ...item,
    origem: "Elétrico",
    classe: "IfcCableCarrierSegment",
    campos: [
      campo,
      { ...campo, nome: "Cabo cobre - 4 mm² - Preto" },
      { ...campo, unidade: "un." },
      { ...campo, nome: "Tampa" },
      {
        ...campo,
        conjunto: "AltoQi_Builder",
        nome: "Comprimento máximo",
        valor: 10,
      },
      { ...campo, conjunto: "AltoQi_Builder", nome: "Comprimento" },
    ],
  });
  const linhas = linhasEletricas(p, "cor");
  expect(somarEletrica(linhas).total).toBe(6);
  expect(somarEletrica(linhas).itens).toHaveLength(1);
  expect(recortar(linhas, ["Azul claro", "2,5 mm²"])).toHaveLength(1);
  expect(linhasEletricas(p, "conduto")[0].valor).toBe(3);
  expect(linhasEletricas(p, "circuito")).toHaveLength(0);
});
test("separa quadros, deduplica circuito repetido e evita atribuir carga ambigua", () => {
  const campos = [
    { nome: "Potência (W)", valor: 18 },
    { nome: "Número de lâmpadas", valor: 2 },
    { nome: "Quantidade", valor: 1 },
  ].map((c) => ({ ...c, conjunto: "AltoQi_Builder-Ponto1" }));
  const ponto = (quadro: string) =>
    perfil({
      ...item,
      classe: "IfcLightFixture",
      campos: [
        ...campos,
        ...["QD1", quadro].flatMap((valor, i) => [
          { nome: "Quadro_" + (i + 1), valor, conjunto: "Circuito" },
          { nome: "Circuito_" + (i + 1), valor: "1", conjunto: "Circuito" },
        ]),
      ],
    });
  const unico = linhasEletricas(ponto("QD1"), "circuito");
  expect(unico).toHaveLength(1);
  expect(unico[0].valor).toBe(36);
  const ambiguo = linhasEletricas(ponto("QD2"), "circuito");
  expect(ambiguo).toHaveLength(2);
  expect(somarEletrica(ambiguo).medidos).toBe(0);
});
test("protecoes contam apenas itens discriminados do quadro", () => {
  const p = perfil({
    ...item,
    classe: "IfcElectricDistributionBoard",
    campos: [
      { conjunto: "AltoQi_Builder", nome: "DPS - Quantidade", valor: 4 },
      {
        conjunto: "AltoQi_QiBuilder-Itens_Associados",
        nome: "Dispositivo de Proteção - Disjuntor",
        valor: 2,
        unidade: "un.",
      },
    ],
  });
  expect(linhasEletricas(p, "quadro")[0].valor).toBe(2);
});

test("percurso exige extremidades proximas e cabo compativel e nao une cruzamento interno", () => {
  const origem = new Box3().setFromCenterAndSize(
    new Vector3(),
    new Vector3(0.1, 0.1, 0.1),
  );
  const destino = origem.clone().translate(new Vector3(2, 0, 0));
  function trecho(
    x: number,
    y: number,
    fimX: number,
    fimY: number,
    cor = "Azul claro",
  ) {
    const e = {
      ...item,
      classe: "IfcCableCarrierSegment",
      campos: [
        {
          conjunto: "Itens_Associados",
          nome: "Cabo cobre - 2,5 mm² - " + cor,
          valor: 1,
          unidade: "m",
        },
      ],
    };
    const l = new Line3(new Vector3(x, y, 0), new Vector3(fimX, fimY, 0));
    return {
      p: perfil(e),
      linhas: [l],
      caixa: new Box3().setFromPoints([l.start, l.end]),
    };
  }
  const primeiro = trecho(0, 0, 1, 0);
  const ultimo = trecho(1.05, 0, 2, 0);
  const ramal = trecho(1, 0, 1, 2);
  const ponta = origem.clone().translate(new Vector3(1, 2, 0));
  const rede = inferir([primeiro, ultimo, ramal], origem, [destino, ponta]);
  expect(rede.maior?.m).toBeCloseTo(3);
  expect(rede.maior?.indice).toBe(1);
  expect(rede.resolver([destino], "outro").maior?.m).toBeCloseTo(1.95);
  expect(inferir([primeiro, ultimo], origem, [destino]).ligados).toBe(1);
  expect(
    inferir([primeiro, trecho(1.05, 0, 2, 0, "Preto")], origem, [destino])
      .ligados,
  ).toBe(0);
  expect(
    inferir([primeiro, trecho(1.3, 0, 2, 0)], origem, [destino]).ligados,
  ).toBe(0);
  expect(
    inferir([primeiro, trecho(0.5, -1, 0.5, 1)], origem, [
      origem.clone().translate(new Vector3(0.5, 1, 0)),
    ]).ligados,
  ).toBe(0);
});
test("eixo relativo segue o centro da caixa 3D e rejeita geometria incompatível", () => {
  const caixa = new Box3(new Vector3(3, 1, 2), new Vector3(5, 1.1, 2.1));
  const [l] = eixosDoTrecho({ ...item, eixos: [[0, 0, 0, 2, 0, 0]] }, caixa);
  expect(l.start.x).toBe(3);
  expect(l.end.x).toBe(5);
  expect(
    eixosDoTrecho({ ...item, eixos: [[0, 0, 0, 0, 2, 0]] }, caixa),
  ).toHaveLength(0);
});

test("distingue metragem geométrica de tubulações do Qto e do diâmetro", () => {
  const trecho = { ...item, classe: "IfcPipeSegment" };
  const campo = {
    conjunto: "UFCA_MedidasGeometricas",
    nome: "Comprimento entre conectores",
    unidade: "m",
    valor: 3.25,
  };
  const diametro = { ...campo, nome: "Diâmetro externo estimado", valor: 0.075 };
  const lista = tipicas([
    { ...trecho, campos: [campo, diametro] },
    { ...trecho, exp: 2, campos: [diametro] },
  ]);
  expect(lista.some((p) => p.servico === chaveCampo(diametro))).toBe(false);
  const medida = lista.find((p) => p.servico === chaveCampo(campo));
  expect(medida?.nome).toContain("estimativa entre conectores");
  expect(medida?.nome).toContain("1/2");
});
