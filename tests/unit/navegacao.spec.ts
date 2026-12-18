import { expect, test } from "@playwright/test";
import { contextoNavegacao, destinoModulo, moduloObra, retornoModulo } from "../../src/lib/navegacao";
import { navegacaoIfc, visualizadorAtivo } from "../../src/features/bim/disponibilidade";
import { comRetorno } from "../../src/lib/jornada-obras";

const obra = "00000000-0000-4000-8000-000000000001";
const detalhe = `/obras/${obra}`;
function contexto(url: string) {
  const { pathname, searchParams } = new URL(url, "https://painel.invalid");
  return contextoNavegacao(pathname, searchParams);
}

test("cadastro não é obra e o seletor não aceita nomes arbitrários ou duplicados", () => {
  for (const valor of ["constructor", "toString", "__proto__", "../usuarios", ["compras"], null]) {
    expect(moduloObra(valor)).toBeNull();
  }
  expect(contexto("/obras/nova").obra).toBeNull();
  expect(contexto("/obras?modulo=compras&modulo=bim").atual).toBe("obras");
  expect(contexto("/tarefas?obra=nova").obra).toBeNull();
  expect(contexto(`/tarefas?obra=${obra}&obra=${obra}`).obra).toBeNull();
});

test("seletor e detalhe destacam o mesmo módulo e conservam a origem filtrada", () => {
  for (const modulo of [
    "compras",
    "bim",
    "medicoes",
    "quadros",
    "compatibilizacoes",
    "orcamentos",
  ] as const) {
    const origem = `${destinoModulo(modulo, null)}&busca=Bloco+O&status=em_andamento`;
    expect(contexto(origem)).toEqual({ atual: modulo, obra: null, seletor: modulo });
    const alvo = destinoModulo(modulo, obra);
    expect(alvo).toBe(`${detalhe}/${modulo}`);
    expect(contexto(`${alvo}/abc?modulo=outro`)).toEqual({ atual: modulo, obra, seletor: null });
    expect(retornoModulo(origem, modulo, obra).href).toBe(origem);
  }
});

test("origem só retorna à própria obra ou ao seletor do mesmo módulo", () => {
  const origem = comRetorno(detalhe, "/obras?busca=Bloco+O");
  expect(retornoModulo(origem, "compras", obra).href).toBe(origem);
  for (const url of [
    "/obras?modulo=bim",
    "/obras?modulo=compras&modulo=bim",
    "//site.exemplo",
    "/obras/outra",
    null,
  ]) {
    expect(retornoModulo(url, "compras", obra).href).toBe(detalhe);
  }
});

test("plantas, levantamento e tarefas usam a obra atual, não a última visitada", () => {
  for (const secao of ["plantas", "levantamento", "tarefas"]) {
    expect(contexto(`/${secao}?obra=${obra}`)).toMatchObject({ obra, atual: secao });
    expect(contexto(`/${secao}`).obra).toBeNull();
  }
  expect(contexto(`${detalhe}/plantas/pagina`).atual).toBe("plantas");
  expect(destinoModulo("levantamento", obra)).toBe(`/levantamento?obra=${obra}`);
  expect(contexto(`/painel?obra=${obra}`).obra).toBeNull();
});

test("IFC não oferece destino direto se houver restrição de obras", () => {
  expect(navegacaoIfc("false", obra)).toBe("oculto");
  expect(navegacaoIfc("true", "")).toBe("direto");
  expect(navegacaoIfc("true", obra)).toBe("seletor");
  expect(visualizadorAtivo(obra, "true", obra)).toBe(true);
  expect(visualizadorAtivo(obra, "true", "outra")).toBe(false);
  expect(visualizadorAtivo(obra, "false", obra)).toBe(false);
});
