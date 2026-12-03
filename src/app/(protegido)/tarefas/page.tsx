import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasAsPaginas } from "@/lib/paginacao";
import { hojeChave, chaveDia, paraData } from "@/lib/datas";
import { endOfWeek } from "date-fns";
import {
  Cartao,
  CartaoConteudo,
  Botao,
  EsqueletoLinha,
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
      valor_unitario: number;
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
  const TAMANHO_PAGINA_SUPABASE = 200;
  const supabase = await createClient();
  const joinTarefaMedicoes = params.medicao === "com_medicao"
    ? "tarefa_medicoes!inner"
    : "tarefa_medicoes";

  let query = supabase
    .from("tarefas")
    .select(
      `*, obras(nome), plantas!tarefas_planta_id_fkey(nome), tags_tarefa(id, nome), responsavel:perfis!tarefas_responsavel_id_fkey(id, nome), executor:executores!tarefas_executor_id_fkey(id, nome), supervisor:perfis!tarefas_supervisor_id_fkey(id, nome), ${joinTarefaMedicoes}(id, catalogo_id, quantidade, catalogo_precos(id, nome, unidade, valor_unitario, medicao_id, medicoes(id, titulo)))`,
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
      console.error("Erro ao buscar itens orcamentarios para a busca de tarefas:", erroItensOrcamento);
    }
    const idsItensOrcamento = (itensOrcamento ?? []).map((item) => item.id);
    let consultaComposicoes = supabase
      .from("composicoes")
      .select("id")
      .or(`codigo.ilike.%${buscaEscapada}%,nome.ilike.%${buscaEscapada}%`);
    if (params.obra) consultaComposicoes = consultaComposicoes.eq("obra_id", params.obra);
    const { data: composicoesEncontradas, error: erroComposicoes } = await consultaComposicoes;
    if (erroComposicoes && params.obra) {
      console.error("Erro ao buscar composicoes para a busca de tarefas:", erroComposicoes);
    }
    const idsComposicoes = (composicoesEncontradas ?? []).map((composicao) => composicao.id);
    const { data: itensPorComposicao } = idsComposicoes.length > 0
      ? await supabase
          .from("orcamento_itens")
          .select("id")
          .in("composicao_id", idsComposicoes)
          .eq("ativo", true)
          .eq("tipo", "item")
      : { data: [] as { id: string }[] };
    const idsItens = [...new Set([
      ...idsItensOrcamento,
      ...(itensPorComposicao ?? []).map((item) => item.id),
    ])];
    const { data: vinculosLegados } = idsItens.length > 0
      ? await supabase.from("catalogo_precos").select("id").in("orcamento_item_id", idsItens)
      : { data: [] as { id: string }[] };
    const catalogoIds = (itensOrcamento ?? []).flatMap((item) =>
      (item.catalogo_precos_orcamento_itens ?? []).map((vinculo) => vinculo.catalogo_id),
    );
    catalogoIds.push(...(vinculosLegados ?? []).map((item) => item.id));
    if (idsItens.length > 0) {
      const { data: vinculos } = await supabase
        .from("catalogo_precos_orcamento_itens")
        .select("catalogo_id")
        .in("orcamento_item_id", idsItens);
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
          continue;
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
  if (params.status) query = query.eq("status", params.status as StatusTarefa);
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

  let dados: TarefaRow[];
  try {
    dados = await buscarTodasAsPaginas<TarefaRow>(
      TAMANHO_PAGINA_SUPABASE,
      async (inicio, fim) => {
        const { data, error } = await query.range(inicio, fim);
        if (error) {
          console.error("Erro ao buscar tarefas:", error);
          throw new Error("Erro ao buscar tarefas", { cause: error });
        }
        return (data ?? []) as TarefaRow[];
      },
    );
  } catch {
    return [];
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
    { data: obras },
    { data: perfis },
    { data: executores },
    { data: plantas },
    { data: tags },
    { data: catalogo },
    { data: medicoes },
    {
      data: { user },
    },
  ] = await Promise.all([
    supabase.from("obras").select("id, nome").order("nome"),
    supabase.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("executores").select("id, nome").order("nome"),
    supabase.from("plantas").select("id, nome, obra_id").order("nome"),
    supabase.from("tags_tarefa").select("id, nome").order("nome"),
    supabase.from("catalogo_precos").select("id, nome, unidade, medicoes!inner(id, titulo, obra_id)").order("nome"),
    supabase.from("medicoes").select("id, titulo, obra_id, obras(nome)").order("titulo"),
    supabase.auth.getUser(),
  ]);

  let papel = "";
  if (user) {
    const { data: perfil } = await supabase
      .from("perfis")
      .select("papel")
      .eq("id", user.id)
      .single();
    papel = perfil?.papel ?? "";
  }

  return {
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
    podeExcluir: papel === "admin" || papel === "gestor",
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

async function TarefasResultados({
  params,
  opcoes,
}: {
  params: Record<string, string | undefined>;
  opcoes: Awaited<ReturnType<typeof buscarOpcoes>>;
}) {
  const tarefas = await buscarTarefas(params);
  const dadosPlanta = params.planta ? await buscarPlantaCompleta(params.planta) : null;
  const tarefasPlanta = dadosPlanta ? mapearTarefasParaPlanta(tarefas) : undefined;

  return (
    <AreaTarefas
      tarefas={tarefas}
      podeExcluir={opcoes.podeExcluir}
      temFiltros={Object.values(params).some(Boolean)}
      responsaveis={opcoes.responsaveis}
      supervisores={opcoes.supervisores}
      executores={opcoes.executores}
      tags={opcoes.tags}
      catalogoPrecos={opcoes.catalogoPrecos}
      dadosPlanta={dadosPlanta}
      tarefasPlanta={tarefasPlanta}
      paginaInicial={params.pagina ? Number(params.pagina) : undefined}
    />
  );
}

function TarefasResultadosFallback() {
  return (
    <Cartao>
      <CartaoConteudo className="space-y-3 p-4">
        <EsqueletoLinha className="h-8 w-full" />
        <EsqueletoLinha className="h-8 w-full" />
        <EsqueletoLinha className="h-8 w-3/4" />
      </CartaoConteudo>
    </Cartao>
  );
}

export default async function TarefasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const opcoes = await buscarOpcoes();
  const plantaSelecionada = params.planta
    ? opcoes.plantas.find((planta) => planta.id === params.planta)
    : undefined;
  const plantaCompativel = Boolean(
    plantaSelecionada && (!params.obra || plantaSelecionada.obra_id === params.obra),
  );
  if (params.planta && !plantaCompativel) {
    const parametrosNormalizados = new URLSearchParams();
    for (const [chave, valor] of Object.entries(params)) {
      if (chave !== "planta" && valor) parametrosNormalizados.set(chave, valor);
    }
    const queryNormalizada = parametrosNormalizados.toString();
    redirect(queryNormalizada ? `/tarefas?${queryNormalizada}` : "/tarefas");
  }

  const statusValido: StatusTarefa[] = ["pendente", "em_execucao", "concluido"];
  const prioridadeValida: PrioridadeTarefa[] = ["baixa", "media", "alta", "urgente"];
  const filtros = {
    busca: params.busca,
    obra: params.obra,
    responsavel: params.responsavel,
    supervisor: params.supervisor,
    executor: params.executor,
    status: statusValido.includes(params.status as StatusTarefa) ? params.status : undefined,
    prioridade: prioridadeValida.includes(params.prioridade as PrioridadeTarefa) ? params.prioridade : undefined,
    prazo: ["atrasadas", "hoje", "semana", "sem_prazo"].includes(params.prazo ?? "") ? params.prazo : undefined,
    planta: plantaCompativel ? params.planta : undefined,
    pagina: params.pagina,
    tag_id: params.tag,
    localizacao: ["com_local", "sem_local"].includes(params.localizacao ?? "") ? params.localizacao : undefined,
    medicao: params.medicao,
    ordenar: ["prazo", "prioridade", "criacao"].includes(params.ordenar ?? "") ? params.ordenar : undefined,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">Tarefas</h1>
          <p className="mt-1 text-sm text-superficie-500">
            Acompanhe e gerencie as tarefas dos canteiros.
          </p>
        </div>
        <div className="flex gap-2">
          {opcoes.podeExcluir && (
            <Link href="/tarefas/tags">
              <Botao variante="secundario">Gerenciar tags</Botao>
            </Link>
          )}
          <Link href="/tarefas/nova">
            <Botao variante="primario">
              <Plus className="h-4 w-4" />
              Nova tarefa
            </Botao>
          </Link>
        </div>
      </div>

      <Cartao>
        <CartaoConteudo>
          <FiltrosTarefas
            obras={opcoes.obras}
            responsaveis={opcoes.responsaveis}
            supervisores={opcoes.supervisores}
            executores={opcoes.executores}
            plantas={opcoes.plantas}
            tags={opcoes.tags}
            medicoes={opcoes.medicoes}
          />
        </CartaoConteudo>
      </Cartao>

      <Suspense fallback={<TarefasResultadosFallback />}>
        <TarefasResultados params={filtros} opcoes={opcoes} />
      </Suspense>
    </div>
  );
}
