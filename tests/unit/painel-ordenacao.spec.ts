import { expect, test } from "@playwright/test";
import {
  agruparMarcadoresPorNome,
  agruparTarefasUrgentes,
  calcularEspacamentoCircuito,
  obterLinhasCondutoresCircuito,
  ordenarObrasCompletude,
  ordenarTarefasUrgentes,
  resumirQuantitativosPlanta,
  resumirGeometriasPlanta,
  resumirTotaisGeometriaPorSituacao,
} from "../../src/lib/painel/visualizacao";
import type { MarcadorPlanta } from "../../src/components/relatorios/miniatura-planta";

const hoje = "2026-12-02";

const tarefa = (
  id: string,
  titulo: string,
  obraId: string,
  obraNome: string,
  prazo: string | null,
  prioridade: "baixa" | "media" | "alta" | "urgente" = "media",
  status: "pendente" | "em_execucao" | "concluido" = "pendente",
  criadoEm = "2026-11-01T12:00:00.000Z",
) => ({ id, titulo, obra_id: obraId, obra_nome: obraNome, prazo, prioridade, status, criado_em: criadoEm });

test("agrupa tarefas pelo mesmo nome dentro de cada obra e prioriza atrasos mais antigos", () => {
  const grupos = agruparTarefasUrgentes([
    tarefa("1", "Luminária", "a", "Obra A", "2026-12-01", "media", "pendente", "2026-11-03T12:00:00.000Z"),
    tarefa("2", "Luminária", "a", "Obra A", "2026-11-20", "urgente", "em_execucao", "2026-11-01T12:00:00.000Z"),
    tarefa("3", "Luminária", "b", "Obra B", "2026-11-30", "media", "concluido", "2026-11-08T12:00:00.000Z"),
    tarefa("4", "Tomada", "a", "Obra A", "2026-12-04", "urgente"),
    tarefa("5", "LUMINÁRIA", "a", "Obra A", "2026-12-02", "media", "concluido", "2026-11-10T12:00:00.000Z"),
    tarefa("6", "Quadro", "a", "Obra A", "2026-12-05", "media", "concluido"),
    tarefa("7", "luminária", "b", "Obra B", "2026-12-03", "media", "pendente"),
  ], hoje);

  expect(grupos.map((grupo) => [grupo.obraId, grupo.titulo, grupo.quantidade, grupo.concluidas, grupo.emExecucao, grupo.pendentes])).toEqual([
    ["a", "Luminária", 3, 1, 1, 1],
    ["b", "Luminária", 2, 1, 0, 1],
    ["a", "Tomada", 1, 0, 0, 1],
  ]);
  expect(grupos[0].tarefas[0].id).toBe("2");
  expect(grupos[0]).toMatchObject({
    criadaMaisAntiga: "2026-11-01T12:00:00.000Z",
    criadaMaisRecente: "2026-11-10T12:00:00.000Z",
  });
});

test("permite ordenar os grupos urgentes por prazo, prioridade ou nome", () => {
  const grupos = agruparTarefasUrgentes([
    tarefa("1", "Tomada", "a", "Obra A", "2026-11-25", "alta"),
    tarefa("2", "Luminária", "a", "Obra A", "2026-11-20", "baixa"),
  ], hoje);

  expect(ordenarTarefasUrgentes(grupos, "prazo", hoje).map((grupo) => grupo.titulo)).toEqual([
    "Luminária",
    "Tomada",
  ]);
  expect(ordenarTarefasUrgentes(grupos, "prioridade", hoje).map((grupo) => grupo.titulo)).toEqual([
    "Tomada",
    "Luminária",
  ]);
  expect(ordenarTarefasUrgentes(grupos, "nome", hoje).map((grupo) => grupo.titulo)).toEqual([
    "Luminária",
    "Tomada",
  ]);
});

test("ordena obras por completude decrescente por padrão e permite outras ordens", () => {
  const obras = [
    { id: "a", nome: "Obra A", percentualTarefas: 45, tarefasAtrasadas: 0 },
    { id: "b", nome: "Obra B", percentualTarefas: 90, tarefasAtrasadas: 1 },
    { id: "c", nome: "Obra C", percentualTarefas: 45, tarefasAtrasadas: 4 },
  ];

  expect(ordenarObrasCompletude(obras).map((obra) => obra.id)).toEqual(["b", "c", "a"]);
  expect(ordenarObrasCompletude(obras, "atrasadas").map((obra) => obra.id)).toEqual(["c", "b", "a"]);
  expect(ordenarObrasCompletude(obras, "nome").map((obra) => obra.id)).toEqual(["a", "b", "c"]);
});

test("agrupa marcadores de mesmo nome e soma distância e cabos sem converter circuito em pino", () => {
  const marcadores: MarcadorPlanta[] = [
    { numero: 1, titulo: "Eletroduto", localizacao_tipo: "distancia", ponto_x: null, ponto_y: null, regiao: null, status: "pendente", aprovacao: "pendente", localizacao_detalhe: { comprimento: 12.5, pontos: [{ x: 0, y: 0 }, { x: 10, y: 0 }] } },
    { numero: 2, titulo: "Eletroduto", localizacao_tipo: "distancia", ponto_x: null, ponto_y: null, regiao: null, status: "pendente", aprovacao: "pendente", localizacao_detalhe: { comprimento: 7.5, pontos: [{ x: 0, y: 0 }, { x: 10, y: 0 }] } },
    { numero: 3, titulo: "Circuito QD-1", localizacao_tipo: "circuito", ponto_x: null, ponto_y: null, regiao: null, status: "pendente", aprovacao: "pendente", localizacao_detalhe: { segmentos: [{ pontos: [{ x: 0, y: 0 }, { x: 1, y: 0 }], comprimento: 8, distanciaCabo: 24 }, { pontos: [{ x: 1, y: 0 }, { x: 2, y: 0 }], comprimento: 4, distanciaCabo: 12 }], condutores: [{ tipo: "fase", quantidade: 2 }, { tipo: "terra", quantidade: 1 }] } },
  ];

  expect(agruparMarcadoresPorNome([...marcadores]).map((grupo) => [grupo.titulo, grupo.quantidade])).toEqual([
    ["Eletroduto", 2],
    ["Circuito QD-1", 1],
  ]);
  expect(resumirGeometriasPlanta([...marcadores])).toEqual({
    distanciaMetros: 20,
    comprimentoCircuitosMetros: 12,
    quantidadeCabos: 6,
    comprimentoCabosMetros: 36,
  });
  expect(resumirTotaisGeometriaPorSituacao([...marcadores])).toMatchObject([
    { situacao: "pendente", distanciaMetros: 20, comprimentoCircuitosMetros: 12, quantidadeCabos: 6, comprimentoCabosMetros: 36 },
  ]);
});

test("resume comprimentos de circuito e distância por condutor, cor e situação", () => {
  const marcadores: MarcadorPlanta[] = [
    {
      numero: 1,
      titulo: "Circuito QD-1",
      localizacao_tipo: "circuito",
      ponto_x: null,
      ponto_y: null,
      regiao: null,
      status: "em_execucao",
      aprovacao: "pendente",
      localizacao_detalhe: {
        segmentos: [
          { pontos: [{ x: 0, y: 0 }, { x: 6, y: 0 }], comprimento: 6, distanciaCabo: 18 },
          { pontos: [{ x: 6, y: 0 }, { x: 10, y: 0 }], comprimento: 4, distanciaCabo: 12 },
        ],
        condutores: [{ tipo: "fase", quantidade: 2 }, { tipo: "terra", quantidade: 1 }],
        corFaseR: "#123456",
        corFaseS: "#654321",
      },
    },
    {
      numero: 2,
      titulo: "Circuito QD-2",
      localizacao_tipo: "circuito",
      ponto_x: null,
      ponto_y: null,
      regiao: null,
      status: "concluido",
      aprovacao: "aprovado",
      localizacao_detalhe: {
        segmentos: [{ pontos: [{ x: 0, y: 0 }, { x: 10, y: 0 }], comprimento: 5, distanciaCabo: 15 }],
        condutores: [{ tipo: "fase", quantidade: 2 }, { tipo: "terra", quantidade: 1 }],
        corFaseR: "#123456",
        corFaseS: "#654321",
      },
    },
    {
      numero: 3,
      titulo: "Eletroduto",
      localizacao_tipo: "distancia",
      ponto_x: null,
      ponto_y: null,
      regiao: null,
      status: "pendente",
      aprovacao: "pendente",
      localizacao_detalhe: { comprimento: 12.5 },
    },
    {
      numero: 4,
      titulo: "Eletroduto",
      localizacao_tipo: "distancia",
      ponto_x: null,
      ponto_y: null,
      regiao: null,
      status: "pendente",
      aprovacao: "pendente",
      localizacao_detalhe: { comprimento: 5 },
    },
  ];

  expect(resumirQuantitativosPlanta(marcadores)).toEqual([
    { chave: "distancia:pendente", tipo: "Distância linear", cor: null, corNome: null, situacao: "pendente", quantidadeCabos: 0, comprimentoMetros: 17.5 },
    { chave: "circuito:Fase R:#123456:em_execucao", tipo: "Fase R", cor: "#123456", corNome: "#123456", situacao: "em_execucao", quantidadeCabos: 2, comprimentoMetros: 10 },
    { chave: "circuito:Fase R:#123456:aprovado", tipo: "Fase R", cor: "#123456", corNome: "#123456", situacao: "aprovado", quantidadeCabos: 1, comprimentoMetros: 5 },
    { chave: "circuito:Fase S:#654321:em_execucao", tipo: "Fase S", cor: "#654321", corNome: "#654321", situacao: "em_execucao", quantidadeCabos: 2, comprimentoMetros: 10 },
    { chave: "circuito:Fase S:#654321:aprovado", tipo: "Fase S", cor: "#654321", corNome: "#654321", situacao: "aprovado", quantidadeCabos: 1, comprimentoMetros: 5 },
    { chave: "circuito:Terra:#16A34A:em_execucao", tipo: "Terra", cor: "#16A34A", corNome: "Verde", situacao: "em_execucao", quantidadeCabos: 2, comprimentoMetros: 10 },
    { chave: "circuito:Terra:#16A34A:aprovado", tipo: "Terra", cor: "#16A34A", corNome: "Verde", situacao: "aprovado", quantidadeCabos: 1, comprimentoMetros: 5 },
  ]);
});

test("resume pinos por situação junto com distâncias e circuitos", () => {
  const marcadores: MarcadorPlanta[] = [
    { numero: 1, titulo: "Tomada", localizacao_tipo: "ponto", ponto_x: 1, ponto_y: 2, regiao: null, status: "pendente", aprovacao: "pendente" },
    { numero: 2, titulo: "Luminária", localizacao_tipo: "descida", ponto_x: 3, ponto_y: 4, regiao: null, status: "concluido", aprovacao: "aprovado" },
    { numero: 3, titulo: "Interruptor", localizacao_tipo: "ponto", ponto_x: 5, ponto_y: 6, regiao: null, status: "pendente", aprovacao: "pendente" },
    { numero: 4, titulo: "Eletroduto", localizacao_tipo: "distancia", ponto_x: null, ponto_y: null, regiao: null, status: "pendente", aprovacao: "pendente", localizacao_detalhe: { comprimento: 8 } },
  ];

  expect(resumirQuantitativosPlanta(marcadores).filter((linha) => linha.chave.startsWith("pino:")).map((linha) => [linha.situacao, linha.quantidadePinos])).toEqual([
    ["pendente", 2],
    ["aprovado", 1],
  ]);
  expect(resumirTotaisGeometriaPorSituacao(marcadores)).toMatchObject([
    { situacao: "pendente", quantidadePinos: 2, distanciaMetros: 8 },
    { situacao: "aprovado", quantidadePinos: 1 },
  ]);
});

test("expande visualmente cada condutor do circuito e não o reduz a marcador", () => {
  const linhas = obterLinhasCondutoresCircuito({
    condutores: [
      { tipo: "fase", quantidade: 3 },
      { tipo: "neutro", quantidade: 1 },
      { tipo: "terra", quantidade: 1 },
    ],
  });

  expect(linhas).toHaveLength(5);
  expect(linhas.map((linha) => linha.rotulo)).toEqual([
    "Fase R",
    "Fase S",
    "Fase T",
    "Neutro",
    "Terra",
  ]);
});

test("dimensiona a separação 2D dos condutores em proporção ao preview", () => {
  expect(calcularEspacamentoCircuito(2000, true, 5)).toEqual({
    gap: 15,
    larguraCorredor: 80,
  });
  expect(calcularEspacamentoCircuito(2000, false, 5)).toEqual({
    gap: 6,
    larguraCorredor: 40,
  });
});