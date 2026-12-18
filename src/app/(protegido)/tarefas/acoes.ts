"use server";

import { evidenciasObrigatorias } from "@/lib/execucao-tarefa";
import { isDeepStrictEqual } from "node:util";
import { pedidoTarefaIfc } from "@/features/bim/selecao-integrada";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notificarResponsavel } from "@/lib/email";
import { assinarUpload, removerArquivo, BUCKET_ANEXOS } from "@/lib/armazenamento";
import type {
  AprovacaoTarefa,
  Atualizacao,
  MomentoAnexo,
  PrioridadeTarefa,
  Json,
  StatusTarefa,
  TarefaRow,
  TipoAnexo,
  TipoLocalizacao,
} from "@/lib/supabase/database.types";

type Resultado = { erro?: string };

async function comTimeout<T>(promessa: Promise<T>, milissegundos: number): Promise<T> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      promessa,
      new Promise<never>((_, rejeitar) => {
        temporizador = setTimeout(
          () => rejeitar(new Error("Tempo limite da notificacao excedido.")),
          milissegundos,
        );
      }),
    ]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

const esquemaMedicao = z.object({
  catalogo_id: z.string().uuid("Selecione um item do catalogo valido."),
  quantidade: z.coerce.number().min(0, "A quantidade nao pode ser negativa."),
  usar_distancia: z.boolean().default(false),
  modo_quantidade: z.enum(["manual", "distancia_linear", "soma_cabos"]).optional(),
});

type ModoQuantidade = "manual" | "distancia_linear" | "soma_cabos";

function modoDaMedicao(medicao: {
  modo_quantidade?: ModoQuantidade;
  usar_distancia?: boolean;
}): ModoQuantidade {
  // Compatibilidade com o payload antigo: usar_distancia representava a soma
  // dos cabos quando essa opcao ainda era um checkbox.
  return medicao.modo_quantidade ?? (medicao.usar_distancia ? "soma_cabos" : "manual");
}

const esquemaSegmentoCircuito = z.object({
  segmentoId: z.string().trim().min(1).max(200).optional(),
  pontos: z.array(z.object({ x: z.number().finite(), y: z.number().finite() })).optional(),
  comprimento: z.number().finite().nonnegative().optional(),
  distanciaCabo: z.number().finite().nonnegative().optional(),
});

function idDeterministicoDoSegmento(pontos: Array<{ x: number; y: number }> | undefined, indice: number) {
  const texto = JSON.stringify(pontos ?? []);
  let hash = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `segmento-${(hash >>> 0).toString(16)}-${indice}`;
}

function segmentosParaMedicao(detalhe: unknown): Array<{
  segmentoId: string;
  comprimento: number | null;
  distanciaCabo: number | null;
}> {
  if (!detalhe || typeof detalhe !== "object" || Array.isArray(detalhe)) return [];
  const valor = detalhe as { segmentos?: unknown; circuito?: unknown; pontos?: unknown; comprimento?: unknown; distanciaCabo?: unknown };
  if (typeof valor.circuito !== "string") return [];
  const segmentosBrutos = Array.isArray(valor.segmentos)
    ? valor.segmentos
    : [{ pontos: valor.pontos, comprimento: valor.comprimento, distanciaCabo: valor.distanciaCabo }];
  const resultado = z.array(esquemaSegmentoCircuito).safeParse(segmentosBrutos);
  if (!resultado.success || resultado.data.length === 0) return [];
  const segmentosValidos = resultado.data.filter((segmento) => (segmento.pontos?.length ?? 0) >= 2 || segmento.comprimento != null || segmento.distanciaCabo != null);
  if (segmentosValidos.length === 0) return [];
  return segmentosValidos.map((segmento, indice) => ({
    segmentoId: segmento.segmentoId ?? idDeterministicoDoSegmento(segmento.pontos, indice),
    comprimento: segmento.comprimento ?? null,
    distanciaCabo: segmento.distanciaCabo ?? null,
  }));
}

function quantidadeDeCabos(detalhe: unknown): number | null {
  const segmentos = segmentosParaMedicao(detalhe);
  const total = segmentos.reduce((soma, segmento) => soma + (segmento.distanciaCabo ?? 0), 0);
  return total > 0 ? total : null;
}

function quantidadeDeCondutores(detalhe: Record<string, unknown>): number {
  const fases = Array.isArray(detalhe.fases) ? detalhe.fases : [];
  const condutores = Array.isArray(detalhe.condutores) ? detalhe.condutores : [];
  const totalFases = fases.reduce((soma, fase) => {
    if (!fase || typeof fase !== "object") return soma;
    const quantidade = (fase as { quantidade?: unknown }).quantidade;
    const numero = typeof quantidade === "number"
      ? quantidade
      : typeof quantidade === "string" && Number.isFinite(Number(quantidade))
        ? Number(quantidade)
        : 0;
    return soma + (numero > 0 ? numero : 0);
  }, 0);
  const totalNaoFases = condutores.reduce((soma, condutor) => {
    if (!condutor || typeof condutor !== "object") return soma;
    const valor = condutor as { tipo?: unknown; quantidade?: unknown };
    if (totalFases > 0 && valor.tipo === "fase") return soma;
    const numero = typeof valor.quantidade === "number"
      ? valor.quantidade
      : typeof valor.quantidade === "string" && Number.isFinite(Number(valor.quantidade))
        ? Number(valor.quantidade)
        : 0;
    return soma + (numero > 0 ? numero : 0);
  }, 0);
  return totalFases + totalNaoFases;
}

function adicionarSegmentoDeCabos(detalhe: unknown): unknown {
  if (!detalhe || typeof detalhe !== "object" || Array.isArray(detalhe)) return detalhe;
  const valor = detalhe as Record<string, unknown>;
  if (typeof valor.circuito !== "string") return detalhe;
  const condutores = quantidadeDeCondutores(valor);
  if (condutores <= 0) return detalhe;

  const segmentos = Array.isArray(valor.segmentos) ? valor.segmentos : [];
  if (segmentos.length > 0) {
    let alterado = false;
    const segmentosEnriquecidos = segmentos.map((segmento) => {
      if (!segmento || typeof segmento !== "object" || Array.isArray(segmento)) return segmento;
      const item = segmento as Record<string, unknown>;
      const comprimento = typeof item.comprimento === "number"
        ? item.comprimento
        : typeof item.comprimento === "string" && Number.isFinite(Number(item.comprimento))
          ? Number(item.comprimento)
          : null;
      if (comprimento === null || comprimento <= 0) return segmento;
      alterado = true;
      return { ...item, distanciaCabo: comprimento * condutores };
    });
    return alterado ? { ...valor, segmentos: segmentosEnriquecidos } : detalhe;
  }

  const comprimento = typeof valor.comprimento === "number"
    ? valor.comprimento
    : typeof valor.comprimento === "string" && Number.isFinite(Number(valor.comprimento))
      ? Number(valor.comprimento)
      : null;
  if (comprimento === null || comprimento <= 0) return detalhe;
  return {
    ...valor,
    segmentos: [{
      segmentoId: typeof valor.elemento === "string" ? valor.elemento : "descida",
      comprimento,
      distanciaCabo: comprimento * condutores,
    }],
  };
}

async function enriquecerDetalheComCabos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  levantamentoId: string | null | undefined,
  plantaId: string | null | undefined,
  pagina: number | null | undefined,
  tipoLocalizacao: string,
  detalhe: unknown,
  titulo?: string | null,
  descricao?: string | null,
  pontoTarefa?: { x?: number | null; y?: number | null },
): Promise<unknown> {
  if (!(["circuito", "descida"].includes(tipoLocalizacao))) {
    return adicionarSegmentoDeCabos(detalhe);
  }

  const detalheObjeto =
    detalhe && typeof detalhe === "object" && !Array.isArray(detalhe)
      ? (detalhe as Record<string, unknown>)
      : {};
  const detalheComSegmentosCalculados = adicionarSegmentoDeCabos(detalhe);
  if (quantidadeDeCabos(detalheComSegmentosCalculados) !== null) return detalheComSegmentosCalculados;

  let consulta = supabase.from("levantamentos").select("itens");
  if (levantamentoId) {
    consulta = consulta.eq("id", levantamentoId);
  } else if (plantaId && pagina) {
    consulta = consulta.eq("planta_id", plantaId).eq("pagina", pagina);
  } else {
    return adicionarSegmentoDeCabos(detalhe);
  }
  const { data: levantamentos } = await consulta;
  const itens = (levantamentos ?? []).flatMap((levantamento) =>
    Array.isArray(levantamento.itens) ? levantamento.itens : [],
  );
  const circuito = typeof detalheObjeto.circuito === "string"
    ? detalheObjeto.circuito.trim().toLocaleLowerCase()
    : null;
  const circuitoDoTitulo = typeof titulo === "string"
    ? titulo.match(/(?:circuito|circ\.?)[\s:_-]*([a-z0-9][a-z0-9._/-]*)/i)?.[1]?.trim().toLocaleLowerCase() ?? null
    : null;
  const circuitoFiltro = circuito ?? circuitoDoTitulo;
  const comprimentoDetalhe = typeof detalheObjeto.comprimento === "number"
    ? detalheObjeto.comprimento
    : typeof detalheObjeto.comprimento === "string" && Number.isFinite(Number(detalheObjeto.comprimento))
      ? Number(detalheObjeto.comprimento)
      : null;
  const comprimentoDescricao = typeof descricao === "string"
    ? descricao.match(/(?:trecho\s+vertical|comprimento|dist[aâ]ncia)\s*:\s*([\d.,]+)\s*m/i)?.[1]
    : undefined;
  const comprimento = comprimentoDetalhe ?? (
    comprimentoDescricao ? Number(comprimentoDescricao.replace(",", ".")) : null
  );
  const pontos = Array.isArray(detalheObjeto.pontos) ? detalheObjeto.pontos : [];
  const pontoInicial = pontos[0] ?? pontoTarefa;

  const candidatosBase = itens.filter((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const valor = item as Record<string, unknown>;
    const tipoItem = tipoLocalizacao === "descida" ? "descida_subida" : "tubulacao_cabo";
    if (valor.tipo !== tipoItem) return false;
    const meta = valor.metadadosCabo;
    const metaObjeto = meta && typeof meta === "object" && !Array.isArray(meta)
      ? (meta as Record<string, unknown>)
      : null;
    const circuitoItemBruto = metaObjeto?.circuito ?? valor.circuito;
    const circuitoItem = typeof circuitoItemBruto === "string"
      ? circuitoItemBruto.trim().toLocaleLowerCase()
      : null;
    if (circuitoFiltro !== null && circuitoItem !== circuitoFiltro) return false;
    if (circuitoFiltro === null && circuitoItem === null) return false;
    return true;
  });

  const candidatosComComprimento = comprimento === null
    ? candidatosBase
    : candidatosBase.filter((item) => {
        const valor = item as Record<string, unknown>;
        const comprimentoItem = typeof valor.comprimentoReal === "number"
          ? valor.comprimentoReal
          : typeof valor.comprimentoReal === "string" && Number.isFinite(Number(valor.comprimentoReal))
            ? Number(valor.comprimentoReal)
            : null;
        return comprimentoItem !== null && Math.abs(comprimentoItem - comprimento) <= 0.01;
      });
  const candidatosComPonto = pontoInicial && typeof pontoInicial === "object"
    ? candidatosComComprimento.filter((item) => {
        const valor = item as Record<string, unknown>;
        if (!Array.isArray(valor.pontos) || !valor.pontos[0] || typeof valor.pontos[0] !== "object") return false;
        const pontoItem = valor.pontos[0] as { x?: unknown; y?: unknown };
        const ponto = pontoInicial as { x?: unknown; y?: unknown };
        if (typeof ponto.x !== "number" || typeof ponto.y !== "number") return false;
        if (typeof pontoItem.x !== "number" || typeof pontoItem.y !== "number") return false;
        return Math.abs(ponto.x - pontoItem.x) <= 0.01 && Math.abs(ponto.y - pontoItem.y) <= 0.01;
      })
    : [];
  const candidatos = candidatosComPonto.length === 1
    ? candidatosComPonto
    : candidatosComComprimento.length === 1
      ? candidatosComComprimento
      : candidatosBase.length === 1
        ? candidatosBase
        : [];

  let itemEncontrado = candidatos.length === 1 ? candidatos[0] : undefined;
  if (!itemEncontrado && tipoLocalizacao === "descida" && circuitoFiltro) {
    const itemCircuito = itens.find((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return false;
      const valor = item as Record<string, unknown>;
      if (valor.tipo !== "tubulacao_cabo") return false;
      const meta = valor.metadadosCabo;
      if (!meta || typeof meta !== "object" || Array.isArray(meta)) return false;
      const circuitoItem = (meta as Record<string, unknown>).circuito;
      return typeof circuitoItem === "string" && circuitoItem.trim().toLocaleLowerCase() === circuitoFiltro;
    });
    itemEncontrado = itemCircuito;
  }

  if (!itemEncontrado) {
    return adicionarSegmentoDeCabos(detalhe);
  }
  const item = itemEncontrado as Record<string, unknown>;
  const meta = item.metadadosCabo;
  const metaObjeto = meta && typeof meta === "object" && !Array.isArray(meta)
    ? (meta as Record<string, unknown>)
    : {};
  const detalheEnriquecido = {
    ...detalheObjeto,
    circuito: detalheObjeto.circuito ?? item.circuito ?? metaObjeto.circuito,
    comprimento: detalheObjeto.comprimento ?? comprimento ?? item.comprimentoReal,
    condutores: detalheObjeto.condutores ?? metaObjeto.condutores,
    fases: detalheObjeto.fases ?? metaObjeto.fases,
    tipoCabo: detalheObjeto.tipoCabo ?? metaObjeto.tipoCabo,
    tipoCondutor: detalheObjeto.tipoCondutor ?? metaObjeto.tipoCondutor,
    pontos: detalheObjeto.pontos ?? item.pontos,
    elemento: detalheObjeto.elemento ?? item.nome,
  };
  return adicionarSegmentoDeCabos(detalheEnriquecido);
}

function quantidadeMedicao(
  medicao: {
    quantidade?: number;
    usar_distancia: boolean;
    modo_quantidade?: ModoQuantidade;
  },
  detalhe: unknown,
  quantidadeHerdada?: unknown,
  localizacaoTipo?: string,
): number {
  const modo = modoDaMedicao(medicao);
  if (modo === "soma_cabos") {
    if (localizacaoTipo && !["circuito", "descida"].includes(localizacaoTipo)) {
      throw new Error("A soma dos cabos só pode ser usada em circuitos ou descidas.");
    }
    const distanciaCabos = quantidadeDeCabos(detalhe);
    if (distanciaCabos === null) throw new Error("A localização não possui uma quantidade de cabos válida.");
    return distanciaCabos;
  }
  if (modo === "distancia_linear") {
    if (localizacaoTipo && localizacaoTipo !== "distancia") {
      throw new Error("A distância linear só pode ser usada em tarefas de distância.");
    }
    const objeto = detalhe && typeof detalhe === "object" && !Array.isArray(detalhe)
      ? detalhe as Record<string, unknown>
      : {};
    const comprimento = typeof objeto.comprimento === "number"
      ? objeto.comprimento
      : typeof objeto.comprimento === "string" && Number.isFinite(Number(objeto.comprimento))
        ? Number(objeto.comprimento)
        : null;
    if (comprimento === null || !Number.isFinite(comprimento) || comprimento <= 0) {
      throw new Error("A localização não possui uma distância linear válida.");
    }
    return comprimento;
  }
  const quantidade = medicao.quantidade ?? 0;
  return quantidade > 0
    ? quantidade
    : typeof quantidadeHerdada === "number" && quantidadeHerdada > 0
      ? quantidadeHerdada
      : quantidade || 1;
}

function erroQuantidadeDeCabos(
  medicoes: Array<{ usar_distancia: boolean; modo_quantidade?: ModoQuantidade }>,
  detalhes: unknown[],
  tipos?: string[],
): string | null {
  if (!medicoes.some((medicao) => modoDaMedicao(medicao) !== "manual")) return null;
  for (const [indice, detalhe] of detalhes.entries()) {
    const tipo = tipos?.[indice];
    for (const medicao of medicoes) {
      const modo = modoDaMedicao(medicao);
      if (modo === "soma_cabos" && tipo && !["circuito", "descida"].includes(tipo)) {
        return "A soma dos cabos só pode ser usada em tarefas de circuito ou descida.";
      }
      if (modo === "distancia_linear" && tipo && tipo !== "distancia") {
        return "A distância linear só pode ser usada em tarefas de distância.";
      }
      try {
        quantidadeMedicao(medicao, adicionarSegmentoDeCabos(detalhe), undefined, tipo);
      } catch (erro) {
        return erro instanceof Error ? erro.message : "A localização não possui uma quantidade calculável válida.";
      }
    }
  }
  return null;
}

const esquemaLocalizacao = z
  .object({
    localizacao_tipo: z.enum(["nenhuma", "ponto", "regiao", "distancia", "circuito", "area", "descida"]),
    planta_id: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.string().uuid().nullable().optional()
    ),
    pagina: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.coerce.number().int().positive().nullable().optional()
    ),
    ponto_x: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.coerce.number().nullable().optional()
    ),
    ponto_y: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.coerce.number().nullable().optional()
    ),
    regiao: z.preprocess(
      (val) => {
        if (val === "" || val == null) return undefined;
        if (typeof val === "string") {
          try {
            return JSON.parse(val);
          } catch {
            return val;
          }
        }
        return val;
      },
      z
        .object({
          vertices: z
            .array(z.object({ x: z.number(), y: z.number() }))
            .min(3, "A regiao precisa de pelo menos 3 vertices."),
        })
        .nullable()
        .optional()
    ),
    localizacao_detalhe: z.preprocess(
      (val) => {
        if (val === "" || val == null) return undefined;
        if (typeof val === "string") {
          try {
            return JSON.parse(val);
          } catch {
            return val;
          }
        }
        return val;
      },
      z.any().nullable().optional()
    ),
    levantamento_id: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.string().uuid().nullable().optional()
    ),
  })
  .superRefine((dados, ctx) => {
    // Satisfaz as CHECK constraints do banco: ponto exige x/y, regiao exige
    // vertices, e qualquer localizacao exige planta + pagina.
    if (dados.localizacao_tipo === "ponto") {
      if (dados.ponto_x == null || dados.ponto_y == null) {
        ctx.addIssue({
          code: "custom",
          message: "Localizacao por ponto exige coordenadas x e y.",
        });
      }
    }
    if (dados.localizacao_tipo === "regiao" && !dados.regiao) {
      ctx.addIssue({
        code: "custom",
        message: "Localizacao por regiao exige os vertices da area.",
      });
    }
    if (
      ["distancia", "circuito", "area", "descida"].includes(dados.localizacao_tipo) &&
      !dados.localizacao_detalhe
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Localizacao de levantamento exige detalhes geometricos.",
      });
    }
    if (
      dados.localizacao_tipo !== "nenhuma" &&
      (!dados.planta_id || !dados.pagina)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Localizacao exige uma planta e o numero da pagina.",
      });
    }
  });

const esquemaTarefa = z.object({
  titulo: z.string().trim().min(1, "Informe o titulo da tarefa.").max(200),
  descricao: z.string().trim().max(4000).optional().or(z.literal("")),
  obra_id: z.string().uuid("Selecione uma obra valida."),
  responsavel_id: z.string().uuid().nullable().optional().or(z.literal("")),
  executor_id: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().uuid().nullable().optional()
  ),
  supervisor_id: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().uuid().nullable().optional()
  ),
  status: z.enum(["pendente", "em_execucao", "concluido"]),
  prioridade: z.enum(["baixa", "media", "alta", "urgente"]),
  tag_id: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().uuid().nullable().optional()
  ),
  prazo: z.string().optional().or(z.literal("")),
  data_planejada: z.string().optional().or(z.literal("")),
  data_inicio: z.string().optional().or(z.literal("")),
  data_fim: z.string().optional().or(z.literal("")),
  exige_foto: z.boolean().optional(),
  exige_video: z.boolean().optional(),
  exige_arquivo: z.boolean().optional(),
  medicoes: z.array(esquemaMedicao).optional(),
  ...esquemaLocalizacao.shape,
}).superRefine((dados, ctx) => {
  if (dados.prazo && dados.data_planejada) {
    if (dados.data_planejada > dados.prazo) {
      ctx.addIssue({
        code: "custom",
        message: "A data planejada de inicio nao pode ser posterior ao prazo.",
        path: ["data_planejada"],
      });
    }
  }
  if (dados.data_inicio && dados.data_fim && dados.data_inicio > dados.data_fim) {
    ctx.addIssue({
      code: "custom",
      message: "A data de inicio nao pode ser posterior a data de fim.",
      path: ["data_inicio"],
    });
  }
});

type DadosTarefa = z.infer<typeof esquemaTarefa>;

async function usuarioAtual() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ?? null;
}

async function papelDoUsuario(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("perfis")
    .select("papel")
    .eq("id", userId)
    .single();
  return data?.papel ?? null;
}

function eGestor(papel: string | null) {
  return papel === "admin" || papel === "gestor";
}

async function carregarTarefaComPermissao(tarefaId: string) {
  const supabase = await createClient();
  const user = await usuarioAtual();
  if (!user) return { tarefa: null as TarefaRow | null, podeEscrever: false };

  const { data } = await supabase
    .from("tarefas")
    .select("*")
    .eq("id", tarefaId)
    .single();

  const tarefa = data as TarefaRow | null;
  if (!tarefa) return { tarefa: null, podeEscrever: false };

  const papel = await papelDoUsuario(user.id);
  const podeEscrever = eGestor(papel) || tarefa.responsavel_id === user.id;
  return { tarefa, podeEscrever };
}

function normalizar(dados: DadosTarefa) {
  const localizacao = dados.localizacao_tipo;
  return {
    titulo: dados.titulo,
    descricao: dados.descricao || null,
    obra_id: dados.obra_id,
    responsavel_id: dados.responsavel_id || null,
    executor_id: dados.executor_id || null,
    supervisor_id: dados.supervisor_id || null,
    status: dados.status as StatusTarefa,
    prioridade: dados.prioridade as PrioridadeTarefa,
    tag_id: dados.tag_id || null,
    prazo: dados.prazo || null,
    data_planejada: dados.data_planejada || null,
    data_inicio: dados.data_inicio || null,
    data_fim: dados.data_fim || null,
    exige_foto: dados.exige_foto ?? false,
    exige_video: dados.exige_video ?? false,
    exige_arquivo: dados.exige_arquivo ?? false,
    localizacao_tipo: localizacao as TipoLocalizacao,
    planta_id: localizacao === "nenhuma" ? null : (dados.planta_id ?? null),
    pagina: localizacao === "nenhuma" ? null : (dados.pagina ?? null),
    ponto_x:
      localizacao === "ponto" || localizacao === "descida"
        ? (dados.ponto_x ?? null)
        : null,
    ponto_y:
      localizacao === "ponto" || localizacao === "descida"
        ? (dados.ponto_y ?? null)
        : null,
    regiao: localizacao === "regiao" ? dados.regiao : null,
    levantamento_id: dados.levantamento_id || null,
    localizacao_detalhe: ["distancia", "circuito", "area", "descida"].includes(
      localizacao,
    )
      ? dados.localizacao_detalhe
      : null,
  };
}

async function validarExecutorDaObra(
  executorId: string | null | undefined,
  obraId: string,
): Promise<string | null> {
  if (!executorId) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("executores")
    .select("id")
    .eq("id", executorId)
    .eq("obra_id", obraId)
    .single();
  if (!data) {
    return "O executor selecionado nao pertence a obra da tarefa.";
  }
  return null;
}

type DadosNotificacao = {
  titulo: string;
  descricao?: string | null;
  obra_id: string;
  prazo?: string | null;
  prioridade: PrioridadeTarefa;
};

async function enviarNotificacao(
  tarefaId: string,
  responsavelId: string,
  dados: DadosNotificacao,
) {
  const supabase = await createClient();
  const [{ data: perfil }, { data: obra }] = await Promise.all([
    supabase.from("perfis").select("nome, email").eq("id", responsavelId).single(),
    supabase.from("obras").select("nome").eq("id", dados.obra_id).single(),
  ]);

  if (!perfil || !obra) return;

  // Nunca deixa uma falha de e-mail derrubar a criacao da tarefa.
  try {
    await notificarResponsavel({
      para: perfil.email,
      nomeResponsavel: perfil.nome,
      tarefaId,
      titulo: dados.titulo,
      descricao: dados.descricao || null,
      obra: obra.nome,
      prazo: dados.prazo || null,
      prioridade: dados.prioridade as PrioridadeTarefa,
    });
  } catch (erro) {
    console.error("[tarefas] falha ao notificar responsavel:", erro);
  }
}

export async function criarTarefa(
  _estadoAnterior: Resultado,
  formData: FormData,
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Voce nao tem permissao para criar tarefas." };
  }

  const medicoesRaw = formData.get("medicoes");
  let medicoes: { catalogo_id: string; quantidade: number; usar_distancia?: boolean; modo_quantidade?: ModoQuantidade }[] = [];
  if (medicoesRaw) {
    try {
      const parsed = JSON.parse(String(medicoesRaw));
      const resultado = z.array(esquemaMedicao).safeParse(parsed);
      if (!resultado.success) return { erro: "As medições informadas são inválidas." };
      medicoes = resultado.data;
    } catch {
      return { erro: "As medições informadas são inválidas." };
    }
  }

  const bruto = {
    titulo: formData.get("titulo"),
    descricao: formData.get("descricao"),
    obra_id: formData.get("obra_id"),
    responsavel_id: formData.get("responsavel_id"),
    executor_id: formData.get("executor_id"),
    supervisor_id: formData.get("supervisor_id"),
    status: formData.get("status"),
    prioridade: formData.get("prioridade"),
    tag_id: formData.get("tag_id"),
    prazo: formData.get("prazo"),
    data_planejada: formData.get("data_planejada"),
    data_inicio: formData.get("data_inicio"),
    data_fim: formData.get("data_fim"),
    exige_foto: formData.get("exige_foto") === "on",
    exige_video: formData.get("exige_video") === "on",
    exige_arquivo: formData.get("exige_arquivo") === "on",
    localizacao_tipo: formData.get("localizacao_tipo"),
    planta_id: formData.get("planta_id"),
    pagina: formData.get("pagina"),
    ponto_x: formData.get("ponto_x"),
    ponto_y: formData.get("ponto_y"),
    regiao: formData.get("regiao"),
    levantamento_id: formData.get("levantamento_id"),
    localizacao_detalhe: formData.get("localizacao_detalhe"),
    medicoes,
  };

  const resultado = esquemaTarefa.safeParse(bruto);
  if (!resultado.success) {
    return { erro: resultado.error.issues[0]?.message ?? "Dados invalidos." };
  }

  const supabase = await createClient();
  const erroExecutor = await validarExecutorDaObra(
    resultado.data.executor_id,
    resultado.data.obra_id,
  );
  if (erroExecutor) return { erro: erroExecutor };

  const detalheComCabos = await enriquecerDetalheComCabos(
    supabase,
    resultado.data.levantamento_id,
    resultado.data.planta_id,
    resultado.data.pagina,
    resultado.data.localizacao_tipo,
    resultado.data.localizacao_detalhe,
    resultado.data.titulo,
    resultado.data.descricao,
    { x: resultado.data.ponto_x, y: resultado.data.ponto_y },
  );
  const erroCabos = erroQuantidadeDeCabos(
    resultado.data.medicoes ?? [],
    [detalheComCabos],
    [resultado.data.localizacao_tipo],
  );
  if (erroCabos) return { erro: erroCabos };

  const dadosTarefa = {
    ...normalizar(resultado.data),
    localizacao_detalhe: detalheComCabos as Json,
  };
  const { data, error } = await supabase
    .from("tarefas")
    .insert({ ...dadosTarefa, criado_por: user.id })
    .select("id")
    .single();

  if (error || !data) {
    return { erro: "Nao foi possivel criar a tarefa. Tente novamente." };
  }

  // Inserir medicoes se houver
  if (resultado.data.medicoes && resultado.data.medicoes.length > 0) {
    const medicoesInsert = resultado.data.medicoes.map((m) => ({
      tarefa_id: data.id,
      catalogo_id: m.catalogo_id,
       quantidade: quantidadeMedicao(m, detalheComCabos, undefined, resultado.data.localizacao_tipo),
      segmentos_circuito: segmentosParaMedicao(adicionarSegmentoDeCabos(detalheComCabos)),
      criado_por: user.id,
    }));

    const { error: erroMedicoes } = await supabase
      .from("tarefa_medicoes")
      .insert(medicoesInsert);

    if (erroMedicoes) {
      console.error("[tarefas] falha ao inserir medicoes:", erroMedicoes);
      // Nao derruba a criacao da tarefa, apenas loga o erro
    }
  }

  if (resultado.data.responsavel_id) {
    await enviarNotificacao(data.id, resultado.data.responsavel_id, resultado.data);
  }

  revalidatePath("/tarefas");
  revalidatePath("/painel");
  redirect(`/tarefas/${data.id}`);
}

const esquemaLocalizacaoLote = z
  .object({
    localizacao_tipo: z.enum([
      "ponto",
      "regiao",
      "distancia",
      "circuito",
      "area",
      "descida",
      "nenhuma",
    ]),
    planta_id: z.string().uuid(),
    pagina: z.coerce.number().int().positive(),
    ponto_x: z.coerce.number().nullable().optional(),
    ponto_y: z.coerce.number().nullable().optional(),
    regiao: z
      .object({
        vertices: z
          .array(z.object({ x: z.number(), y: z.number() }))
          .min(3, "A regiao precisa de pelo menos 3 vertices."),
      })
      .nullable()
      .optional(),
    localizacao_detalhe: z.record(z.string(), z.any()).nullable().optional(),
    levantamento_id: z.string().uuid().nullable().optional(),
    descricao_especifica: z.string().nullable().optional(),
    comprimento: z.coerce.number().nullable().optional(),
    area: z.coerce.number().nullable().optional(),
    quantidade: z.coerce.number().nullable().optional(),
    titulo_sugerido: z.string().trim().max(200).optional(),
  })
  .superRefine((dados, ctx) => {
    if (dados.localizacao_tipo === "ponto") {
      if (dados.ponto_x == null || dados.ponto_y == null) {
        ctx.addIssue({
          code: "custom",
          message: "Localizacao por ponto exige coordenadas x e y.",
        });
      }
    }
    if (dados.localizacao_tipo === "regiao" && !dados.regiao) {
      ctx.addIssue({
        code: "custom",
        message: "Localizacao por regiao exige os vertices da area.",
      });
    }
  });

const esquemaCriarLote = z
  .object({
    titulo: z.string().trim().min(1, "Informe o titulo da tarefa.").max(200),
    descricao: z.string().trim().max(4000).optional().or(z.literal("")),
    obra_id: z.string().uuid("Selecione uma obra valida."),
    responsavel_id: z.string().uuid().nullable().optional().or(z.literal("")),
    executor_id: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.string().uuid().nullable().optional()
    ),
    supervisor_id: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.string().uuid().nullable().optional()
    ),
    status: z.enum(["pendente", "em_execucao", "concluido"]),
    prioridade: z.enum(["baixa", "media", "alta", "urgente"]),
    tag_id: z.preprocess(
      (val) => (val === "" ? undefined : val),
      z.string().uuid().nullable().optional()
    ),
    prazo: z.string().optional().or(z.literal("")),
    data_planejada: z.string().optional().or(z.literal("")),
    data_inicio: z.string().optional().or(z.literal("")),
    data_fim: z.string().optional().or(z.literal("")),
    exige_foto: z.boolean().optional(),
    exige_video: z.boolean().optional(),
    exige_arquivo: z.boolean().optional(),
    usar_titulos_originais: z.boolean().optional(),
    lote_id: z.string().uuid().optional(),
    localizacoes: z.preprocess(
      (val) => {
        if (typeof val === "string") {
          try {
            return JSON.parse(val);
          } catch {
            return val;
          }
        }
        return val;
      },
      z
        .array(esquemaLocalizacaoLote)
        .min(1, "Adicione pelo menos uma localizacao na planta.")
    ),
    medicoes: z.array(esquemaMedicao).optional(),
  })
  .superRefine((dados, ctx) => {
    if (dados.prazo && dados.data_planejada) {
      if (dados.data_planejada > dados.prazo) {
        ctx.addIssue({
          code: "custom",
          message: "A data planejada de inicio nao pode ser posterior ao prazo.",
          path: ["data_planejada"],
        });
      }
    }
    if (dados.data_inicio && dados.data_fim && dados.data_inicio > dados.data_fim) {
      ctx.addIssue({
        code: "custom",
        message: "A data de inicio nao pode ser posterior a data de fim.",
        path: ["data_inicio"],
      });
    }
  });

export async function criarTarefasEmLote(
  _estadoAnterior: Resultado,
  formData: FormData,
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Voce nao tem permissao para criar tarefas." };
  }

  const medicoesRaw = formData.get("medicoes");
  let medicoes: { catalogo_id: string; quantidade: number; usar_distancia?: boolean; modo_quantidade?: ModoQuantidade }[] = [];
  if (medicoesRaw) {
    try {
      const parsed = JSON.parse(String(medicoesRaw));
      const resultado = z.array(esquemaMedicao).safeParse(parsed);
      if (!resultado.success) return { erro: "As medições informadas são inválidas." };
      medicoes = resultado.data;
    } catch {
      return { erro: "As medições informadas são inválidas." };
    }
  }

  const bruto = {
    titulo: formData.get("titulo"),
    descricao: formData.get("descricao"),
    obra_id: formData.get("obra_id"),
    responsavel_id: formData.get("responsavel_id"),
    executor_id: formData.get("executor_id"),
    supervisor_id: formData.get("supervisor_id"),
    status: formData.get("status"),
    prioridade: formData.get("prioridade"),
    tag_id: formData.get("tag_id"),
    prazo: formData.get("prazo"),
    data_planejada: formData.get("data_planejada"),
    data_inicio: formData.get("data_inicio"),
    data_fim: formData.get("data_fim"),
    exige_foto: formData.get("exige_foto") === "on",
    exige_video: formData.get("exige_video") === "on",
    exige_arquivo: formData.get("exige_arquivo") === "on",
    usar_titulos_originais: formData.get("usar_titulos_originais") === "on",
    lote_id: formData.get("lote_id"),
    localizacoes: formData.get("localizacoes"),
    medicoes,
  };

  const resultado = esquemaCriarLote.safeParse(bruto);
  if (!resultado.success) {
    return { erro: resultado.error.issues[0]?.message ?? "Dados invalidos." };
  }

  const supabase = await createClient();
  const erroExecutor = await validarExecutorDaObra(
    resultado.data.executor_id,
    resultado.data.obra_id,
  );
  if (erroExecutor) return { erro: erroExecutor };

  const dados = resultado.data;
  const detalhesComCabos = await Promise.all(
    dados.localizacoes.map((localizacao) =>
      enriquecerDetalheComCabos(
        supabase,
        localizacao.levantamento_id,
        localizacao.planta_id,
        localizacao.pagina,
        localizacao.localizacao_tipo,
        localizacao.localizacao_detalhe,
        localizacao.titulo_sugerido ?? dados.titulo,
        localizacao.descricao_especifica ?? dados.descricao,
        { x: localizacao.ponto_x, y: localizacao.ponto_y },
      ),
    ),
  );
  const erroCabos = erroQuantidadeDeCabos(
    resultado.data.medicoes ?? [],
    detalhesComCabos,
    dados.localizacoes.map((localizacao) => localizacao.localizacao_tipo),
  );
  if (erroCabos) return { erro: erroCabos };

    const linhas = dados.localizacoes.map((localizacao, idx) => {
    let descFinal = dados.descricao || null;
    const descEsp = localizacao.descricao_especifica;
    if (descEsp) {
      descFinal = dados.descricao
        ? `${dados.descricao}\n\n${descEsp}`
        : descEsp;
    }

    return {
      titulo: dados.usar_titulos_originais
        ? (localizacao.titulo_sugerido || dados.titulo)
        : dados.titulo,
      descricao: descFinal,
      obra_id: dados.obra_id,
      responsavel_id: dados.responsavel_id || null,
      executor_id: dados.executor_id || null,
      supervisor_id: dados.supervisor_id || null,
      status: dados.status as StatusTarefa,
      prioridade: dados.prioridade as PrioridadeTarefa,
      tag_id: dados.tag_id || null,
      prazo: dados.prazo || null,
      data_planejada: dados.data_planejada || null,
      data_inicio: dados.data_inicio || null,
      data_fim: dados.data_fim || null,
      exige_foto: dados.exige_foto ?? false,
      exige_video: dados.exige_video ?? false,
      exige_arquivo: dados.exige_arquivo ?? false,
      localizacao_tipo: localizacao.localizacao_tipo as TipoLocalizacao,
      planta_id: localizacao.planta_id,
      pagina: localizacao.pagina,
      ponto_x: localizacao.ponto_x ?? null,
      ponto_y: localizacao.ponto_y ?? null,
      regiao:
        localizacao.localizacao_tipo === "regiao"
          ? (localizacao.regiao ?? null)
          : null,
       localizacao_detalhe: (detalhesComCabos[idx] ?? localizacao.localizacao_detalhe ?? null) as Json | null,
      levantamento_id: localizacao.levantamento_id ?? null,
      criado_por: user.id,
    };
  });

  const { data, error } = await supabase
    .from("tarefas")
    .insert(linhas)
    .select("id, responsavel_id");

  if (error || !data) {
    return {
      erro: "Nao foi possivel criar as tarefas. Tente novamente.",
    };
  }

  // Inserir medicoes em lote para todas as tarefas criadas.
  if (resultado.data.medicoes && resultado.data.medicoes.length > 0) {
    const medicoesInsert = data.flatMap((tarefa, idx) => {
      const loc = dados.localizacoes[idx];
      const detalheComCabos = detalhesComCabos[idx];
      const quantHerdada =
        loc?.localizacao_detalhe?.comprimento ??
        loc?.localizacao_detalhe?.area ??
        loc?.localizacao_detalhe?.quantidade ??
        loc?.comprimento ??
        loc?.area ??
        loc?.quantidade;

      return resultado.data.medicoes!.map((m) => ({
        tarefa_id: tarefa.id,
        catalogo_id: m.catalogo_id,
         quantidade: quantidadeMedicao(
           m,
           detalheComCabos,
           quantHerdada,
           loc?.localizacao_tipo,
         ),
        segmentos_circuito: segmentosParaMedicao(adicionarSegmentoDeCabos(detalheComCabos)),
        criado_por: user.id,
      }));
    });

    const { error: erroMedicoes } = await supabase
      .from("tarefa_medicoes")
      .insert(medicoesInsert);

    if (erroMedicoes) {
      console.error("[tarefas] falha ao inserir medicoes em lote:", erroMedicoes);
      // Nao derruba a criacao das tarefas, apenas loga o erro
    }
  }

  const primeiros = new Map<string, string>();
  for (const linha of data) {
    if (linha.responsavel_id && !primeiros.has(linha.responsavel_id)) {
      primeiros.set(linha.responsavel_id, linha.id);
    }
  }

  // Notifica cada responsavel apenas uma vez, usando a primeira tarefa do lote.
  for (const [responsavelId, tarefaId] of primeiros) {
    try {
      await comTimeout(
        enviarNotificacao(tarefaId, responsavelId, {
          titulo: dados.titulo,
          descricao: dados.descricao,
          obra_id: dados.obra_id,
          prazo: dados.prazo,
          prioridade: dados.prioridade as PrioridadeTarefa,
        }),
        5_000,
      );
    } catch (erro) {
      console.error("[tarefas] falha ao notificar responsavel:", erro);
    }
  }

  const obraId = dados.obra_id;
  const plantaId = dados.localizacoes[0]?.planta_id;

  // Consome o rascunho do lote apos criar as tarefas.
  if (dados.lote_id) {
    await supabase
      .from("lote_rascunhos")
      .delete()
      .eq("id", dados.lote_id)
      .eq("criado_por", user.id);
  }

  revalidatePath("/tarefas");
  revalidatePath("/painel");
  if (plantaId) revalidatePath(`/obras/${obraId}/plantas/${plantaId}`);
  redirect(`/obras/${obraId}/plantas/${plantaId}`);
}

const esquemaAssociar = z.object({
  localizacao_tipo: z.enum(["ponto", "regiao"]),
  planta_id: z.string().uuid(),
  pagina: z.coerce.number().int().positive(),
  ponto_x: z.coerce.number().nullable().optional(),
  ponto_y: z.coerce.number().nullable().optional(),
  regiao: z
    .object({
      vertices: z
        .array(z.object({ x: z.number(), y: z.number() }))
        .min(3, "A regiao precisa de pelo menos 3 vertices."),
    })
    .nullable()
    .optional(),
});

export async function associarLocalizacao(
  tarefaId: string,
  dados: z.infer<typeof esquemaAssociar>,
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const { tarefa, podeEscrever } = await carregarTarefaComPermissao(tarefaId);
  if (!tarefa) return { erro: "Tarefa nao encontrada." };
  if (!podeEscrever) {
    return { erro: "Voce nao tem permissao para editar a localizacao desta tarefa." };
  }

  const resultado = esquemaAssociar.safeParse(dados);
  if (!resultado.success) {
    return { erro: resultado.error.issues[0]?.message ?? "Localizacao invalida." };
  }

  const { localizacao_tipo, planta_id, pagina, ponto_x, ponto_y, regiao } =
    resultado.data;

  const supabase = await createClient();

  const { data: planta } = await supabase
    .from("plantas")
    .select("obra_id")
    .eq("id", planta_id)
    .maybeSingle();
  if (!planta) {
    return { erro: "Planta nao encontrada." };
  }

  if (tarefa.obra_id !== planta.obra_id) {
    return {
      erro: "Tarefa e planta precisam pertencer a mesma obra.",
    };
  }

  const atualizacao =
    localizacao_tipo === "ponto"
      ? {
          localizacao_tipo: "ponto" as const,
          planta_id,
          pagina,
          ponto_x: ponto_x ?? null,
          ponto_y: ponto_y ?? null,
          regiao: null,
        }
      : {
          localizacao_tipo: "regiao" as const,
          planta_id,
          pagina,
          ponto_x: null,
          ponto_y: null,
          regiao: regiao ?? null,
        };

  const { error } = await supabase.from("tarefas").update(atualizacao).eq("id", tarefaId);

  if (error) {
    return { erro: "Nao foi possivel salvar a localizacao. Tente novamente." };
  }

  revalidatePath("/tarefas");
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath("/painel");
  if (tarefa.obra_id) {
    revalidatePath(`/obras/${tarefa.obra_id}`);
    revalidatePath(`/obras/${tarefa.obra_id}/plantas/${planta_id}`);
  }
  return {};
}

export async function atualizarTarefasEmLote(
  ids: string[],
  formData: FormData,
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const idsValidados = z.array(z.string().uuid()).safeParse([...new Set(ids)]);
  if (!idsValidados.success || idsValidados.data.length === 0) {
    return { erro: "Nenhuma tarefa selecionada." };
  }
  const idsUnicos = idsValidados.data;

  const papel = await papelDoUsuario(user.id);
  const gestor = eGestor(papel);

  let idsPermitidos = idsUnicos;
  if (!gestor) {
    // Colaborador so pode editar suas proprias tarefas
    const supabase = await createClient();
    const { data } = await supabase
      .from("tarefas")
      .select("id")
      .in("id", idsUnicos)
      .eq("responsavel_id", user.id);
    idsPermitidos = (data ?? []).map((t) => t.id);
    
    if (idsPermitidos.length === 0) {
      return { erro: "Voce nao tem permissao para editar as tarefas selecionadas." };
    }
  }

  const updates: Atualizacao<"tarefas"> = {};
  
  const titulo = formData.get("titulo");
  if (titulo && String(titulo).trim()) updates.titulo = String(titulo).trim();
  
  const status = formData.get("status") ? (String(formData.get("status")) as StatusTarefa) : null;
  if (status) {
    updates.status = status;
    if (status !== "concluido") {
      updates.aprovacao = "pendente";
      updates.avaliado_por = null;
      updates.avaliado_em = null;
      updates.motivo_reprovacao = null;
    }
  }
  
  const prioridade = formData.get("prioridade")
    ? (String(formData.get("prioridade")) as PrioridadeTarefa)
    : null;
  if (prioridade) updates.prioridade = prioridade;
  
  const responsavel_id = formData.get("responsavel_id") ? String(formData.get("responsavel_id")) : null;
  if (responsavel_id) updates.responsavel_id = responsavel_id === "remover" ? null : responsavel_id;
  
  const executor_id = formData.get("executor_id") ? String(formData.get("executor_id")) : null;
  if (executor_id) updates.executor_id = executor_id === "remover" ? null : executor_id;
  
  const supervisor_id = formData.get("supervisor_id") ? String(formData.get("supervisor_id")) : null;
  if (supervisor_id) updates.supervisor_id = supervisor_id === "remover" ? null : supervisor_id;
  
  const tag_id = formData.get("tag_id") ? String(formData.get("tag_id")) : null;
  if (tag_id) updates.tag_id = tag_id === "remover" ? null : tag_id;
  
  const prazo = formData.get("prazo") ? String(formData.get("prazo")) : null;
  if (prazo) updates.prazo = prazo;
  
  const data_planejada = formData.get("data_planejada") ? String(formData.get("data_planejada")) : null;
  if (data_planejada) updates.data_planejada = data_planejada;

  const data_inicio = formData.get("data_inicio") ? String(formData.get("data_inicio")) : null;
  if (data_inicio) updates.data_inicio = data_inicio;

  const data_fim = formData.get("data_fim") ? String(formData.get("data_fim")) : null;
  if (data_fim) updates.data_fim = data_fim;

  const exige_foto = formData.get("exige_foto");
  if (exige_foto === "true" || exige_foto === "false") {
    updates.exige_foto = exige_foto === "true";
  }

  const exige_video = formData.get("exige_video");
  if (exige_video === "true" || exige_video === "false") {
    updates.exige_video = exige_video === "true";
  }

  const exige_arquivo = formData.get("exige_arquivo");
  if (exige_arquivo === "true" || exige_arquivo === "false") {
    updates.exige_arquivo = exige_arquivo === "true";
  }

  const medicoesRaw = formData.get("medicoes");
  let medicoes: { catalogo_id: string; quantidade: number; usar_distancia?: boolean; modo_quantidade?: ModoQuantidade }[] = [];
  if (medicoesRaw) {
    try {
      const parsed = JSON.parse(String(medicoesRaw));
      const resultado = z.array(esquemaMedicao).safeParse(parsed);
      if (!resultado.success) return { erro: "As medições informadas são inválidas." };
      medicoes = resultado.data;
    } catch {
      return { erro: "As medições informadas são inválidas." };
    }
  }

  if (Object.keys(updates).length === 0 && medicoes.length === 0) {
    return { erro: "Nenhuma alteracao informada." };
  }

  const supabaseAdmin = await createAdminClient();
  const { data: tarefasExistentes, error: erroTarefasExistentes } = await supabaseAdmin
    .from("tarefas")
    .select("id, titulo, descricao, obra_id, localizacao_tipo, localizacao_detalhe, levantamento_id, planta_id, pagina, ponto_x, ponto_y")
    .in("id", idsPermitidos);

  if (erroTarefasExistentes || !tarefasExistentes || tarefasExistentes.length !== idsPermitidos.length) {
    return { erro: "Uma ou mais tarefas selecionadas nao existem." };
  }

  const obrasDasTarefas = new Set(tarefasExistentes.map((tarefa) => tarefa.obra_id));
  const localizacoesPorTarefa = new Map(
    tarefasExistentes.map((tarefa) => [tarefa.id, tarefa]),
  );
  const detalhesComCabosPorTarefa = new Map<string, unknown>();
  const tarefasDistancia = new Map<string, number>();
  const modosCalculados = medicoes
    .map(modoDaMedicao)
    .filter((modo) => modo !== "manual");
  if (modosCalculados.length > 0) {
    for (const tarefa of tarefasExistentes) {
      const modosIncompativeis = medicoes
        .map(modoDaMedicao)
        .filter((modo) =>
          (modo === "distancia_linear" && tarefa.localizacao_tipo !== "distancia") ||
          (modo === "soma_cabos" && !["circuito", "descida"].includes(tarefa.localizacao_tipo)),
        );
      if (modosIncompativeis.includes("distancia_linear")) {
        return { erro: `A distância linear só pode ser usada em tarefas de distância. Tarefa incompatível: ${tarefa.titulo}.` };
      }
      if (modosIncompativeis.includes("soma_cabos")) {
        return { erro: `A soma dos cabos só pode ser usada em circuitos ou descidas. Tarefa incompatível: ${tarefa.titulo}.` };
      }

      const detalhe = tarefa.localizacao_detalhe;
      const detalheComSegmento = await enriquecerDetalheComCabos(
        supabaseAdmin,
        tarefa.levantamento_id,
        tarefa.planta_id,
        tarefa.pagina,
        tarefa.localizacao_tipo,
        detalhe,
        tarefa.titulo,
        tarefa.descricao,
        { x: tarefa.ponto_x, y: tarefa.ponto_y },
      );
      detalhesComCabosPorTarefa.set(tarefa.id, detalheComSegmento);
      const detalheObjeto = detalheComSegmento && typeof detalheComSegmento === "object" && !Array.isArray(detalheComSegmento)
        ? detalheComSegmento as Record<string, unknown>
        : {};
      const distanciaLinear = typeof detalheObjeto.comprimento === "number"
        ? detalheObjeto.comprimento
        : typeof detalheObjeto.comprimento === "string" && Number.isFinite(Number(detalheObjeto.comprimento))
          ? Number(detalheObjeto.comprimento)
          : null;
      const somaCabos = quantidadeDeCabos(detalheComSegmento);
      if (modosCalculados.includes("distancia_linear") && tarefa.localizacao_tipo === "distancia") {
        if (distanciaLinear === null || !Number.isFinite(distanciaLinear) || distanciaLinear <= 0) {
          return { erro: `A tarefa "${tarefa.titulo}" (${tarefa.id.slice(0, 8)}) não possui uma distância linear válida.` };
        }
        tarefasDistancia.set(tarefa.id, distanciaLinear);
      }
      if (modosCalculados.includes("soma_cabos") && ["circuito", "descida"].includes(tarefa.localizacao_tipo)) {
        if (somaCabos === null || !Number.isFinite(somaCabos) || somaCabos <= 0) {
          return { erro: `A tarefa "${tarefa.titulo}" (${tarefa.id.slice(0, 8)}) não possui uma quantidade de cabos válida.` };
        }
        tarefasDistancia.set(tarefa.id, somaCabos);
      }
    }
  }

  if (medicoes.length > 0) {
    const { data: catalogos, error: erroCatalogos } = await supabaseAdmin
      .from("catalogo_precos")
      .select("id, medicoes!inner(obra_id)")
      .in("id", medicoes.map((medicao) => medicao.catalogo_id));

    if (erroCatalogos || !catalogos || catalogos.length !== new Set(medicoes.map((medicao) => medicao.catalogo_id)).size) {
      return { erro: "Um ou mais itens de medição não foram encontrados." };
    }

    const catalogoDeOutraObra = catalogos.some((catalogo) => {
      const medicao = Array.isArray(catalogo.medicoes) ? catalogo.medicoes[0] : catalogo.medicoes;
      return !medicao || !obrasDasTarefas.has(medicao.obra_id);
    });
    if (catalogoDeOutraObra || obrasDasTarefas.size !== 1) {
      return { erro: "Os itens de medição precisam pertencer à mesma obra das tarefas selecionadas." };
    }
  }
  if (Object.keys(updates).length > 0) {
    const { error } = await supabaseAdmin
      .from("tarefas")
      .update(updates)
      .in("id", idsPermitidos);

    if (error) {
      console.error("[tarefas] erro ao atualizar em lote:", error);
      return { erro: "Falha ao atualizar as tarefas." };
    }
  }

  if (medicoesRaw !== null) {
    const { error: erroDeleteMedicoes } = await supabaseAdmin
      .from("tarefa_medicoes")
      .delete()
      .in("tarefa_id", idsPermitidos);

    if (erroDeleteMedicoes) {
      console.error("[tarefas] falha ao deletar medições antigas:", erroDeleteMedicoes);
      return { erro: "Falha ao substituir as medições das tarefas." };
    }

    if (medicoes.length > 0) {
      const medicoesInsert = idsPermitidos.flatMap((tarefaId) => {
        const localizacao = localizacoesPorTarefa.get(tarefaId);
        return medicoes.map((m) => ({
          tarefa_id: tarefaId,
          catalogo_id: m.catalogo_id,
          quantidade: modoDaMedicao(m) === "manual"
            ? m.quantidade
            : tarefasDistancia.get(tarefaId)!,
          segmentos_circuito: segmentosParaMedicao(
            detalhesComCabosPorTarefa.get(tarefaId) ?? adicionarSegmentoDeCabos(localizacao?.localizacao_detalhe),
          ),
          criado_por: user.id,
        }));
      });

      const { error: erroMedicoes } = await supabaseAdmin
        .from("tarefa_medicoes")
        .insert(medicoesInsert);

      if (erroMedicoes) {
        console.error("[tarefas] falha ao inserir medições em lote:", erroMedicoes);
        return { erro: "Falha ao salvar as medições das tarefas." };
      }
    }
  }

  revalidatePath("/tarefas");
  revalidatePath("/painel");
  return {};
}

export async function atualizarTarefa(
  _estadoAnterior: Resultado,
  formData: FormData,
): Promise<Resultado> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { erro: "Tarefa invalida." };

  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const { tarefa, podeEscrever } = await carregarTarefaComPermissao(id);
  if (!tarefa) return { erro: "Tarefa nao encontrada." };
  if (!podeEscrever) {
    return { erro: "Voce nao tem permissao para editar esta tarefa." };
  }

  const medicoesRaw = formData.get("medicoes");
  let medicoes: { catalogo_id: string; quantidade: number; usar_distancia: boolean }[] = [];
  if (medicoesRaw) {
    try {
      const resultadoMedicoes = z.array(esquemaMedicao).safeParse(JSON.parse(String(medicoesRaw)));
      if (!resultadoMedicoes.success) return { erro: "As medições informadas são inválidas." };
      medicoes = resultadoMedicoes.data;
    } catch {
      return { erro: "As medições informadas são inválidas." };
    }
  }

  const bruto = {
    titulo: formData.get("titulo"),
    descricao: formData.get("descricao"),
    obra_id: formData.get("obra_id"),
    responsavel_id: formData.get("responsavel_id"),
    executor_id: formData.get("executor_id"),
    supervisor_id: formData.get("supervisor_id"),
    status: formData.get("status"),
    prioridade: formData.get("prioridade"),
    tag_id: formData.get("tag_id"),
    prazo: formData.get("prazo"),
    data_planejada: formData.get("data_planejada"),
    data_inicio: formData.get("data_inicio"),
    data_fim: formData.get("data_fim"),
    exige_foto: formData.get("exige_foto") === "on",
    exige_video: formData.get("exige_video") === "on",
    exige_arquivo: formData.get("exige_arquivo") === "on",
    localizacao_tipo: formData.get("localizacao_tipo"),
    planta_id: formData.get("planta_id"),
    pagina: formData.get("pagina"),
    ponto_x: formData.get("ponto_x"),
    ponto_y: formData.get("ponto_y"),
    regiao: formData.get("regiao"),
    levantamento_id: formData.get("levantamento_id"),
    localizacao_detalhe: formData.get("localizacao_detalhe"),
    medicoes,
  };

  const resultado = esquemaTarefa.safeParse(bruto);
  if (!resultado.success) {
    return { erro: resultado.error.issues[0]?.message ?? "Dados invalidos." };
  }

  const supabase = await createClient();
  const erroExecutor = await validarExecutorDaObra(
    resultado.data.executor_id,
    resultado.data.obra_id,
  );
  if (erroExecutor) return { erro: erroExecutor };

  const detalheComCabos = await enriquecerDetalheComCabos(
    supabase,
    resultado.data.levantamento_id,
    resultado.data.planta_id,
    resultado.data.pagina,
    resultado.data.localizacao_tipo,
    resultado.data.localizacao_detalhe,
    resultado.data.titulo,
    resultado.data.descricao,
    { x: resultado.data.ponto_x, y: resultado.data.ponto_y },
  );
  const erroCabos = erroQuantidadeDeCabos(
    resultado.data.medicoes ?? [],
    [detalheComCabos],
    [resultado.data.localizacao_tipo],
  );
  if (erroCabos) return { erro: erroCabos };

  const dadosNormalizados = {
    ...normalizar(resultado.data),
    localizacao_detalhe: detalheComCabos as Json,
  };
  const dadosAtualizacao: Atualizacao<"tarefas"> = { ...dadosNormalizados };
  if (resultado.data.status !== "concluido" && tarefa.aprovacao !== "pendente") {
    dadosAtualizacao.aprovacao = "pendente";
    dadosAtualizacao.avaliado_por = null;
    dadosAtualizacao.avaliado_em = null;
    dadosAtualizacao.motivo_reprovacao = null;
  }

  const { error } = await supabase
    .from("tarefas")
    .update(dadosAtualizacao)
    .eq("id", id);

  if (error) {
    return { erro: "Nao foi possivel salvar a tarefa. Tente novamente." };
  }

  // Atualizar medicoes: deletar existentes e inserir novas
  const { error: erroDeleteMedicoes } = await supabase
    .from("tarefa_medicoes")
    .delete()
    .eq("tarefa_id", id);

  if (erroDeleteMedicoes) {
    console.error("[tarefas] falha ao deletar medicoes antigas:", erroDeleteMedicoes);
  }

  if (resultado.data.medicoes && resultado.data.medicoes.length > 0) {
    const medicoesInsert = resultado.data.medicoes.map((m) => ({
      tarefa_id: id,
      catalogo_id: m.catalogo_id,
         quantidade: quantidadeMedicao(m, detalheComCabos, undefined, resultado.data.localizacao_tipo),
      segmentos_circuito: segmentosParaMedicao(adicionarSegmentoDeCabos(detalheComCabos)),
      criado_por: user.id,
    }));

    const { error: erroMedicoes } = await supabase
      .from("tarefa_medicoes")
      .insert(medicoesInsert);

    if (erroMedicoes) {
      console.error("[tarefas] falha ao inserir medicoes:", erroMedicoes);
    }
  }

  const novoResponsavel = resultado.data.responsavel_id;
  if (novoResponsavel && novoResponsavel !== tarefa.responsavel_id) {
    await enviarNotificacao(id, novoResponsavel, resultado.data);
  }
  revalidatePath("/tarefas");
  revalidatePath(`/tarefas/${id}`);
  revalidatePath("/painel");
  redirect(`/tarefas/${id}`);
}

const CONFLITO = { erro: "A tarefa mudou. Atualize e confira os dados antes de decidir novamente.", conflito: true };
type ResultadoEtapa = Resultado & { conflito?: boolean };

export async function alterarStatus(
  tarefaId: string,
  novoStatus: StatusTarefa,
  versao?: string,
): Promise<ResultadoEtapa> {
  const { tarefa, podeEscrever } = await carregarTarefaComPermissao(tarefaId);
  if (!tarefa) return { erro: "Tarefa nao encontrada." };
  if (!podeEscrever) {
    return { erro: "Voce nao tem permissao para alterar esta tarefa." };
  }

  if ((versao !== undefined && versao !== tarefa.atualizado_em) || novoStatus === tarefa.status) return CONFLITO;
  const statusValido: StatusTarefa[] = ["pendente", "em_execucao", "concluido"];
  if (!statusValido.includes(novoStatus)) {
    return { erro: "Status invalido." };
  }

  // Gate de conclusao: exige a comprovacao cadastrada antes de concluir.
  if (novoStatus === "concluido" && tarefa.status !== "concluido") {
    const supabase = await createClient();
    const { data: anexos, error } = await supabase
      .from("tarefa_anexos")
      .select("tipo")
      .eq("tarefa_id", tarefaId);

    if (error) return { erro: "Não foi possível conferir os anexos. Tente novamente." };
    const faltando = evidenciasObrigatorias(tarefa, anexos ?? []).filter((r) => !r.presente).map((r) => r.rotulo);
    if (faltando.length > 0) {
      return {
        erro: `Para concluir, anexe: ${faltando.join(", ")}.`,
      };
    }
  }

  const supabase = await createClient();
  const dadosUpdate: {
    status: StatusTarefa;
    aprovacao?: AprovacaoTarefa;
    avaliado_por?: string | null;
    avaliado_em?: string | null;
    motivo_reprovacao?: string | null;
  } = { status: novoStatus };

  // O reenvio depois da correcao volta para a fila; o historico permanece.
  if (tarefa.aprovacao !== "pendente") {
    dadosUpdate.aprovacao = "pendente";
    dadosUpdate.avaliado_por = null;
    dadosUpdate.avaliado_em = null;
    dadosUpdate.motivo_reprovacao = null;
  }

  const { data: alterada, error } = await supabase
    .from("tarefas")
    .update(dadosUpdate)
    .eq("id", tarefaId)
    .eq("atualizado_em", tarefa.atualizado_em)
    .select("id").maybeSingle();

  if (error) return { erro: "Não foi possível alterar o status. Tente novamente." };
  if (!alterada) return CONFLITO;

  revalidatePath("/tarefas");
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath("/painel");
  revalidatePath("/calendario");
  if (tarefa.obra_id) {
    revalidatePath(`/obras/${tarefa.obra_id}`);
    if (tarefa.planta_id) {
      revalidatePath(`/obras/${tarefa.obra_id}/plantas/${tarefa.planta_id}`);
    }
  }
  return {};
}

export async function avaliarTarefa(
  tarefaId: string,
  decisao: "aprovado" | "reprovado",
  versao: string,
  anexosVistos: string[],
  motivo?: string,
): Promise<ResultadoEtapa> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const supabase = await createClient();
  const { data } = await supabase
    .from("tarefas")
    .select("*")
    .eq("id", tarefaId)
    .single();
  const tarefa = data as TarefaRow | null;
  if (!tarefa) return { erro: "Tarefa nao encontrada." };

  if (tarefa.supervisor_id !== user.id) {
    return { erro: "Voce nao tem permissao para avaliar esta tarefa." };
  }

  if (versao !== tarefa.atualizado_em) return CONFLITO;
  if (tarefa.status !== "concluido") {
    return { erro: "Somente tarefas concluídas podem ser avaliadas." };
  }
  // Reprovada e refeita volta a ser avaliavel; so a aprovacao e terminal.
  if (tarefa.aprovacao === "aprovado") {
    return { erro: "Esta tarefa ja foi aprovada." };
  }
  if (decisao !== "aprovado" && decisao !== "reprovado") {
    return { erro: "Decisao invalida." };
  }

  const motivoLimpo = motivo?.trim() ?? "";
  if (decisao === "reprovado" && !motivoLimpo) {
    return { erro: "Informe o motivo da reprovacao." };
  }

  // Anexos podem mudar sem tocar atualizado_em da tarefa.
  const { data: anexos, error: erroAnexos } = await supabase.from("tarefa_anexos")
    .select("id, tipo").eq("tarefa_id", tarefaId);
  if (erroAnexos) return { erro: "Não foi possível conferir as evidências. Tente novamente." };
  if (!Array.isArray(anexosVistos) || !isDeepStrictEqual(anexos.map((a) => a.id).sort(), [...anexosVistos].sort())) {
    return { erro: "Os anexos mudaram. Atualize e confira as evidências novamente.", conflito: true };
  }
  if (decisao === "aprovado" && evidenciasObrigatorias(tarefa, anexos).some((r) => !r.presente)) {
    return { erro: "Falta evidência obrigatória. Solicite a correção antes de aprovar." };
  }

  // RLS em `tarefas` so permite escrita a gestores e ao responsavel. Um
  // supervisor colaborador nao pode atualizar a linha pelo client normal;
  // a permissao ja foi conferida acima, entao o UPDATE passa pelo client
  // admin (bypassa RLS) de forma deliberada.
  const admin = createAdminClient();
  const atualizacao: {
    aprovacao: AprovacaoTarefa;
    avaliado_por: string;
    avaliado_em: string;
    motivo_reprovacao: string | null;
    status?: StatusTarefa;
  } =
    decisao === "aprovado"
      ? {
          aprovacao: "aprovado",
          avaliado_por: user.id,
          avaliado_em: new Date().toISOString(),
          motivo_reprovacao: null,
        }
      : {
          aprovacao: "reprovado",
          avaliado_por: user.id,
          avaliado_em: new Date().toISOString(),
          motivo_reprovacao: motivoLimpo,
          status: "em_execucao",
        };

  const { data: alterada, error: erroTarefa } = await admin
    .from("tarefas")
    .update(atualizacao)
    .eq("id", tarefaId)
    .eq("atualizado_em", tarefa.atualizado_em)
    .select("id").maybeSingle();
  if (erroTarefa) {
    return { erro: "Nao foi possivel registrar a avaliacao. Tente novamente." };
  }

  if (!alterada) return CONFLITO;
  const { error: erroHistorico } = await admin
    .from("tarefa_aprovacoes")
    .insert({
      tarefa_id: tarefaId,
      supervisor_id: user.id,
      decisao,
      motivo: decisao === "reprovado" ? motivoLimpo : null,
    });
  if (erroHistorico) {
    return { erro: "Avaliação salva, mas houve falha no histórico. Atualize e avise a gestão. Não repita a decisão.", conflito: true };
  }

  revalidatePath("/tarefas");
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath(`/obras/${tarefa.obra_id}`);
  revalidatePath("/painel");
  return {};
}

export async function reverterAprovacao(
  tarefaId: string,
  versao: string,
  motivo?: string,
): Promise<ResultadoEtapa> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const supabase = await createClient();
  const { data } = await supabase
    .from("tarefas")
    .select("*")
    .eq("id", tarefaId)
    .single();
  const tarefa = data as TarefaRow | null;
  if (!tarefa) return { erro: "Tarefa nao encontrada." };

  const papel = await papelDoUsuario(user.id);
  if (tarefa.supervisor_id !== user.id && !eGestor(papel)) {
    return { erro: "Voce nao tem permissao para reverter esta aprovacao." };
  }

  if (versao !== tarefa.atualizado_em) return CONFLITO;
  if (tarefa.aprovacao !== "aprovado") {
    return { erro: "Somente tarefas aprovadas podem ser revertidas." };
  }

  const motivoLimpo = motivo?.trim() ?? "";

  // RLS em `tarefas` so permite escrita a gestores e ao responsavel. Um
  // supervisor colaborador nao pode atualizar a linha pelo client normal;
  // a permissao ja foi conferida acima, entao o UPDATE passa pelo client
  // admin (bypassa RLS) de forma deliberada.
  const admin = createAdminClient();
  const { data: alterada, error: erroTarefa } = await admin
    .from("tarefas")
    .update({
      aprovacao: "pendente",
      avaliado_por: null,
      avaliado_em: null,
      motivo_reprovacao: null,
    })
    .eq("id", tarefaId)
    .eq("atualizado_em", tarefa.atualizado_em)
    .select("id").maybeSingle();
  if (erroTarefa) {
    return { erro: "Nao foi possivel reverter a aprovacao. Tente novamente." };
  }

  if (!alterada) return CONFLITO;
  const { error: erroHistorico } = await admin
    .from("tarefa_aprovacoes")
    .insert({
      tarefa_id: tarefaId,
      supervisor_id: user.id,
      decisao: "pendente",
      motivo: motivoLimpo || null,
    });
  if (erroHistorico) {
    return { erro: "Reversão salva, mas houve falha no histórico. Atualize e avise a gestão. Não repita a decisão.", conflito: true };
  }

  revalidatePath("/tarefas");
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath(`/obras/${tarefa.obra_id}`);
  revalidatePath("/painel");
  return {};
}

export async function aprovarTarefasEmLote(
  ids: string[],
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  if (!ids || ids.length === 0) {
    return { erro: "Nenhuma tarefa selecionada." };
  }

  const papel = await papelDoUsuario(user.id);
  const gestor = eGestor(papel);

  const supabase = await createClient();
  const { data: tarefas } = await supabase
    .from("tarefas")
    .select("id, status, aprovacao, supervisor_id")
    .in("id", ids);

  if (!tarefas || tarefas.length === 0) {
    return { erro: "Nenhuma tarefa encontrada." };
  }

  // Filtra apenas as tarefas que o usuario pode aprovar: gestor/admin ou
  // supervisor da tarefa. Tambem exige status concluido e aprovacao pendente.
  const idsPermitidos = tarefas
    .filter((t) => {
      if (t.status !== "concluido") return false;
      if (t.aprovacao === "aprovado") return false;
      return gestor || t.supervisor_id === user.id;
    })
    .map((t) => t.id);

  if (idsPermitidos.length === 0) {
    return {
      erro:
        "Nenhuma tarefa selecionada pode ser aprovada. Apenas tarefas concluidas e pendentes de aprovacao, das quais voce e supervisor ou gestor, podem ser aprovadas.",
    };
  }

  const agora = new Date().toISOString();

  // RLS em `tarefas` so permite escrita a gestores e ao responsavel. Um
  // supervisor colaborador nao pode atualizar a linha pelo client normal;
  // a permissao ja foi conferida acima, entao o UPDATE passa pelo client
  // admin (bypassa RLS) de forma deliberada.
  const admin = createAdminClient();
  const { error: erroTarefa } = await admin
    .from("tarefas")
    .update({
      aprovacao: "aprovado",
      avaliado_por: user.id,
      avaliado_em: agora,
      motivo_reprovacao: null,
    })
    .in("id", idsPermitidos);

  if (erroTarefa) {
    console.error("[tarefas] erro ao aprovar tarefas em lote:", erroTarefa);
    return { erro: "Nao foi possivel aprovar as tarefas. Tente novamente." };
  }

  const historico = idsPermitidos.map((tarefaId) => ({
    tarefa_id: tarefaId,
    supervisor_id: user.id,
    decisao: "aprovado" as const,
    motivo: null,
  }));

  const { error: erroHistorico } = await admin
    .from("tarefa_aprovacoes")
    .insert(historico);

  if (erroHistorico) {
    console.error("[tarefas] erro ao registrar historico de aprovacao:", erroHistorico);
    return { erro: "Nao foi possivel registrar o historico da aprovacao." };
  }

  revalidatePath("/tarefas");
  revalidatePath("/painel");
  return {};
}

export async function reverterAprovacaoTarefasEmLote(
  ids: string[],
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  if (!ids || ids.length === 0) {
    return { erro: "Nenhuma tarefa selecionada." };
  }

  const papel = await papelDoUsuario(user.id);
  const gestor = eGestor(papel);

  const supabase = await createClient();
  const { data: tarefas } = await supabase
    .from("tarefas")
    .select("id, aprovacao, supervisor_id")
    .in("id", ids);

  if (!tarefas || tarefas.length === 0) {
    return { erro: "Nenhuma tarefa encontrada." };
  }

  // Filtra apenas as tarefas aprovadas que o usuario pode reverter: gestor/admin
  // ou supervisor da tarefa.
  const idsPermitidos = tarefas
    .filter((t) => {
      if (t.aprovacao !== "aprovado") return false;
      return gestor || t.supervisor_id === user.id;
    })
    .map((t) => t.id);

  if (idsPermitidos.length === 0) {
    return {
      erro:
        "Nenhuma tarefa selecionada pode ter a aprovacao revertida. Apenas tarefas aprovadas, das quais voce e supervisor ou gestor, podem ser revertidas.",
    };
  }

  // RLS em `tarefas` so permite escrita a gestores e ao responsavel. Um
  // supervisor colaborador nao pode atualizar a linha pelo client normal;
  // a permissao ja foi conferida acima, entao o UPDATE passa pelo client
  // admin (bypassa RLS) de forma deliberada.
  const admin = createAdminClient();
  const { error: erroTarefa } = await admin
    .from("tarefas")
    .update({
      aprovacao: "pendente",
      avaliado_por: null,
      avaliado_em: null,
      motivo_reprovacao: null,
    })
    .in("id", idsPermitidos);

  if (erroTarefa) {
    console.error("[tarefas] erro ao reverter aprovacao em lote:", erroTarefa);
    return { erro: "Nao foi possivel reverter a aprovacao. Tente novamente." };
  }

  const historico = idsPermitidos.map((tarefaId) => ({
    tarefa_id: tarefaId,
    supervisor_id: user.id,
    decisao: "pendente" as const,
    motivo: null,
  }));

  const { error: erroHistorico } = await admin
    .from("tarefa_aprovacoes")
    .insert(historico);

  if (erroHistorico) {
    console.error("[tarefas] erro ao registrar historico de reversao:", erroHistorico);
    return { erro: "Nao foi possivel registrar o historico da reversao." };
  }

  revalidatePath("/tarefas");
  revalidatePath("/painel");
  return {};
}

export async function duplicarTarefa(
  tarefaId: string,
): Promise<Resultado & { id?: string }> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Voce nao tem permissao para duplicar tarefas." };
  }

  if (!tarefaId) return { erro: "Tarefa invalida." };

  const supabase = await createClient();
  const { data: tarefa } = await supabase
    .from("tarefas")
    .select("*")
    .eq("id", tarefaId)
    .single();

  if (!tarefa) return { erro: "Tarefa nao encontrada." };

  // Duplica como tarefa de mesmo tipo: status e aprovacao voltam a pendente e
  // timestamps de conclusao/avaliacao nao sao copiados.
  const { data, error } = await supabase
    .from("tarefas")
    .insert({
      titulo: `${tarefa.titulo} (copia)`,
      descricao: tarefa.descricao,
      obra_id: tarefa.obra_id,
      responsavel_id: tarefa.responsavel_id,
      executor_id: tarefa.executor_id,
      supervisor_id: tarefa.supervisor_id,
      status: "pendente",
      prioridade: tarefa.prioridade,
      tag_id: tarefa.tag_id,
      prazo: tarefa.prazo,
      data_planejada: tarefa.data_planejada,
      exige_foto: tarefa.exige_foto,
      exige_video: tarefa.exige_video,
      exige_arquivo: tarefa.exige_arquivo,
      localizacao_tipo: tarefa.localizacao_tipo,
      planta_id: tarefa.planta_id,
      pagina: tarefa.pagina,
      ponto_x: tarefa.ponto_x,
      ponto_y: tarefa.ponto_y,
      regiao: tarefa.regiao,
      criado_por: user.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { erro: "Nao foi possivel duplicar a tarefa. Tente novamente." };
  }

  if (tarefa.responsavel_id) {
    await enviarNotificacao(data.id, tarefa.responsavel_id, {
      titulo: `${tarefa.titulo} (copia)`,
      descricao: tarefa.descricao,
      obra_id: tarefa.obra_id,
      prazo: tarefa.prazo,
      prioridade: tarefa.prioridade as PrioridadeTarefa,
    });
  }

  revalidatePath("/tarefas");
  revalidatePath("/painel");
  return { id: data.id };
}

export async function excluirTarefa(tarefaId: string): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Voce nao tem permissao para excluir tarefas." };
  }

  if (!tarefaId) return { erro: "Tarefa invalida." };

  const supabase = await createClient();
  const { data: anexos } = await supabase
    .from("tarefa_anexos")
    .select("caminho")
    .eq("tarefa_id", tarefaId);

  for (const anexo of anexos ?? []) {
    try {
      await removerArquivo(BUCKET_ANEXOS, anexo.caminho);
    } catch (erro) {
      console.error("[tarefas] falha ao remover arquivo do storage:", erro);
    }
  }

  const { error } = await supabase.from("tarefas").delete().eq("id", tarefaId);
  if (error) {
    return { erro: "Nao foi possivel excluir a tarefa. Tente novamente." };
  }

  revalidatePath("/tarefas");
  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath("/painel");
  return {};
}

export async function excluirTarefasEmLote(ids: string[]): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Voce nao tem permissao para excluir tarefas." };
  }

  if (!ids || ids.length === 0) {
    return { erro: "Nenhuma tarefa selecionada." };
  }

  const supabase = await createClient();
  const { data: anexos } = await supabase
    .from("tarefa_anexos")
    .select("caminho")
    .in("tarefa_id", ids);

  for (const anexo of anexos ?? []) {
    try {
      await removerArquivo(BUCKET_ANEXOS, anexo.caminho);
    } catch (erro) {
      console.error("[tarefas] falha ao remover arquivo do storage:", erro);
    }
  }

  const { error } = await supabase.from("tarefas").delete().in("id", ids);
  if (error) {
    console.error("[tarefas] erro ao excluir tarefas em lote:", error);
    return { erro: "Nao foi possivel excluir as tarefas selecionadas. Tente novamente." };
  }

  revalidatePath("/tarefas");
  revalidatePath("/painel");
  revalidatePath("/calendario");
  return {};
}

const esquemaComentario = z.object({
  texto: z.string().trim().min(1, "Escreva um comentario.").max(2000),
});

export async function adicionarComentario(
  _estadoAnterior: Resultado,
  formData: FormData,
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const tarefaId = String(formData.get("tarefa_id") ?? "");
  const texto = String(formData.get("texto") ?? "");

  const resultado = esquemaComentario.safeParse({ texto });
  if (!resultado.success) {
    return { erro: resultado.error.issues[0]?.message ?? "Comentario invalido." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("tarefa_comentarios").insert({
    tarefa_id: tarefaId,
    autor_id: user.id,
    texto: resultado.data.texto,
  });

  if (error) {
    return { erro: "Nao foi possivel adicionar o comentario. Tente novamente." };
  }

  revalidatePath(`/tarefas/${tarefaId}`);
  return {};
}

export async function excluirComentario(
  comentarioId: string,
  tarefaId: string,
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await papelDoUsuario(user.id);
  const podeExcluir = papel === "admin";

  const supabase = await createClient();
  let query = supabase.from("tarefa_comentarios").delete().eq("id", comentarioId);
  if (!podeExcluir) {
    query = query.eq("autor_id", user.id);
  }

  const { error } = await query;
  if (error) {
    return { erro: "Nao foi possivel excluir o comentario. Tente novamente." };
  }

  revalidatePath(`/tarefas/${tarefaId}`);
  return {};
}

const esquemaAssinar = z.object({
  tarefaId: z.string().uuid(),
  nomeArquivo: z.string().trim().min(1).max(200),
});

export async function assinarUploadAnexo(
  tarefaId: string,
  nomeArquivo: string,
): Promise<{ url?: string; caminho?: string; erro?: string }> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const resultado = esquemaAssinar.safeParse({ tarefaId, nomeArquivo });
  if (!resultado.success) {
    return { erro: "Arquivo invalido." };
  }

  const { podeEscrever } = await carregarTarefaComPermissao(tarefaId);
  if (!podeEscrever) return { erro: "Sem permissão para anexar nesta tarefa." };

  // O upload nunca passa pela funcao serverless (limite de 4,5 MB na Vercel):
  // apenas assinamos a URL e o navegador envia os bytes direto ao Storage.
  try {
    const caminho = `tarefas/${resultado.data.tarefaId}/${crypto.randomUUID()}-${resultado.data.nomeArquivo}`;
    const assinatura = await assinarUpload(BUCKET_ANEXOS, caminho);
    return { url: assinatura.url, caminho: assinatura.caminho };
  } catch (erro) {
    console.error("[tarefas] falha ao assinar upload:", erro);
    return { erro: "Nao foi possivel preparar o upload. Tente novamente." };
  }
}

const esquemaRegistrar = z.object({
  tarefaId: z.string().uuid(),
  tipo: z.enum(["imagem", "video", "arquivo"]),
  momento: z.enum(["criacao", "andamento", "conclusao"]),
  caminho: z.string().trim().min(1),
  nomeArquivo: z.string().trim().min(1).max(200),
  mime: z.string().trim().max(200).nullable().optional(),
  tamanhoBytes: z.number().int().nonnegative().nullable().optional(),
});

export async function registrarAnexo(
  dados: z.infer<typeof esquemaRegistrar>,
): Promise<{ id?: string; erro?: string }> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const resultado = esquemaRegistrar.safeParse(dados);
  if (!resultado.success) {
    return { erro: "Dados do anexo invalidos." };
  }

  const { podeEscrever } = await carregarTarefaComPermissao(resultado.data.tarefaId);
  if (!podeEscrever || !resultado.data.caminho.startsWith(`tarefas/${resultado.data.tarefaId}/`)) {
    return { erro: "Não foi possível confirmar este anexo para a tarefa." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tarefa_anexos")
    .insert({
      tarefa_id: resultado.data.tarefaId,
      tipo: resultado.data.tipo as TipoAnexo,
      momento: resultado.data.momento as MomentoAnexo,
      caminho: resultado.data.caminho,
      nome_arquivo: resultado.data.nomeArquivo,
      mime: resultado.data.mime ?? null,
      tamanho_bytes: resultado.data.tamanhoBytes ?? null,
      enviado_por: user.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { erro: "Nao foi possivel registrar o anexo. Tente novamente." };
  }

  revalidatePath(`/tarefas/${resultado.data.tarefaId}`);
  return { id: data.id };
}

export async function excluirAnexo(
  anexoId: string,
  tarefaId: string,
): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const { tarefa, podeEscrever } = await carregarTarefaComPermissao(tarefaId);
  if (!tarefa) return { erro: "Tarefa nao encontrada." };

  const papel = await papelDoUsuario(user.id);
  const supabase = await createClient();
  const { data: anexo } = await supabase
    .from("tarefa_anexos")
    .select("*")
    .eq("id", anexoId)
    .eq("tarefa_id", tarefaId)
    .maybeSingle();

  if (!anexo) {
    return { erro: "Anexo nao encontrado." };
  }

  const autorizado = eGestor(papel) || podeEscrever || anexo.enviado_por === user.id;
  if (!autorizado) {
    return { erro: "Voce nao tem permissao para excluir este anexo." };
  }

  // Remove o objeto do Storage e depois a linha do banco.
  try {
    await removerArquivo(BUCKET_ANEXOS, anexo.caminho);
  } catch (erro) {
    console.error("[tarefas] falha ao remover arquivo do storage:", erro);
  }

  const admin = createAdminClient();
  const { error } = await admin.from("tarefa_anexos").delete().eq("id", anexoId);
  if (error) {
    return { erro: "Nao foi possivel excluir o anexo. Tente novamente." };
  }

  // Tarefa que exige foto e foi aprovada: se nao restar nenhuma imagem, a
  // aprovacao e revertida para pendente (exige nova aprovacao) e o evento
  // fica registrado no historico de aprovacoes.
  if (
    anexo.tipo === "imagem" &&
    tarefa.exige_foto &&
    tarefa.aprovacao === "aprovado"
  ) {
    const { data: restantes } = await admin
      .from("tarefa_anexos")
      .select("id")
      .eq("tarefa_id", tarefaId)
      .eq("tipo", "imagem");

    if (!restantes || restantes.length === 0) {
      const { error: erroTarefa } = await admin
        .from("tarefas")
        .update({
          aprovacao: "pendente",
          avaliado_por: null,
          avaliado_em: null,
          motivo_reprovacao: null,
        })
        .eq("id", tarefaId);
      if (!erroTarefa) {
        await admin.from("tarefa_aprovacoes").insert({
          tarefa_id: tarefaId,
          supervisor_id: user.id,
          decisao: "pendente",
        });
      }
    }
  }

  revalidatePath(`/tarefas/${tarefaId}`);
  revalidatePath("/tarefas");
  return {};
}

const esquemaRascunhoLote = z.object({
  obra_id: z.string().uuid(),
  planta_id: z.string().uuid(),
  pagina: z.coerce.number().int().positive(),
  localizacoes: z
    .array(esquemaLocalizacaoLote)
    .min(1, "Adicione pelo menos uma localizacao na planta."),
});

export async function salvarRascunhoLote(
  dados: unknown,
): Promise<{ id: string } | { erro: string }> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Voce nao tem permissao para criar tarefas." };
  }

  const resultado = esquemaRascunhoLote.safeParse(dados);
  if (!resultado.success) {
    return { erro: resultado.error.issues[0]?.message ?? "Dados invalidos." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lote_rascunhos")
    .insert({
      criado_por: user.id,
      obra_id: resultado.data.obra_id,
      planta_id: resultado.data.planta_id,
      pagina: resultado.data.pagina,
      localizacoes: resultado.data.localizacoes,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { erro: "Nao foi possivel salvar o lote. Tente novamente." };
  }

  // Limpeza lazy: rascunhos abandonados do proprio usuario, exceto o criado
  // agora. Nunca deixa uma falha de limpeza derrubar o salvamento.
  try {
    const limite = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    await supabase
      .from("lote_rascunhos")
      .delete()
      .eq("criado_por", user.id)
      .lt("criado_em", limite)
      .neq("id", data.id);
  } catch (erro) {
    console.error("[tarefas] falha ao limpar rascunhos antigos:", erro);
  }

  return { id: data.id };
}

export async function listarTags(): Promise<{ id: string; nome: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tags_tarefa")
    .select("id, nome")
    .order("nome");
  return data ?? [];
}

export async function criarTag(nome: string): Promise<{ id: string; nome: string } | { erro: string }> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const schema = z.string().trim().min(1, "O nome da tag é obrigatório.").max(60, "O nome da tag é muito longo.");
  const resultado = schema.safeParse(nome);
  
  if (!resultado.success) {
    return { erro: resultado.error.issues[0].message };
  }

  const supabase = await createClient();
  const nomeValidado = resultado.data;

  const { data, error } = await supabase
    .from("tags_tarefa")
    .insert({ nome: nomeValidado, criado_por: user.id })
    .select("id, nome")
    .single();

  if (error) {
    if (error.code === "23505") { // unique_violation
      return { erro: "Esta tag já existe." };
    }
    return { erro: "Falha ao criar tag." };
  }

  revalidatePath("/tarefas/tags");
  revalidatePath("/tarefas");
  return { id: data.id, nome: data.nome };
}

export async function atualizarTag(
  tagId: string,
  novoNome: string,
): Promise<{ ok: true; nome: string } | { erro: string }> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Apenas administradores e gestores podem editar tags globais." };
  }

  const schema = z
    .string()
    .trim()
    .min(1, "O nome da tag é obrigatório.")
    .max(60, "O nome da tag é muito longo.");
  const resultado = schema.safeParse(novoNome);

  if (!resultado.success) {
    return { erro: resultado.error.issues[0].message };
  }

  const supabase = await createClient();
  const nomeValidado = resultado.data;

  const { error } = await supabase
    .from("tags_tarefa")
    .update({ nome: nomeValidado })
    .eq("id", tagId);

  if (error) {
    if (error.code === "23505") {
      return { erro: "Já existe uma tag com este nome." };
    }
    return { erro: "Falha ao atualizar a tag." };
  }

  revalidatePath("/tarefas/tags");
  revalidatePath("/tarefas");
  return { ok: true, nome: nomeValidado };
}

export async function excluirTag(tagId: string): Promise<Resultado> {
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessao expirada." };

  const papel = await papelDoUsuario(user.id);
  if (!eGestor(papel)) {
    return { erro: "Apenas administradores e gestores podem remover tags globais." };
  }

  const supabaseAdmin = await createAdminClient();
  const { error } = await supabaseAdmin.from("tags_tarefa").delete().eq("id", tagId);

  if (error) {
    console.error("[tags] falha ao excluir tag:", error);
    return { erro: "Falha ao excluir a tag. Pode estar em uso." };
  }

  revalidatePath("/tarefas/tags");
  revalidatePath("/tarefas");
  return {};
}

// A ancora faz parte do proprio INSERT. O id da tentativa sobrevive a uma
// resposta perdida e nunca autoriza substituir uma tarefa preexistente.
export async function criarTarefaIfc(entrada: unknown) {
  const dados = pedidoTarefaIfc.safeParse(entrada);
  if (!dados.success) return { erro: "Confira o título, o prazo e as peças da seleção." };
  const p = dados.data;
  const negado = { erro: "Sem acesso à criação de tarefas nesta obra." };
  if (!visualizadorAtivo(p.obra)) return negado;
  const cliente = await createClient();
  const { data: { user } } = await cliente.auth.getUser();
  if (!user || user.id !== p.usuario) return negado;
  const [{ data: perfil }, { data: obra }] = await Promise.all([
    cliente.from("perfis").select("ativo,papel").eq("id", user.id).single(),
    cliente.from("obras").select("id").eq("id", p.obra).single(),
  ]);
  if (!perfil?.ativo || !eGestor(perfil.papel) || !obra) return negado;
  if (p.responsavel) {
    const { data } = await cliente.from("perfis").select("id").eq("id", p.responsavel).eq("ativo", true).single();
    if (!data) return { erro: "Selecione um responsável ativo." };
  }
  if (p.supervisor) {
    const { data } = await cliente.from("perfis").select("id").eq("id", p.supervisor).eq("ativo", true).single();
    if (!data) return { erro: "Selecione um supervisor ativo." };
  }
  const tarefa = {
    supervisor_id: p.supervisor, exige_foto: p.exigeFoto,
    id: p.id, obra_id: p.obra, criado_por: user.id, titulo: p.titulo,
    descricao: p.descricao || null, prioridade: p.prioridade, prazo: p.prazo,
    responsavel_id: p.responsavel, ancora_ifc: p.ancora,
  };
  const { error } = await cliente.from("tarefas").insert(tarefa);
  if (error?.code === "23505") {
    const { data } = await cliente.from("tarefas")
      .select("id,obra_id,criado_por,titulo,descricao,prioridade,prazo,responsavel_id,ancora_ifc,supervisor_id,exige_foto")
      .eq("id", p.id).eq("criado_por", user.id).eq("obra_id", p.obra).maybeSingle();
    if (!isDeepStrictEqual(data, tarefa)) return { erro: "A tentativa anterior já foi registrada com outros dados. Confira a tarefa na obra." };
  } else if (error) {
    return { erro: ["42703", "PGRST204"].includes(error.code)
      ? "A criação de tarefas IFC aguarda a atualização do banco."
      : "Não foi possível registrar a tarefa e as peças. Confira os dados." };
  } else if (p.responsavel) {
    try {
      await enviarNotificacao(p.id, p.responsavel, tarefa);
    } catch (falha) {
      console.error("[tarefas] falha ao avisar responsavel IFC", falha);
    }
  }
  revalidatePath("/tarefas");
  revalidatePath("/painel");
  revalidatePath("/obras/" + p.obra);
  return { id: p.id };
}
