import { expect, test } from "@playwright/test";
import {
  montarResumoPlantas,
  paginaInicialPlanta,
} from "../../src/lib/painel/plantas";

const agora = "2026-12-01";

test("resume tarefas por planta e página, separando marcadores das contagens", () => {
  const resumo = montarResumoPlantas(
    [
      {
        id: "t1",
        planta_id: "p1",
        pagina: 2,
        titulo: "Luminárias",
        status: "concluido",
        aprovacao: "aprovado",
        localizacao_tipo: "ponto",
        ponto_x: 12,
        ponto_y: 34,
        regiao: null,
        prazo: null,
      },
      {
        id: "t2",
        planta_id: "p1",
        pagina: 2,
        titulo: "Tomadas",
        status: "em_execucao",
        aprovacao: "pendente",
        localizacao_tipo: "nenhuma",
        ponto_x: null,
        ponto_y: null,
        regiao: null,
        prazo: "2026-11-30",
      },
      {
        id: "t3",
        planta_id: "p1",
        pagina: 1,
        titulo: "Quadro",
        status: "pendente",
        aprovacao: "pendente",
        localizacao_tipo: "regiao",
        ponto_x: null,
        ponto_y: null,
        regiao: { vertices: [{ x: 1, y: 2 }, { x: 3, y: 4 }] },
        prazo: "2026-12-05",
      },
      {
        id: "t4",
        planta_id: null,
        pagina: null,
        titulo: "Sem planta",
        status: "pendente",
        aprovacao: "pendente",
        localizacao_tipo: "nenhuma",
        ponto_x: null,
        ponto_y: null,
        regiao: null,
        prazo: null,
      },
    ],
    agora,
  );

  expect(resumo).toHaveLength(2);
  expect(resumo[0]).toMatchObject({ pagina: 1, total: 1, pendentes: 1 });
  expect(resumo[0].marcadores).toHaveLength(1);
  expect(resumo[1]).toMatchObject({
    plantaId: "p1",
    pagina: 2,
    total: 2,
    concluidas: 1,
    emExecucao: 1,
    atrasadas: 1,
    percentual: 50,
  });
  expect(resumo[1].total).toBeGreaterThan(resumo[1].marcadores.length);
  expect(resumo[1].marcadores).toHaveLength(1);
  expect(resumo[1].marcadores[0]).toMatchObject({
    titulo: "Luminárias",
    localizacao_tipo: "ponto",
  });
});

test("mantém as geometrias de distância, circuito e área no resumo da planta", () => {
  const pontos = [{ x: 10, y: 20 }, { x: 30, y: 40 }, { x: 50, y: 60 }];
  const resumo = montarResumoPlantas(
    (["distancia", "circuito", "area"] as const).map((tipo) => ({
      id: tipo,
      planta_id: "p1",
      pagina: 1,
      titulo: tipo,
      status: "pendente" as const,
      aprovacao: "pendente" as const,
      localizacao_tipo: tipo,
      ponto_x: null,
      ponto_y: null,
      regiao: null,
      localizacao_detalhe: tipo === "circuito"
        ? { segmentos: [{ pontos }] }
        : { pontos },
      prazo: null,
    })),
    agora,
  );

  expect(resumo[0].marcadores).toHaveLength(3);
  expect(resumo[0].marcadores.map((marcador) => marcador.localizacao_tipo)).toEqual([
    "distancia",
    "circuito",
    "area",
  ]);
  expect(resumo[0].marcadores[1].localizacao_detalhe?.segmentos).toHaveLength(1);
});

test("usa a primeira página quando o parâmetro de página é inválido", () => {
  expect(paginaInicialPlanta("2", 4)).toBe(2);
  expect(paginaInicialPlanta("0", 4)).toBe(1);
  expect(paginaInicialPlanta("5", 4)).toBe(1);
  expect(paginaInicialPlanta("1.5", 4)).toBe(1);
  expect(paginaInicialPlanta(null, 4)).toBe(1);
});
