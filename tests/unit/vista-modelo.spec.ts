import { expect, test } from "@playwright/test";
import { OrthographicCamera, Plane, Vector2, Vector3 } from "three";
import type { RaycastResult } from "@thatopen/fragments";
import {
  foraDaVista,
  primeiroVisivel,
  encaixeVisivel,
} from "@/features/bim/vista-modelo";
import { resumo, chaveCampo } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";

const parede = (
  id: number,
  nivel = "Térreo",
  origem = "Arquitetura",
): Elemento => ({
  id,
  exp: id,
  guid: String(id),
  nome: `Parede ${id}`,
  nivel,
  origem,
  local: "Sala",
  classe: "IfcWall",
  tipo: "Alvenaria",
  campos: [],
  materiais: [],
  colide: false,
  caixas: [],
  faces: 0,
});
const itens = [
  parede(1),
  parede(2),
  parede(3, "Superior"),
  parede(4, "Térreo", "Estrutura"),
];
const modelo = new Map(itens.map((e) => [e.id!, e]));
const geometria = new Set([1, 2, 3, 4, 5]);
const impacto = (
  localId: number,
  distance: number,
  x = 0,
  y = 0,
  snappingClass = 0,
) =>
  ({
    localId,
    distance,
    point: new Vector3(x, y, -distance),
    snappingClass,
  }) as RaycastResult;

test("pavimento, símbolos, origem e isolamento restringem o mesmo conjunto sem apagar ocultos", () => {
  const ocultos = new Set([1]);
  const filtros = { ocultos, nivel: "Térreo", origem: "Arquitetura" };
  expect(foraDaVista(geometria, modelo, filtros)).toEqual(
    new Set([1, 3, 4, 5]),
  );
  for (const extra of [
    { simbolos: new Set([1, 3]) },
    { isolados: new Set([1]) },
    { simbolos: new Set<number>() },
  ]) {
    expect(foraDaVista(geometria, modelo, { ...filtros, ...extra })).toEqual(
      geometria,
    );
  }
  expect(foraDaVista(geometria, modelo, { ocultos })).toEqual(new Set([1]));
  expect(foraDaVista(geometria, modelo, { ocultos: new Set() })).toEqual(
    new Set(),
  );
});

test("raio escolhe a superfície mais próxima elegível por trás de uma parede, inclusive em lote e com corte", () => {
  const corte = [new Plane(new Vector3(0, -1, 0), 0.1)];
  const hits = [
    impacto(3, 5),
    impacto(1, 1),
    impacto(2, 3),
    impacto(4, 2, 0, 1),
  ];
  const ocultos = new Set([1]);
  expect(primeiroVisivel(hits, ocultos, corte)?.localId).toBe(2);
  expect(primeiroVisivel(hits, ocultos, corte, new Set([1, 3]))?.localId).toBe(
    3,
  );
  expect(
    primeiroVisivel(hits, ocultos, corte, new Set([1, 4])),
  ).toBeUndefined();
  expect(primeiroVisivel(null, ocultos, corte)).toBeUndefined();
});

test("snap usa pixels CSS relativos ao canvas deslocado, prioriza vértice e ignora ocultos, corte e fundo da câmera", () => {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  const tela = { left: 300, top: 110, width: 200, height: 100 };
  const hits = [
    impacto(1, 1),
    impacto(2, 1, 0.08),
    impacto(3, 1, 0, 0, 1),
    impacto(4, 1, 0.11),
    impacto(5, -1),
    impacto(6, 1, 0, 0.02),
  ];
  const encaixe = (ids: number[]) =>
    encaixeVisivel(
      hits,
      new Set(ids),
      [new Plane(new Vector3(0, -1, 0), 0)],
      camera,
      new Vector2(400, 160),
      tela,
    );
  expect(encaixe([1])?.hit.localId).toBe(2);
  expect(encaixe([1, 2])?.hit.localId).toBe(3);
  expect(encaixe([1, 2, 3])).toBeUndefined();
});

test("memória de quantidades não confunde execução zero com ausente nem repete propriedades ambíguas", () => {
  const campo = { conjunto: "Cotas", nome: "Área", valor: 12, unidade: "m²" };
  const lista = [
    { ...parede(1), faces: 2, area: 12, campos: [campo] },
    { ...parede(2), faces: 1, campos: [campo, campo] },
  ];
  expect(resumo(lista, "reboco", new Map([["reboco/1", 0]]))).toEqual({
    total: 24,
    medidos: 1,
    executado: 0,
    informados: 1,
  });
  expect(resumo(lista, chaveCampo(campo)!, new Map())).toEqual({
    total: 12,
    medidos: 1,
    executado: 0,
    informados: 0,
  });
  expect(resumo(lista, "elemento", new Map()).total).toBe(2);
});
