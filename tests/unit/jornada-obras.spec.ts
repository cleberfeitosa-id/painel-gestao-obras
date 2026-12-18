import { expect, test } from "@playwright/test";
import {
  atualizarFiltrosTarefas,
  comRetorno,
  escopoSelecao,
  retornoJornada,
} from "../../src/lib/jornada-obras";
import { etapaTarefa, evidenciasObrigatorias } from "../../src/lib/execucao-tarefa";

const consulta = (url: string) => new URL(url, "https://painel.invalid").searchParams;

test("retorno encadeado preserva todos os filtros sem confundir página de planta com lista", () => {
  const obras = "/obras?busca=Bloco+O&status=em_andamento";
  const obra = comRetorno("/obras/a", obras);
  const tarefas = comRetorno("/tarefas?obra=a&planta=p&pagina=2&tag=t&medicao=m&ordenar=prazo", obra);
  const filtro = atualizarFiltrosTarefas(consulta(tarefas), {
    busca: "inspeção & teste",
    prioridade: "alta",
  });
  const detalhe = comRetorno("/tarefas/t", filtro);
  expect(retornoJornada(consulta(detalhe).get("voltar"), ["/tarefas"])).toBe(filtro);
  expect(consulta(filtro).get("voltar")).toBe(obra);
  expect(consulta(obra).get("voltar")).toBe(obras);
  expect(Object.fromEntries(consulta(filtro))).toMatchObject({
    busca: "inspeção & teste",
    prioridade: "alta",
    pagina: "2",
    tag: "t",
    medicao: "m",
    ordenar: "prazo",
  });
});

test("retorno somente a uma origem interna e permitida para este detalhe", () => {
  for (const destino of [
    undefined,
    ["/tarefas"],
    "https://exemplo.org",
    "//exemplo.org",
    "/obras/b",
    "/tarefas/../usuarios",
    "/tarefas\\",
    "/tarefas#alvo",
  ]) {
    expect(retornoJornada(destino, ["/tarefas", "/obras/a"])).toBeNull();
  }
  expect(retornoJornada("/tarefas?status=concluido&_rsc=1", ["/tarefas"])).toBe("/tarefas?status=concluido");
});

test("trocar de obra descarta a origem e os filtros dependentes, mas não a busca", () => {
  const atuais = consulta("/tarefas?obra=a&planta=p&pagina=2&medicao=m&busca=nome&voltar=%2Fobras%2Fa");
  const novo = atualizarFiltrosTarefas(atuais, { obra: "b", planta: "" });
  expect(Object.fromEntries(consulta(novo))).toEqual({ obra: "b", busca: "nome" });
  const outraPlanta = atualizarFiltrosTarefas(atuais, { planta: "p2" });
  expect(consulta(outraPlanta).has("pagina")).toBe(false);
  expect(consulta(outraPlanta).get("medicao")).toBe("m");
});

test("a seleção nunca se amplia e pode estar toda fora da vista", () => {
  const ids = new Set(["a", "b"]);
  expect(escopoSelecao([{ id: "a" }, { id: "c" }], ids)).toEqual({
    noFiltro: [{ id: "a" }],
    fora: 1,
    todas: false,
  });
  expect(escopoSelecao([], ids)).toEqual({ noFiltro: [], fora: 2, todas: false });
  expect(escopoSelecao([{ id: "a" }], new Set())).toEqual({ noFiltro: [], fora: 0, todas: false });
});

test("comprovação se dá pelo tipo exigido, não pelo número de anexos", () => {
  expect(
    evidenciasObrigatorias({ exige_foto: true, exige_video: true, exige_arquivo: false }, [
      { tipo: "imagem" },
      { tipo: "imagem" },
      { tipo: "arquivo" },
    ]),
  ).toEqual([
    { rotulo: "Foto", exigido: true, presente: true },
    { rotulo: "Vídeo", exigido: true, presente: false },
  ]);
});

test("concluir não aprova; a reprovação com execução aberta exige correção", () => {
  expect(etapaTarefa({ status: "pendente", aprovacao: "pendente" })).toBe("inicio");
  expect(etapaTarefa({ status: "em_execucao", aprovacao: "reprovado" })).toBe("correcao");
  expect(etapaTarefa({ status: "concluido", aprovacao: "pendente" })).toBe("revisao");
  expect(etapaTarefa({ status: "concluido", aprovacao: "aprovado" })).toBe("aprovada");
});
