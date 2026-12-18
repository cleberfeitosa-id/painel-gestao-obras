import { AvancoOrcamento } from "@/features/bim/avanco-orcamento";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import Link from "next/link";
import { perfilJornada } from "@/lib/perfil-jornada";
import { retornoJornada } from "@/lib/jornada-obras";
import { etapaTarefa, evidenciasObrigatorias } from "@/lib/execucao-tarefa";
import { FalhaConsulta, VoltarJornada } from "@/components/obras/jornada";
import { EtapaTarefa } from "@/components/tarefas/etapa-tarefa";
import {
  MapPin,
  MessageSquare,
  Paperclip,
  Calendar,
  Building2,
  Pencil,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { STATUS_TAREFA, PRIORIDADE_TAREFA, APROVACAO_TAREFA } from "@/lib/domain/rotulos";
import { situacaoPrazo, formatarData, formatarDataHora } from "@/lib/datas";
import { urlsAssinadas, urlAssinada, BUCKET_ANEXOS, BUCKET_PLANTAS } from "@/lib/armazenamento";
import {
  Cartao,
  CartaoCabecalho,
  CartaoTitulo,
  CartaoConteudo,
  Etiqueta,
} from "@/components/ui";
import { ancoraIfc } from "@/features/bim/selecao-integrada";
import { Comentarios } from "@/components/tarefas/comentarios";
import { Anexos } from "@/components/tarefas/anexos";
import { BotaoExcluirTarefa } from "@/components/tarefas/botao-excluir-tarefa";
import { BotaoDuplicarTarefa } from "@/components/tarefas/botao-duplicar-tarefa";
import { MiniVisualizadorPlantaDinamico } from "@/components/tarefas/mini-visualizador-planta-dinamico";
import type { TarefaPlanta } from "@/components/plantas/tipos";
import type {
  TarefaRow,
  PerfilRow,
  ObraRow,
  ExecutorRow,
  TarefaComentarioRow,
  TarefaAnexoRow,
  RegiaoPdf,
} from "@/lib/supabase/database.types";

interface TarefaComDados extends Omit<TarefaRow, "avaliado_por"> {
  obras: Pick<ObraRow, "id" | "nome">;
  responsavel: Pick<PerfilRow, "id" | "nome"> | null;
  executor: Pick<ExecutorRow, "id" | "nome"> | null;
  supervisor: Pick<PerfilRow, "id" | "nome"> | null;
  avaliado_por: Pick<PerfilRow, "id" | "nome"> | null;
}

interface ComentarioComAutor extends TarefaComentarioRow {
  autor: Pick<PerfilRow, "id" | "nome"> | null;
}

interface AnexoComAutor extends TarefaAnexoRow {
  enviado_por_nome: string | null;
}

const COR_PRAZO: Record<string, string> = {
  atrasado: "text-perigo",
  hoje: "text-aviso",
  proximo: "text-aviso",
  ok: "text-superficie-500",
  sem_prazo: "text-superficie-400",
};

async function buscarTarefa(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tarefas")
    .select(
      "*, obras!inner(id, nome), responsavel:perfis!tarefas_responsavel_id_fkey(id, nome), executor:executores!tarefas_executor_id_fkey(id, nome), supervisor:perfis!tarefas_supervisor_id_fkey(id, nome), avaliado_por:perfis!tarefas_avaliado_por_fkey(id, nome)",
    )
    .eq("id", id)
    .maybeSingle();
  return { tarefa: data as TarefaComDados | null, error };
}

async function buscarComplementos(id: string) {
  const supabase = await createClient();
  const [{ data: comentarios, error: erroComentarios }, { data: anexos, error: erroAnexos }] = await Promise.all([
    supabase
      .from("tarefa_comentarios")
      .select("*, autor:perfis!tarefa_comentarios_autor_id_fkey(id, nome)")
      .eq("tarefa_id", id)
      .order("criado_em", { ascending: true }),
    supabase
      .from("tarefa_anexos")
      .select("*, enviado_por_nome:perfis!tarefa_anexos_enviado_por_fkey(nome)")
      .eq("tarefa_id", id)
      .order("criado_em", { ascending: true }),
  ]);

  const anexosLista: AnexoComAutor[] = (anexos ?? []).map((a) => {
    const anexoItem = a as TarefaAnexoRow & {
      enviado_por_nome?: { nome?: string | null } | string | null;
    };
    let nome: string | null = null;
    if (anexoItem.enviado_por_nome) {
      if (typeof anexoItem.enviado_por_nome === "object") {
        nome = anexoItem.enviado_por_nome.nome ?? null;
      } else if (typeof anexoItem.enviado_por_nome === "string") {
        nome = anexoItem.enviado_por_nome;
      }
    }
    return {
      ...anexoItem,
      enviado_por_nome: nome,
    };
  });
  const caminhosAnexos = anexosLista.map((a) => a.caminho).filter(Boolean);
  const urlsMap = await urlsAssinadas(BUCKET_ANEXOS, caminhosAnexos).catch(
    () => new Map<string, string>(),
  );
  const urlsRecord: Record<string, string> = {};
  urlsMap.forEach((v, k) => {
    urlsRecord[k] = v;
  });

  return {
    erroComentarios, erroAnexos,
    semUrl: anexosLista.some((a) => !urlsRecord[a.caminho]),
    comentarios: (comentarios ?? []) as ComentarioComAutor[],
    anexos: anexosLista,
    urls: urlsRecord,
  };
}

async function buscarDadosPlantaTarefa(plantaId: string, pagina: number) {
  const supabase = await createClient();
  const [{ data: planta }, { data: tarefasPlanta }] = await Promise.all([
    supabase
      .from("plantas")
      .select("id, nome, arquivo_path")
      .eq("id", plantaId)
      .single(),
    supabase
      .from("tarefas")
      .select(
        "id, titulo, status, prioridade, aprovacao, prazo, pagina, localizacao_tipo, ponto_x, ponto_y, regiao, localizacao_detalhe, responsavel:perfis!tarefas_responsavel_id_fkey(nome), executor:executores!tarefas_executor_id_fkey(id, nome), tags_tarefa(id, nome)",
      )
      .eq("planta_id", plantaId)
      .eq("pagina", pagina),
  ]);

  if (!planta) return null;

  const urlPdf = await urlAssinada(BUCKET_PLANTAS, planta.arquivo_path);
  if (!urlPdf) return null;

  const tarefasFormatadas: TarefaPlanta[] = (tarefasPlanta ?? []).map((t) => ({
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
    localizacao_detalhe: t.localizacao_detalhe as TarefaPlanta["localizacao_detalhe"],
    responsavel: t.responsavel,
    executor: t.executor,
    tags_tarefa: t.tags_tarefa,
  }));

  return {
    plantaId: planta.id,
    plantaNome: planta.nome,
    urlPdf,
    tarefas: tarefasFormatadas,
  };
}

function formatarTextoLocalizacao(tarefa: {
  localizacao_tipo: string;
  localizacao_detalhe?: unknown;
  ponto_x?: number | null;
  ponto_y?: number | null;
  regiao?: unknown;
}) {
  const detalhe = tarefa.localizacao_detalhe as Record<string, unknown> | null;
  if (tarefa.localizacao_tipo === "ponto") {
    return `Ponto (x: ${tarefa.ponto_x?.toFixed(2)}, y: ${tarefa.ponto_y?.toFixed(2)})`;
  }
  if (tarefa.localizacao_tipo === "regiao") {
    const vertices = (tarefa.regiao as { vertices?: unknown[] } | null)?.vertices;
    return `Região com ${vertices?.length ?? 0} vértices`;
  }
  if (tarefa.localizacao_tipo === "distancia") {
    const comp = typeof detalhe?.comprimento === "number" ? detalhe.comprimento : null;
    return `Distância linear: ${comp != null ? `${comp.toFixed(2)} m` : "Trecho medido"}`;
  }
  if (tarefa.localizacao_tipo === "circuito") {
    const circ = detalhe?.circuito;
    const comp = typeof detalhe?.comprimento === "number" ? detalhe.comprimento : null;
    return `Circuito ${circ ? `"${circ}"` : ""} (${comp != null ? `${comp.toFixed(2)} m` : "Trecho"})`;
  }
  if (tarefa.localizacao_tipo === "area") {
    const ar = typeof detalhe?.area === "number" ? detalhe.area : null;
    return `Área medida: ${ar != null ? `${ar.toFixed(2)} m²` : "Polígono delimitado"}`;
  }
  if (tarefa.localizacao_tipo === "descida") {
    const comp = typeof detalhe?.comprimento === "number" ? detalhe.comprimento : null;
    return `Descida/Subida Vertical (${comp != null ? `Δ=${comp.toFixed(2)} m` : "trecho vertical"})`;
  }
  return "Localização na planta";
}

export default async function DetalheTarefaPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ voltar?: string }>;
}) {
  const { id } = await params;
  const { voltar } = await searchParams;
  const [{ tarefa, error }, usuario] = await Promise.all([buscarTarefa(id), perfilJornada()]);
  if (!tarefa) return <>
    <VoltarJornada href={retornoJornada(voltar, ["/tarefas", "/painel"]) ?? "/tarefas"}>Voltar</VoltarJornada>
    {error ? <FalhaConsulta>Não foi possível carregar a tarefa.</FalhaConsulta>
      : <p role="alert">Tarefa indisponível ou sem acesso. Confira o link com a gestão.</p>}
  </>;
  const complementos = await buscarComplementos(id);
  const origem = retornoJornada(voltar, ["/tarefas", "/painel", `/obras/${tarefa.obra_id}`]);
  const retorno = origem ?? (tarefa.localizacao_tipo !== "nenhuma" && tarefa.planta_id
    ? `/obras/${tarefa.obra_id}/plantas/${tarefa.planta_id}` : "/tarefas");
  const ancora = ancoraIfc.safeParse(tarefa.ancora_ifc);

  const dadosPlanta =
    tarefa.localizacao_tipo !== "nenhuma" && tarefa.planta_id && tarefa.pagina
      ? await buscarDadosPlantaTarefa(tarefa.planta_id, tarefa.pagina)
      : null;

  const supabase = await createClient();
  const { data: plantasObra } =
    !dadosPlanta && tarefa.obra_id
      ? await supabase
          .from("plantas")
          .select("id, nome")
          .eq("obra_id", tarefa.obra_id)
          .order("criado_em")
      : { data: null };

  const prazoInfo = situacaoPrazo(tarefa.prazo, tarefa.status === "concluido");
  const podeEscrever = usuario.eGestor || tarefa.responsavel_id === usuario.id;
  const etapa = etapaTarefa(tarefa);
  const podeAvaliar = tarefa.supervisor_id === usuario.id;
  const requisitos = evidenciasObrigatorias(tarefa, complementos.anexos);
  const avaliacao = etapa === "aprovada" || etapa === "correcao";
  const rotulo = etapa === "revisao" ? "Aguardando aprovação" : avaliacao
    ? APROVACAO_TAREFA[tarefa.aprovacao].rotulo : STATUS_TAREFA[tarefa.status].rotulo;

  return (
    <div className="min-w-0 max-w-full space-y-5">
      <div>
        <VoltarJornada href={retorno}>
          {retorno.startsWith("/tarefas") ? "Voltar para tarefas" : retorno.startsWith("/painel") ? "Voltar ao painel" : origem ? "Voltar à obra" : "Voltar para a planta"}
        </VoltarJornada>
        <div><Link href={`/obras/${tarefa.obra_id}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-superficie-700 hover:underline">
          <Building2 aria-hidden className="size-4 shrink-0" />{tarefa.obras.nome}
        </Link></div>
        <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="min-w-0 text-2xl font-bold text-superficie-900 break-words">
                {tarefa.titulo}
              </h1>
              <Etiqueta className={PRIORIDADE_TAREFA[tarefa.prioridade].classe}>
                Prioridade {PRIORIDADE_TAREFA[tarefa.prioridade].rotulo.toLowerCase()}
              </Etiqueta>
            </div>
            <p className="mt-2 text-sm text-superficie-600">Responsável: {tarefa.responsavel?.nome ?? "Não definido"} · <span className={COR_PRAZO[prazoInfo.situacao]}>{prazoInfo.texto}</span></p>
          </div>
          {podeEscrever && (
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/tarefas/${tarefa.id}/editar`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borda px-4 text-sm font-medium">
                  <Pencil className="h-4 w-4" />
                  Editar
              </Link>
              {usuario.eGestor && (
                <>
                  <BotaoDuplicarTarefa
                    tarefaId={tarefa.id}
                    titulo={tarefa.titulo}
                  />
                  <BotaoExcluirTarefa
                    tarefaId={tarefa.id}
                    titulo={tarefa.titulo}
                    redirecionarAposExcluir={retorno}
                  />
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="grid min-w-0 max-w-full gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-start-3 lg:row-start-1">
          <Cartao className="lg:sticky lg:top-20">
            <CartaoCabecalho>
              <CartaoTitulo>{etapa === "revisao" || etapa === "aprovada" ? "Aprovação" : "Execução"}</CartaoTitulo>
            </CartaoCabecalho>
            <CartaoConteudo className="space-y-3 break-words text-sm">
              <div role="status"><Etiqueta className={avaliacao ? APROVACAO_TAREFA[tarefa.aprovacao].classe : STATUS_TAREFA[tarefa.status].classe}>{rotulo}</Etiqueta></div>
              <p>Supervisor: {tarefa.supervisor?.nome ?? "Não definido"}</p>
              {tarefa.concluida_em && <p>Concluída em {formatarDataHora(tarefa.concluida_em)}</p>}
              {tarefa.avaliado_por && tarefa.avaliado_em && <p>Avaliada por {tarefa.avaliado_por.nome} em {formatarDataHora(tarefa.avaliado_em)}</p>}
              {etapa === "correcao" && <p className="break-words rounded-lg bg-perigo/5 p-3 text-perigo">Motivo da reprovação: {tarefa.motivo_reprovacao}</p>}
              {complementos.erroAnexos || complementos.semUrl ? <p role="alert">Confira a disponibilidade das evidências abaixo antes de prosseguir.</p> : requisitos.length ? <ul className="divide-y divide-borda border-y border-borda">
                {requisitos.map((r) => <li key={r.rotulo} className="flex justify-between gap-2 py-2">
                  {r.rotulo}<span className={r.presente ? "text-sucesso" : "text-perigo"}>{r.presente ? "Anexado" : "Faltando"}</span>
                </li>)}
              </ul> : <p className="text-superficie-600">Nenhuma evidência obrigatória.</p>}
              <EtapaTarefa key={tarefa.atualizado_em} id={tarefa.id} titulo={tarefa.titulo} versao={tarefa.atualizado_em}
                etapa={etapa} supervisor={tarefa.supervisor?.nome ?? null}
                podeEscrever={podeEscrever} podeAvaliar={podeAvaliar} podeReverter={usuario.eGestor || podeAvaliar}
                falta={requisitos.filter((r) => !r.presente).map((r) => r.rotulo)}
                anexos={complementos.anexos.map((a) => a.id)} indisponivel={!!complementos.erroAnexos || complementos.semUrl} />
            </CartaoConteudo>
          </Cartao>
        </div>
        <div className="min-w-0 space-y-5 lg:col-span-2 lg:row-start-1">
          <Cartao>
            <CartaoCabecalho>
              <div className="flex items-center gap-2">
                <Paperclip className="h-5 w-5 text-superficie-400" />
                <CartaoTitulo>Evidências{!complementos.erroAnexos && ` (${complementos.anexos.length})`}</CartaoTitulo>
              </div>
            </CartaoCabecalho>
            <CartaoConteudo>
              {complementos.semUrl && <FalhaConsulta>Alguns anexos não estão disponíveis para conferência.</FalhaConsulta>}
              {complementos.erroAnexos ? <FalhaConsulta>Não foi possível carregar os anexos.</FalhaConsulta> : <Anexos
                tarefaId={tarefa.id}
                anexos={complementos.anexos}
                urls={complementos.urls}
                usuarioId={usuario.id}
                podeEscrever={podeEscrever}
              />}
            </CartaoConteudo>
          </Cartao>
      {visualizadorAtivo(tarefa.obra_id) && ancora.success && (
        <Link className="block rounded-xl border border-emerald-200 bg-emerald-50 p-4 font-medium text-emerald-900"
          href={`/obras/${tarefa.obra_id}/bim?tarefaIfc=${tarefa.id}`}>
          Retomar seleção no IFC · {ancora.data.modelo} · {ancora.data.pecas.length === 1 ? "1 peça" : ancora.data.pecas.length + " peças"} →
        </Link>
      )}
      {usuario.financeiro && visualizadorAtivo(tarefa.obra_id) && <AvancoOrcamento obra={tarefa.obra_id} tarefa={tarefa.id} />}

          <Cartao className="min-w-0 overflow-hidden">
            <CartaoCabecalho>
              <CartaoTitulo>Informações</CartaoTitulo>
            </CartaoCabecalho>
            <CartaoConteudo className="min-w-0 max-w-full overflow-hidden">
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Executor
                  </dt>
                  <dd className="mt-1 text-sm text-superficie-900">
                    {tarefa.executor ? tarefa.executor.nome : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Data planejada
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 text-sm text-superficie-900">
                    <Calendar className="h-4 w-4 text-superficie-400" />
                    {formatarData(tarefa.data_planejada)}
                  </dd>
                </div>
              </dl>

              {tarefa.descricao && (
                <div className="mt-4 border-t border-borda pt-4">
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Descrição
                  </dt>
                  <dd className="mt-1 text-sm leading-relaxed text-superficie-700 whitespace-pre-wrap font-sans">
                    {tarefa.descricao}
                  </dd>
                </div>
              )}

              {tarefa.localizacao_tipo !== "nenhuma" && tarefa.planta_id ? (
                <div className="mt-4 border-t border-borda pt-4 min-w-0 max-w-full">
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Localização na planta
                  </dt>
                  <dd className="mt-1">
                    <Link
                      href={`/obras/${tarefa.obra_id}/plantas/${tarefa.planta_id}?associar=${tarefa.id}`}
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-azul-600 hover:text-azul-700"
                      title="Abrir no visualizador completo"
                    >
                      <MapPin className="h-4 w-4 shrink-0" />
                      <span>{formatarTextoLocalizacao(tarefa)}</span>
                      {tarefa.pagina ? ` - página ${tarefa.pagina}` : ""}
                    </Link>
                  </dd>

                  {dadosPlanta && (
                    <div className="mt-3 w-full min-w-0 max-w-full overflow-hidden">
                      <MiniVisualizadorPlantaDinamico
                        obraId={tarefa.obra_id}
                        plantaId={dadosPlanta.plantaId}
                        plantaNome={dadosPlanta.plantaNome}
                        urlPdf={dadosPlanta.urlPdf}
                        pagina={tarefa.pagina ?? 1}
                        tarefaAtualId={tarefa.id}
                        tarefas={dadosPlanta.tarefas}
                        podeEditar={podeEscrever}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-4 border-t border-borda pt-4 min-w-0 max-w-full">
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Localização na planta
                  </dt>
                  <dd className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-superficie-500">Sem localização vinculada</span>
                    {podeEscrever && plantasObra && plantasObra.length > 0 && (
                      <Link
                        href={`/obras/${tarefa.obra_id}/plantas/${plantasObra[0].id}?associar=${tarefa.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-azul-200 bg-azul-50 px-3 py-1.5 text-xs font-medium text-azul-700 hover:bg-azul-100 hover:border-azul-300 transition-colors"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Definir localização no mapa
                      </Link>
                    )}
                  </dd>
                </div>
              )}
            </CartaoConteudo>
          </Cartao>

          <Cartao>
            <CartaoCabecalho>
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-superficie-400" />
                <CartaoTitulo>Comentários</CartaoTitulo>
              </div>
            </CartaoCabecalho>
            <CartaoConteudo>
              {complementos.erroComentarios ? <FalhaConsulta>Comentários indisponíveis.</FalhaConsulta> : <Comentarios
                tarefaId={tarefa.id}
                comentarios={complementos.comentarios}
                usuarioId={usuario.id}
                eAdmin={usuario.eAdmin}
              />}
            </CartaoConteudo>
          </Cartao>

        </div>
      </div>
    </div>
  );
}
