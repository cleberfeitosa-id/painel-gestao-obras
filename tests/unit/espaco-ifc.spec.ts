import { expect, test } from "@playwright/test";
import {
  csvPecas,
  origemPecas,
  resolverPecas,
} from "../../src/features/bim/escopo-trabalho";
import {
  pedidoTarefaIfc,
  unirSelecao,
  type Escolhida,
} from "../../src/features/bim/selecao-integrada";
import type { Elemento } from "../../src/features/bim/quantitativos";
const id = "11111111-1111-4111-8111-111111111111";
const item = (guid: string): Elemento => ({
  id: guid.charCodeAt(0),
  exp: guid.charCodeAt(0),
  guid: "0" + guid.repeat(21),
  nome: "Tomada",
  tipo: "IFCOUTLET",
  local: "Sala 02",
  campos: [],
  caixas: [],
  classe: "IFCOUTLET",
  materiais: [],
  colide: false,
  faces: 0,
});
const [a, b, c] = ["a", "b", "c"].map(item);
const pdf = {
  hash: "a".repeat(64),
  pagina: 1,
  x: 1,
  y: 1,
  origem: "simbolo" as const,
};
test("seleção e filtro vazios não são substituídos pelo modelo inteiro", () => {
  expect(resolverPecas("selecao", [], [a], [a, b])).toEqual([]);
  expect(resolverPecas("filtro", [{ item: a }], [], [a, b])).toEqual([]);
  expect(resolverPecas("modelo", [{ item: a }], [b], [a, b])).toEqual([a, b]);
});
test("alternar o escopo não altera as peças nem conta duas vezes a referência 2D", () => {
  const grupo: Escolhida[] = unirSelecao(
    [{ item: a }],
    [
      { item: a, pdf },
      { item: b, pdf: { ...pdf, origem: "projecao" } },
    ],
  );
  const selecionadas = resolverPecas("selecao", grupo, [b, c], [a, b, c]);
  expect(selecionadas).toEqual([a, b]);
  expect(origemPecas(selecionadas, grupo)).toEqual({
    simbolos: 1,
    projecoes: 1,
    demais: 0,
  });
  expect(
    origemPecas(resolverPecas("filtro", grupo, [c], [a, b, c]), grupo),
  ).toEqual({ simbolos: 0, projecoes: 0, demais: 1 });
  expect(grupo).toHaveLength(2);
});
test("CSV protege texto de fórmulas, conserva as aspas e não inventa quantidade ausente", () => {
  const linha = csvPecas(
    [{ ...a, nome: '  =A1;"teste"' }],
    "reboco",
    "Área",
    "abc",
  ).split("\r\n")[1];
  expect(linha).toContain(`"'  =A1;""teste"""`);
  expect(linha.endsWith(";")).toBeTruthy();
  expect(csvPecas([a], "elemento", "Contar", "abc")).toMatch(/;1$/);
});
test("tarefa usa supervisor e foto opcionais e valida referências no servidor", () => {
  const v = {
    id,
    usuario: id,
    descricao: "",
    prioridade: "media",
    prazo: null,
    responsavel: null,
    obra: id,
    titulo: "Instalar tomadas",
    ancora: {
      sha: pdf.hash,
      modelo: "teste.ifc",
      pecas: [{ guid: a.guid, pavimento: "Térreo", ambiente: "Sala 02" }],
    },
  };
  expect(pedidoTarefaIfc.safeParse(v).success).toBeTruthy();
  expect(
    pedidoTarefaIfc.safeParse({ ...v, supervisor: id, exigeFoto: true })
      .success,
  ).toBeTruthy();
  expect(
    pedidoTarefaIfc.safeParse({ ...v, supervisor: "invalido" }).success,
  ).toBeFalsy();
  expect(
    pedidoTarefaIfc.safeParse({ ...v, exigeFoto: "sim" }).success,
  ).toBeFalsy();
});
