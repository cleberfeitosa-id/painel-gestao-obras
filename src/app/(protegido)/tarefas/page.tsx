import { perfilJornada } from "@/lib/perfil-jornada";
import { FalhaConsulta, VoltarJornada } from "@/components/obras/jornada";
import { atualizarFiltrosTarefas, retornoJornada } from "@/lib/jornada-obras";
import Link from "next/link";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { hojeChave, chaveDia, paraData } from "@/lib/datas";
import { endOfWeek } from "date-fns";
import {
  Cartao,
  CartaoConteudo,
} from "@/components/ui";
import { FiltrosTarefas } from "@/components/tarefas/filtros-tarefas";
import { AreaTarefas } from "@/components/tarefas/area-tarefas";
import { BUCKET_PLANTAS, urlAssinada } from "@/lib/armazenamento";
import type { TarefaPlanta } from "@/components/plantas/tipos";
import type { RegiaoPdf } from "@/lib/supabase/database.types";
import type {
  ExecutorRow,
  ObraRow,
  PlantaRow,
  PerfilRow,
  TarefaRow,
  StatusTarefa,
  PrioridadeTarefa,
  PlantaCalibracaoRow,
} from "@/lib/supabase/database.types";

export interface TarefaComDados extends TarefaRow {
  obras: { nome: string } | null;
  plantas: { nome: string } | null;
  tags_tarefa: { id: string; nome: string } | null;
  responsavel: Pick<PerfilRow, "id" | "nome"> | null;
  executor: Pick<ExecutorRow, "id" | "nome"> | null;
  supervisor: Pick<PerfilRow, "id" | "nome"> | null;
  tarefa_medicoes?: {
    id: string;
    catalogo_id: string;
    quantidade: number;
    catalogo_precos: {
      id: string;
      nome: string;
      unidade: string;
      medicao_id?: string;
      medicoes: {
        id: string;
        titulo: string;
      } | null;
    } | null;
  }[];
}

function escaparBuscaIlike(valor: string): string {
  return valor.replace(/[\\%_(),]/g, (caractere) => `\\${caractere}`);
}

async function buscarTarefas(params: Record<string, string | undefined>) {
  const TAMANHO_PAGINA_SUPABASE = 1000;
  const supabase = await createClient();

  let query = supabase
    .from("tarefas")
    .select(
      "*, obras(nome), plantas!tarefas_planta_id_fkey(nome), tags_tarefa(id, nome), responsavel:perfis!tarefas_responsavel_id_fkey(id, nome), executor:executores!tarefas_executor_id_fkey(id, nome), supervisor:perfis!tarefas_supervisor_id_fkey(id, nome), tarefa_medicoes(id, catalogo_id, quantidade, catalogo_precos(id, nome, unidade, medicao_id, medicoes(id, titulo)))",
    );

  const busca = params.busca?.trim();
  if (busca) {
    const buscaEscapada = escaparBuscaIlike(busca);
    let consultaItens = supabase
      .from("orcamento_itens")
      .select("id, catalogo_precos_orcamento_itens(catalogo_id), orcamentos!inner(obra_id)")
      .eq("ativo", true)
      .eq("tipo", "item")
      .or(`codigo.ilike.%${buscaEscapada}%,descricao.ilike.%${buscaEscapada}%`);
    if (params.obra) consultaItens = consultaItens.eq("orcamentos.obra_id", params.obra);

    const { data: itensOrcamento, error: erroItensOrcamento } = await consultaItens;
    if (erroItensOrcamento) {
      return null;
    }
    const idsItensOrcamento = (itensOrcamento ?? []).map((item) => item.id);
    let consultaComposicoes = supabase
      .from("composicoes")
      .select("id")
      .or(`codigo.ilike.%${buscaEscapada}%,nome.ilike.%${buscaEscapada}%`);
    if (params.obra) consultaComposicoes = consultaComposicoes.eq("obra_id", params.obra);
    const { data: composicoesEncontradas, error: erroComposicoes } = await consultaComposicoes;
    if (erroComposicoes) return null;
    const idsComposicoes = (composicoesEncontradas ?? []).map((composicao) => composicao.id);
    const { data: itensPorComposicao, error: erroPorComposicao } = idsComposicoes.length > 0
      ? await supabase
          .from("orcamento_itens")
          .select("id")
          .in("composicao_id", idsComposicoes)
          .eq("ativo", true)
          .eq("tipo", "item")
      : { data: [] as { id: string }[], error: null };
    if (erroPorComposicao) return null;
    const idsItens = [...new Set([
      ...idsItensOrcamento,
      ...(itensPorComposicao ?? []).map((item) => item.id),
    ])];
    const { data: vinculosLegados, error: erroLegados } = idsItens.length > 0
      ? await supabase.from("catalogo_precos").select("id").in("orcamento_item_id", idsItens)
      : { data: [] as { id: string }[], error: null };
    if (erroLegados) return null;
    const catalogoIds = (itensOrcamento ?? []).flatMap((item) =>
      (item.catalogo_precos_orcamento_itens ?? []).map((vinculo) => vinculo.catalogo_id),
    );
    catalogoIds.push(...(vinculosLegados ?? []).map((item) => item.id));
    if (idsItens.length > 0) {
      const { data: vinculos, error: erroVinculos } = await supabase
        .from("catalogo_precos_orcamento_itens")
        .select("catalogo_id")
        .in("orcamento_item_id", idsItens);
      if (erroVinculos) return null;
      catalogoIds.push(...(vinculos ?? []).map((vinculo) => vinculo.catalogo_id));
    }
    let idsTarefasPorOrcamento: string[] = [];
    if (catalogoIds.length > 0) {
      const idsCatalogo = [...new Set(catalogoIds)];
      const resultados = await Promise.all(
        Array.from({ length: Math.ceil(idsCatalogo.length / 500) }, (_, indice) =>
          supabase
            .from("tarefa_medicoes")
            .select("tarefa_id, tarefas!inner(obra_id)")
            .in("catalogo_id", idsCatalogo.slice(indice * 500, (indice + 1) * 500)),
        ),
      );
      for (const resultado of resultados) {
        if (resultado.error) {
          console.error("Erro ao buscar tarefas vinculadas aos itens orcamentarios:", resultado.error);
          return null;
        }
        idsTarefasPorOrcamento.push(
          ...(resultado.data ?? [])
            .filter((item) => !params.obra || item.tarefas?.obra_id === params.obra)
            .map((item) => item.tarefa_id),
        );
      }
      idsTarefasPorOrcamento = [...new Set(idsTarefasPorOrcamento)];
    }
    const filtrosBusca = [`titulo.ilike.%${buscaEscapada}%`, `descricao.ilike.%${buscaEscapada}%`];
    if (idsTarefasPorOrcamento.length > 0) {
      filtrosBusca.push(`id.in.(${idsTarefasPorOrcamento.join(",")})`);
    }
    query = query.or(filtrosBusca.join(","));
  }
  if (params.obra) query = query.eq("obra_id", params.obra);
  if (params.responsavel) query = query.eq("responsavel_id", params.responsavel);
  if (params.supervisor) query = query.eq("supervisor_id", params.supervisor);
  if (params.executor) query = query.eq("executor_id", params.executor);
  if (params.status === "aprovado" || params.status === "reprovado") {
    query = query.eq("aprovacao", params.status);
  } else if (params.status) {
    query = query.eq("status", params.status as StatusTarefa).eq("aprovacao","pendente");
  }
  if (params.prioridade) query = query.eq("prioridade", params.prioridade as PrioridadeTarefa);
  if (params.tag_id) query = query.eq("tag_id", params.tag_id);
  if (params.planta) query = query.eq("planta_id", params.planta);
  if (params.pagina) query = query.eq("pagina", Number(params.pagina));

  const hoje = hojeChave();
  switch (params.prazo) {
    case "atrasadas":
      query = query.neq("status", "concluido").lt("prazo", hoje);
      break;
    case "hoje":
      query = query.eq("prazo", hoje);
      break;
    case "semana": {
      const inicio = hoje;
      const fim = chaveDia(endOfWeek(paraData(hoje), { weekStartsOn: 0 }));
      query = query.gte("prazo", inicio).lte("prazo", fim);
      break;
    }
    case "sem_prazo":
      query = query.is("prazo", null);
      break;
  }

  if (params.localizacao === "com_local") {
    query = query.neq("localizacao_tipo", "nenhuma");
  } else if (params.localizacao === "sem_local") {
    query = query.eq("localizacao_tipo", "nenhuma");
  }

  switch (params.ordenar) {
    case "prazo":
      query = query.order("prazo", { ascending: true, nullsFirst: true });
      query = query.order("id", { ascending: true });
      break;
    case "prioridade":
      query = query.order("prioridade", { ascending: false });
      query = query.order("id", { ascending: true });
      break;
    case "criacao":
      query = query.order("criado_em", { ascending: false });
      query = query.order("id", { ascending: true });
      break;
    default:
      query = query.order("criado_em", { ascending: false });
      query = query.order("id", { ascending: true });
  }

  const dados: TarefaRow[] = [];
  for (let inicio = 0; ; inicio += TAMANHO_PAGINA_SUPABASE) {
    const { data, error } = await query.range(
      inicio,
      inicio + TAMANHO_PAGINA_SUPABASE - 1,
    );
    if (error) {
      console.error("Erro ao buscar tarefas:", error);
      return null;
    }

    dados.push(...((data ?? []) as TarefaRow[]));
    if ((data?.length ?? 0) < TAMANHO_PAGINA_SUPABASE) break;
  }

  let lista = dados as TarefaComDados[];

  if (params.medicao === "com_medicao") {
    lista = lista.filter((t) => (t.tarefa_medicoes?.length ?? 0) > 0);
  } else if (params.medicao === "sem_medicao") {
    lista = lista.filter((t) => (t.tarefa_medicoes?.length ?? 0) === 0);
  } else if (params.medicao) {
    lista = lista.filter((t) =>
      t.tarefa_medicoes?.some(
        (tm) =>
          tm.catalogo_precos?.medicoes?.id === params.medicao ||
          tm.catalogo_precos?.medicao_id === params.medicao,
      ),
    );
  }

  return lista;
}

async function buscarOpcoes() {
  const supabase = await createClient();
  const [
    { data: obras, error: erroObras },
    { data: perfis },
    { data: executores },
    { data: plantas, error: erroPlantas },
    { data: tags },
    { data: catalogo },
    { data: medicoes },
    perfil,
  ] = await Promise.all([
    supabase.from("obras").select("id, nome").order("nome"),
    supabase.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("executores").select("id, nome").order("nome"),
    supabase.from("plantas").select("id, nome, obra_id").order("nome"),
    supabase.from("tags_tarefa").select("id, nome").order("nome"),
    supabase.from("catalogo_precos").select("id, nome, unidade, medicoes!inner(id, titulo, obra_id)").order("nome"),
    supabase.from("medicoes").select("id, titulo, obra_id, obras(nome)").order("titulo"),
    perfilJornada(),
  ]);
  return {
    erro: erroObras || erroPlantas,
    usuarioId: perfil.id,
    obras: (obras ?? []) as Pick<ObraRow, "id" | "nome">[],
    responsaveis: (perfis ?? []) as Pick<PerfilRow, "id" | "nome">[],
    supervisores: (perfis ?? []) as Pick<PerfilRow, "id" | "nome">[],
    executores: (executores ?? []) as Pick<ExecutorRow, "id" | "nome">[],
    plantas: (plantas ?? []) as Pick<PlantaRow, "id" | "nome" | "obra_id">[],
    tags: (tags ?? []) as { id: string; nome: string }[],
    catalogoPrecos: (catalogo ?? []) as {
      id: string;
      nome: string;
      unidade: string;
      medicoes: { id: string; titulo: string; obra_id: string };
    }[],
    medicoes: (medicoes ?? []) as {
      id: string;
      titulo: string;
      obra_id: string;
      obras: { nome: string } | null;
    }[],
    podeExcluir: perfil.eGestor,
  };
}

async function buscarPlantaCompleta(plantaId: string) {
  const supabase = await createClient();
  const [{ data: planta }, { data: calibracoes }] = await Promise.all([
    supabase.from("plantas").select("*").eq("id", plantaId).single(),
    supabase.from("planta_calibracoes").select("*").eq("planta_id", plantaId),
  ]);

  if (!planta) return null;

  const url = await urlAssinada(BUCKET_PLANTAS, planta.arquivo_path);
  return {
    planta: planta as PlantaRow,
    calibracoes: (calibracoes ?? []) as PlantaCalibracaoRow[],
    urlPdf: url || "",
  };
}

function mapearTarefasParaPlanta(tarefas: TarefaComDados[]): TarefaPlanta[] {
  return tarefas.map((t) => ({
    id: t.id,
    titulo: t.titulo,
    status: t.status,
    prioridade: t.prioridade,
    aprovacao: t.aprovacao,
    prazo: t.prazo,
    pagina: t.pagina,
    localizacao_tipo: t.localizacao_tipo,
    ponto_x: t.ponto_x,
    ponto_y: t.ponto_y,
    regiao: t.regiao as RegiaoPdf | null,
    localizacao_detalhe: t.localizacao_detalhe as Record<string, unknown> | undefined,
    planta_id: t.planta_id ?? undefined,
    responsavel: t.responsavel,
    executor: t.executor,
    tags_tarefa: t.tags_tarefa,
  }));
}

export default async function TarefasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = Object.fromEntries(Object.entries(await searchParams)
    .map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));

  const statusValido = ["pendente", "em_execucao", "concluido", "aprovado", "reprovado"];
  const prioridadeValida: PrioridadeTarefa[] = ["baixa", "media", "alta", "urgente"];

  const filtrosBase = {
    busca: params.busca,
    obra: params.obra,
    responsavel: params.responsavel,
    supervisor: params.supervisor,
    executor: params.executor,
    status: statusValido.includes(params.status as StatusTarefa)
      ? params.status
      : undefined,
    prioridade: prioridadeValida.includes(params.prioridade as PrioridadeTarefa)
      ? params.prioridade
      : undefined,
    prazo: ["atrasadas", "hoje", "semana", "sem_prazo"].includes(params.prazo ?? "")
      ? params.prazo
      : undefined,
    planta: params.planta,
    pagina: params.pagina,
    tag_id: params.tag,
    localizacao: ["com_local", "sem_local"].includes(params.localizacao ?? "")
      ? params.localizacao
      : undefined,
    medicao: params.medicao,
    ordenar: ["prazo", "prioridade", "criacao"].includes(params.ordenar ?? "")
      ? params.ordenar
      : undefined,
  };

  const [opcoes, tarefasConsultadas] = await Promise.all([
    buscarOpcoes(),
    buscarTarefas(filtrosBase),
  ]);
  const obra = opcoes.obras.find((o) => o.id === params.obra);
  const voltar = retornoJornada(params.voltar, obra ? ["/painel", `/obras/${obra.id}`] : ["/painel"]);
  if (opcoes.erro) return <FalhaConsulta>Não foi possível carregar as obras e plantas. Seus filtros foram mantidos.</FalhaConsulta>;
  if (params.obra && !obra) return <>
    <VoltarJornada href="/obras">Voltar para obras</VoltarJornada>
    <p role="alert">Obra indisponível ou sem acesso. Confira o link com a gestão.</p>
  </>;
  const plantaSelecionada = params.planta
    ? opcoes.plantas.find((planta) => planta.id === params.planta)
    : undefined;
  const plantaCompativel = Boolean(
    plantaSelecionada && (!params.obra || plantaSelecionada.obra_id === params.obra),
  );
  const filtros = {
    ...filtrosBase,
    planta: plantaCompativel ? params.planta : undefined,
  };
  if (params.planta && !plantaCompativel) {
    const atuais = { get: (chave: string) => params[chave] ?? null };
    return <>
      <p role="alert">A planta não está disponível nesta obra. Nenhuma tarefa foi selecionada.</p>
      <VoltarJornada href={atualizarFiltrosTarefas(atuais, { planta: "" })}>Ver tarefas sem o filtro de planta</VoltarJornada>
    </>;
  }
  const tarefas = tarefasConsultadas;
  const dadosPlanta = filtros.planta ? await buscarPlantaCompleta(filtros.planta) : null;
  const { obras, responsaveis, supervisores, executores, plantas, tags, catalogoPrecos, medicoes, podeExcluir } = opcoes;

  const temFiltros = Object.entries(filtros).some(([chave, valor]) => chave !== "obra" && chave !== "ordenar" && valor);

  const tarefasPlanta = tarefas && dadosPlanta ? mapearTarefasParaPlanta(tarefas) : undefined;

  return (
    <div className="space-y-4">
      {(voltar || obra) && <VoltarJornada href={voltar ?? `/obras/${obra?.id}`}>
        {voltar?.startsWith("/painel") ? "Voltar ao painel" : "Voltar à obra"}
      </VoltarJornada>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">Tarefas</h1>
          <p className="text-sm font-medium text-superficie-600">{obra?.nome ?? "Todas as obras"}</p>
        </div>
        {podeExcluir && <div className="flex flex-wrap gap-3">
          <Link href="/tarefas/tags" className="inline-flex min-h-11 items-center text-sm font-medium text-superficie-700">Gerenciar tags</Link>
          <Link href={obra ? `/tarefas/nova?obra=${obra.id}` : "/tarefas/nova"} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-azul-600 px-4 text-sm font-medium text-white">
            <Plus aria-hidden className="size-4" /> Nova tarefa
          </Link>
        </div>}
      </div>

      <Cartao>
        <CartaoConteudo>
          <FiltrosTarefas
            key={params.busca}
            obras={obras}
            responsaveis={responsaveis}
            supervisores={supervisores}
            executores={executores}
            plantas={plantas}
            tags={tags}
            medicoes={medicoes}
          />
        </CartaoConteudo>
      </Cartao>

      {!tarefas ? <FalhaConsulta>Não foi possível carregar as tarefas. Seus filtros foram mantidos.</FalhaConsulta> : <AreaTarefas
        usuarioId={opcoes.usuarioId}
        tarefas={tarefas}
        podeExcluir={podeExcluir}
        temFiltros={temFiltros}
        responsaveis={responsaveis}
        supervisores={supervisores}
        executores={executores}
        tags={tags}
        catalogoPrecos={catalogoPrecos}
        dadosPlanta={dadosPlanta}
        tarefasPlanta={tarefasPlanta}
        paginaInicial={filtros.pagina ? Number(filtros.pagina) : undefined}
      />}
    </div>
  );
}
