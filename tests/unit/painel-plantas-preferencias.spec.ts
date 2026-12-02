import { expect, test } from "@playwright/test";
import {
  contarTarefasPorPlanta,
  organizarPlantasSelecionadas,
  selecionarPlantasPainel,
  type PlantaComResumoPainel,
} from "../../src/lib/painel/plantas";

function planta(
  id: string,
  concluidas: number,
  pendentes: number,
  criadoEm = "2026-01-01",
): PlantaComResumoPainel {
  return {
    id,
    nome: `Planta ${id}`,
    obraNome: "Obra",
    total: concluidas + pendentes,
    concluidas,
    emExecucao: 0,
    pendentes,
    atrasadas: 0,
    percentual: concluidas + pendentes > 0
      ? Math.round((concluidas / (concluidas + pendentes)) * 100)
      : 0,
    criadoEm,
  };
}

test("destaca o maior avanço acima e a planta com mais tarefas nao iniciadas abaixo", () => {
  const grupos = organizarPlantasSelecionadas([
    planta("mais-pendentes", 0, 9),
    planta("mais-concluidas", 10, 0),
    planta("segunda-concluida", 4, 0),
    planta("em-execucao", 0, 0),
  ]);

  expect(grupos.concluidas.map((item) => item.id)).toEqual([
    "mais-concluidas",
    "segunda-concluida",
  ]);
  expect(grupos.maiorPendente?.id).toBe("mais-pendentes");
  expect(grupos.outras.map((item) => item.id)).toEqual(["em-execucao"]);
});

test("nao repete uma planta que lidera simultaneamente concluidas e nao iniciadas", () => {
  const grupos = organizarPlantasSelecionadas([
    planta("vazia", 0, 0),
    planta("ativa", 2, 1),
  ]);

  expect(grupos.concluidas).toEqual([]);
  expect(grupos.maiorPendente?.id).toBe("ativa");
  expect(grupos.outras.map((item) => item.id)).toEqual(["vazia"]);
});

test("seleciona por padrao plantas com atividade antes das recentes sem atividade", () => {
  const selecionadas = selecionarPlantasPainel(
    [
      planta("sem-tarefas-recente", 0, 0, "2026-12-01"),
      planta("concluidas", 8, 1),
      planta("em-andamento", 0, 5),
      planta("outra-recente", 0, 0, "2026-11-30"),
    ],
    null,
    2,
  );

  expect(selecionadas.map((item) => item.id)).toEqual(["concluidas", "em-andamento"]);
});

test("prioriza a planta com mais concluidas na selecao padrao", () => {
  const plantas = Array.from({ length: 6 }, (_, indice) => ({
    ...planta(`execucao-${indice}`, 0, 0),
    total: 30 - indice,
    emExecucao: 30 - indice,
  }));
  plantas.push(planta("mais-concluidas", 10, 0));

  const selecionadas = selecionarPlantasPainel(plantas, null, 6);

  expect(selecionadas.map((item) => item.id)).toContain("mais-concluidas");
});

test("nao seleciona automaticamente plantas sem tarefas associadas", () => {
  const selecionadas = selecionarPlantasPainel(
    [
      planta("planta-recente", 0, 0, "2026-12-01"),
      planta("planta-antiga", 0, 0, "2026-01-01"),
    ],
    null,
  );

  expect(selecionadas).toEqual([]);
});

test("reserva espaco para a planta com mais tarefas nao iniciadas", () => {
  const selecionadas = selecionarPlantasPainel(
    [
      planta("concluidas-1", 14, 0),
      planta("concluidas-2", 12, 0),
      planta("concluidas-3", 10, 0),
      planta("concluidas-4", 8, 0),
      planta("concluidas-5", 6, 0),
      planta("concluidas-6", 4, 0),
      planta("mais-nao-iniciadas", 0, 15),
    ],
    null,
    6,
  );

  expect(selecionadas.map((item) => item.id)).toContain("mais-nao-iniciadas");
  expect(selecionadas).toHaveLength(6);
});

test("respeita a selecao individual salva e ignora ids de plantas removidas", () => {
  const selecionadas = selecionarPlantasPainel(
    [planta("p1", 2, 0), planta("p2", 0, 3), planta("p3", 0, 0)],
    ["p3", "removida", "p1"],
    2,
  );

  expect(selecionadas.map((item) => item.id)).toEqual(["p3", "p1"]);
});

test("conta tarefas por planta sem carregar campos de desenho", () => {
  const contagens = contarTarefasPorPlanta(
    [
      { planta_id: "p1", status: "concluido", prazo: null },
      { planta_id: "p1", status: "pendente", prazo: "2026-11-30" },
      { planta_id: "p2", status: "em_execucao", prazo: null },
      { planta_id: null, status: "pendente", prazo: "2026-11-30" },
    ],
    "2026-12-01",
  );

  expect(contagens.get("p1")).toMatchObject({
    total: 2,
    concluidas: 1,
    emExecucao: 0,
    pendentes: 1,
    atrasadas: 1,
  });
  expect(contagens.get("p2")).toMatchObject({
    total: 1,
    concluidas: 0,
    emExecucao: 1,
    pendentes: 0,
    atrasadas: 0,
  });
  expect(contagens.has("sem-planta")).toBe(false);
});
