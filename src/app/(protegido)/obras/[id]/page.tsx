import { perfilJornada } from "@/lib/perfil-jornada";
import { FalhaConsulta, LinkJornada, RetomarPosicao, VoltarJornada } from "@/components/obras/jornada";
import { retornoJornada } from "@/lib/jornada-obras";
import { IndicePlantas } from "@/components/plantas/indice-plantas";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import Link from "next/link";
import {
  ListChecks,
  Box,
  Pencil,
  Plus,
  MapPin,
  FileText,
  Clock,
  Hammer,
  Users,
  Ruler,
  Layers,
  ArrowRight,
  TrendingUp,
  Calculator,
  ShoppingCart,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { STATUS_OBRA, PRIORIDADE_TAREFA } from "@/lib/domain/rotulos";
import { formatarData, situacaoPrazo, hojeChave } from "@/lib/datas";
import { formatarMoeda } from "@/lib/utils";
import {
  Cartao,
  CartaoCabecalho,
  CartaoTitulo,
  CartaoConteudo,
  Etiqueta,
  EstadoVazio,
  Botao,
  Avatar,
} from "@/components/ui";
import type {
  ObraRow,
  PerfilRow,
  PlantaRow,
  TarefaRow,
  MedicaoRow,
} from "@/lib/supabase/database.types";

interface ObraComResponsavel extends ObraRow {
  responsavel: Pick<PerfilRow, "id" | "nome"> | null;
}

interface TarefaComObra extends TarefaRow {
  obras: { nome: string };
}

async function buscarObra(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("obras")
    .select("*, responsavel:perfis!obras_responsavel_id_fkey(id, nome)")
    .eq("id", id)
    .maybeSingle();
  return { obra: data as ObraComResponsavel | null, error };
}

async function buscarDados(id: string, financeiro: boolean) {
  const supabase = await createClient();
  const hoje = hojeChave();

  const [
    { data: plantas },
    { data: tarefasRecentes, error: erroRecentes },
    { count: countTotalTarefas },
    { count: countTarefasConcluidas },
    { count: countTarefasExecucao },
    { count: countTarefasPendentes },
    { count: countTarefasAtrasadas },
    { count: aValidar },
    { count: aprovadas },
    { count: reprovadas },
    { data: medicoes },
    { count: countLevantamentos },
  ] = await Promise.all([
    supabase
      .from("plantas")
      .select("*")
      .eq("obra_id", id)
      .order("criado_em", { ascending: false }),
    supabase
      .from("tarefas")
      .select("*, obras!inner(nome)")
      .eq("obra_id", id)
      .order("criado_em", { ascending: false })
      .limit(8),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("obra_id", id),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("obra_id", id)
      .eq("status", "concluido"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("obra_id", id)
      .eq("status", "em_execucao").eq("aprovacao", "pendente"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("obra_id", id)
      .eq("status", "pendente").eq("aprovacao", "pendente"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("obra_id", id)
      .neq("status", "concluido")
      .lt("prazo", hoje),
    supabase.from("tarefas").select("id", { count: "exact", head: true })
      .eq("obra_id", id).eq("status", "concluido").eq("aprovacao", "pendente"),
    supabase.from("tarefas").select("id", { count: "exact", head: true })
      .eq("obra_id", id).eq("aprovacao", "aprovado"),
    supabase.from("tarefas").select("id", { count: "exact", head: true })
      .eq("obra_id", id).eq("aprovacao", "reprovado"),
    financeiro ? supabase
      .from("medicoes")
      .select("id, titulo, valor_contrato")
      .eq("obra_id", id)
      .order("criado_em", { ascending: true }) : { data: null },
    supabase
      .from("levantamentos")
      .select("*", { count: "exact", head: true })
      .eq("obra_id", id),
  ]);

  let totalContratoMedicoes = 0;
  let totalExecutadoMedicoes = 0;
  let totalPagoMedicoes = 0;

  const medicoesLista = (medicoes ?? []) as MedicaoRow[];
  if (medicoesLista.length > 0) {
    const valoresCalculados = await Promise.all(
      medicoesLista.map(async (m) => {
        const [{ data: vExec }, { data: vPago }] = await Promise.all([
          supabase.rpc("valor_executado_medicao", { p_medicao_id: m.id }),
          supabase.rpc("valor_pago_medicao", { p_medicao_id: m.id }),
        ]);
        return {
          contrato: Number(m.valor_contrato) || 0,
          executado: Number(vExec) || 0,
          pago: Number(vPago) || 0,
        };
      }),
    );

    for (const v of valoresCalculados) {
      totalContratoMedicoes += v.contrato;
      totalExecutadoMedicoes += v.executado;
      totalPagoMedicoes += v.pago;
    }
  }

  return {
    plantas: (plantas ?? []) as PlantaRow[],
    erroRecentes,
    tarefas: (tarefasRecentes ?? []) as TarefaComObra[],
    estatisticasTarefas: {
      indisponivel: [countTotalTarefas, countTarefasConcluidas, countTarefasExecucao,
        countTarefasPendentes, countTarefasAtrasadas, aValidar, aprovadas, reprovadas].includes(null),
      aValidar, aprovadas, reprovadas,
      total: countTotalTarefas ?? 0,
      concluidas: countTarefasConcluidas ?? 0,
      emExecucao: countTarefasExecucao ?? 0,
      pendentes: countTarefasPendentes ?? 0,
      atrasadas: countTarefasAtrasadas ?? 0,
    },
    resumoFinanceiro: {
      quantidadeMedicoes: medicoesLista.length,
      totalContrato: totalContratoMedicoes,
      totalExecutado: totalExecutadoMedicoes,
      totalPago: totalPagoMedicoes,
      saldo: totalContratoMedicoes - totalPagoMedicoes,
    },
    totalLevantamentos: countLevantamentos ?? 0,
  };
}

export default async function DetalheObraPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ voltar?: string }>;
}) {
  const { id } = await params;
  const voltar = retornoJornada((await searchParams).voltar, ["/obras", "/painel"]) ?? "/obras";
  const retorno = <VoltarJornada href={voltar}>{voltar.startsWith("/painel") ? "Voltar ao painel" : "Voltar para obras"}</VoltarJornada>;
  const [{ obra, error }, perfil] = await Promise.all([buscarObra(id), perfilJornada()]);
  if (!obra) return <>{retorno}{error
    ? <FalhaConsulta>Não foi possível carregar a obra.</FalhaConsulta>
    : <p role="alert">Obra indisponível ou sem acesso. Confira o link com a gestão.</p>}</>;
  const { plantas, tarefas, estatisticasTarefas, resumoFinanceiro, totalLevantamentos, erroRecentes } =
    await buscarDados(id, perfil.financeiro);
  const podeMedir = perfil.eGestor;
  const filas = [
    ["Não iniciadas", "status=pendente", estatisticasTarefas.pendentes],
    ["Em execução", "status=em_execucao", estatisticasTarefas.emExecucao],
    ["Atrasadas", "prazo=atrasadas", estatisticasTarefas.atrasadas],
    ["Reprovadas", "status=reprovado", estatisticasTarefas.reprovadas],
    ["Aguardando aprovação", "status=concluido", estatisticasTarefas.aValidar],
    ["Aprovadas", "status=aprovado", estatisticasTarefas.aprovadas],
  ] as const;
  const totalTarefas = estatisticasTarefas.total;
  const percentualConcluido =
    totalTarefas > 0
      ? Math.round((estatisticasTarefas.concluidas / totalTarefas) * 100)
      : 0;

  const percentualFinanceiro =
    resumoFinanceiro.totalContrato > 0
      ? Math.min(
          100,
          Math.round(
            (resumoFinanceiro.totalExecutado / resumoFinanceiro.totalContrato) *
              100,
          ),
        )
      : null;

  const statusInfo = STATUS_OBRA[obra.status];

  return (
    <div className="space-y-6">
      <div>
        <RetomarPosicao />
        {retorno}
        <div className="mt-2 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="break-words text-2xl font-bold text-superficie-900">
                {obra.nome}
              </h1>
              <Etiqueta className={statusInfo.classe}>
                {statusInfo.rotulo}
              </Etiqueta>
            </div>
            {obra.codigo && (
              <p className="mt-1 text-sm text-superficie-500">{obra.codigo}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LinkJornada href={`/tarefas?obra=${obra.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-azul-600 px-4 text-sm font-medium text-white hover:bg-azul-700">
              <ListChecks aria-hidden className="size-4" /> Ver tarefas
            </LinkJornada>
            {perfil.eGestor && <Link href={`/tarefas/nova?obra=${obra.id}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borda px-4 text-sm font-medium">
              <Plus aria-hidden className="size-4" /> Nova tarefa
            </Link>}
            {visualizadorAtivo(obra.id) && <LinkJornada href={`/obras/${obra.id}/bim`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borda px-4 text-sm font-medium">
              <Box aria-hidden className="size-4" /> Modelo IFC
            </LinkJornada>}
          </div>
        </div>
      </div>

      <Cartao>
        <CartaoConteudo className="space-y-3 px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Tarefas da obra</h2>
            {!estatisticasTarefas.indisponivel && <span className="text-sm text-superficie-600">
              {totalTarefas ? `${estatisticasTarefas.concluidas} de ${totalTarefas} concluídas (${percentualConcluido}%)` : "Nenhuma tarefa cadastrada"}
            </span>}
          </div>
          {estatisticasTarefas.indisponivel ? <FalhaConsulta>Contagem de tarefas indisponível.</FalhaConsulta> : totalTarefas > 0 && <>
            <div className="h-2 overflow-hidden rounded-full bg-superficie-100">
              <div className="h-full bg-sucesso" style={{ width: `${percentualConcluido}%` }} />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              {filas.map(([rotulo, filtro, quantidade]) => (
                <LinkJornada key={filtro} href={`/tarefas?obra=${obra.id}&${filtro}`}
                  className="flex flex-col justify-between rounded-lg bg-superficie-50 p-3 text-sm text-superficie-700 hover:bg-azul-50 hover:text-azul-800">
                  {rotulo}
                  <span className={`text-xl font-semibold tabular-nums ${filtro === "prazo=atrasadas" && quantidade ? "text-perigo" : "text-superficie-900"}`}>{quantidade}</span>
                </LinkJornada>
              ))}
            </div>
            <p className="text-xs text-superficie-600">Atrasadas são tarefas abertas com prazo vencido. Concluir a execução não significa aprovar.</p>
          </>}
        </CartaoConteudo>
      </Cartao>

      <nav aria-label="Outras áreas da obra" className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium text-superficie-700 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:gap-2 hover:[&_a]:text-azul-700">
        {podeMedir && <LinkJornada href={`/obras/${obra.id}/medicoes`}><Ruler aria-hidden className="size-4" />Medições</LinkJornada>}
        {podeMedir && <LinkJornada href={`/obras/${obra.id}/orcamentos`}><Calculator aria-hidden className="size-4" />Orçamentos</LinkJornada>}
        {perfil.financeiro && <LinkJornada href={`/obras/${obra.id}/compras`}><ShoppingCart aria-hidden className="size-4" />Compras</LinkJornada>}
        <LinkJornada href={`/obras/${obra.id}/quadros`}><Layers aria-hidden className="size-4" />Quadros</LinkJornada>
        <Link href={`/obras/${obra.id}/executores`}><Users aria-hidden className="size-4" />Executores</Link>
        {perfil.eGestor && <Link href={`/obras/${obra.id}/editar`}><Pencil aria-hidden className="size-4" />Editar obra</Link>}
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Cartao>
            <CartaoCabecalho>
              <CartaoTitulo>Informações</CartaoTitulo>
            </CartaoCabecalho>
            <CartaoConteudo>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Cliente
                  </dt>
                  <dd className="mt-1 text-sm text-superficie-900">
                    {obra.cliente || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Responsável
                  </dt>
                  <dd className="mt-1 flex items-center gap-2">
                    {obra.responsavel ? (
                      <>
                        <Avatar nome={obra.responsavel.nome} tamanho="sm" />
                        <span className="text-sm text-superficie-900">
                          {obra.responsavel.nome}
                        </span>
                      </>
                    ) : (
                      <span className="text-sm text-superficie-400">—</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Localização
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 text-sm text-superficie-900">
                    <MapPin className="h-4 w-4 text-superficie-400 shrink-0" />
                    {[obra.endereco, obra.cidade, obra.estado]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Período
                  </dt>
                  <dd className="mt-1 text-sm text-superficie-900">
                    {formatarData(obra.data_inicio)} até{" "}
                    {formatarData(obra.data_prevista_fim)}
                  </dd>
                </div>
              </dl>
              {obra.descricao && (
                <div className="mt-4 border-t border-borda pt-4">
                  <dt className="text-xs font-medium uppercase tracking-wider text-superficie-500">
                    Descrição
                  </dt>
                  <dd className="mt-1 text-sm leading-relaxed text-superficie-700 whitespace-pre-wrap">
                    {obra.descricao}
                  </dd>
                </div>
              )}
            </CartaoConteudo>
          </Cartao>

          <Cartao>
            <CartaoCabecalho>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CartaoTitulo>Plantas</CartaoTitulo>
                <div className="flex flex-wrap gap-2">
                  <LinkJornada href={`/obras/${obra.id}/compatibilizacoes`}>
                    <Botao variante="contorno" tamanho="sm">
                      <Layers className="h-4 w-4" />
                      Compatibilização
                    </Botao>
                  </LinkJornada>
                  {perfil.eGestor && <Link href={`/obras/${obra.id}/plantas/nova`}>
                    <Botao variante="contorno" tamanho="sm">
                      <Plus className="h-4 w-4" />
                      Enviar plantas
                    </Botao>
                  </Link>}
                </div>
              </div>
            </CartaoCabecalho>
            <CartaoConteudo>
              {plantas.length === 0 ? (
                <EstadoVazio
                  icone={<FileText className="h-8 w-8" />}
                  titulo="Nenhuma planta anexada"
                  descricao={perfil.eGestor ? "Envie uma planta em PDF para localizar as tarefas." : "As plantas aparecerão aqui quando forem enviadas."}
                />
              ) : (
                <IndicePlantas plantas={plantas} />
              )}
            </CartaoConteudo>
          </Cartao>
        </div>

        <div className="space-y-6">
          {(resumoFinanceiro.quantidadeMedicoes > 0 || totalLevantamentos > 0) && <Cartao>
            <CartaoConteudo className="space-y-4">
              {resumoFinanceiro.quantidadeMedicoes > 0 && (
                <div className="border-t border-borda pt-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-superficie-600 flex items-center gap-1.5">
                      <TrendingUp className="h-3.5 w-3.5 text-azul-600" />
                      Medições Financeiras
                    </span>
                    <LinkJornada
                      href={`/obras/${obra.id}/medicoes`}
                      className="min-h-11 text-xs text-azul-600 hover:text-azul-700 flex items-center gap-0.5"
                    >
                      Ver medições <ArrowRight className="h-3 w-3" />
                    </LinkJornada>
                  </div>

                  {percentualFinanceiro !== null && (
                    <div>
                      <div className="flex items-center justify-between text-xs text-superficie-600 mb-1">
                        <span>Executado vs Contrato</span>
                        <span className="font-semibold text-superficie-900">
                          {percentualFinanceiro}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-superficie-100">
                        <div
                          className="h-full rounded-full bg-azul-600 transition-all duration-500"
                          style={{ width: `${percentualFinanceiro}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-superficie-50 p-2">
                      <span className="text-superficie-500 block">Contratado</span>
                      <span className="font-semibold text-superficie-900">
                        {formatarMoeda(resumoFinanceiro.totalContrato)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-superficie-50 p-2">
                      <span className="text-superficie-500 block">Executado</span>
                      <span className="font-semibold text-azul-600">
                        {formatarMoeda(resumoFinanceiro.totalExecutado)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {totalLevantamentos > 0 && (
                <div className="border-t border-borda pt-3 flex items-center justify-between text-xs text-superficie-600">
                  <span>Levantamentos quantitativos</span>
                  <LinkJornada
                    href={`/levantamento?obra=${obra.id}`}
                    className="min-h-11 font-medium text-azul-600 hover:text-azul-700 inline-flex items-center gap-1"
                  >
                    {totalLevantamentos} cadastrados <ArrowRight className="h-3 w-3" />
                  </LinkJornada>
                </div>
              )}
            </CartaoConteudo>
          </Cartao>}

          <Cartao>
            <CartaoCabecalho>
              <div className="flex items-center justify-between">
                <CartaoTitulo>Tarefas recentes</CartaoTitulo>
                <LinkJornada
                  href={`/tarefas?obra=${obra.id}`}
                  className="text-sm font-medium text-azul-600 hover:text-azul-700"
                >
                  Ver todas
                </LinkJornada>
              </div>
            </CartaoCabecalho>
            <CartaoConteudo className="p-0">
              {erroRecentes ? <FalhaConsulta>Tarefas recentes indisponíveis.</FalhaConsulta> : tarefas.length === 0 ? (
                <EstadoVazio
                  icone={<Hammer className="h-8 w-8" />}
                  titulo="Nenhuma tarefa"
                  descricao={perfil.eGestor ? "Use Nova tarefa para iniciar o acompanhamento." : "A gestão ainda não cadastrou tarefas nesta obra."}
                />
              ) : (
                <ul className="divide-y divide-superficie-100">
                  {tarefas.map((tarefa) => {
                    const prazoInfo = situacaoPrazo(
                      tarefa.prazo,
                      tarefa.status === "concluido",
                    );
                    const corPrazo = {
                      atrasado: "text-red-600",
                      hoje: "text-amber-600",
                      proximo: "text-amber-600",
                      ok: "text-superficie-500",
                      sem_prazo: "text-superficie-400",
                    }[prazoInfo.situacao];
                    return (
                      <li key={tarefa.id}>
                        <LinkJornada
                          href={`/tarefas/${tarefa.id}`}
                          className="flex items-center justify-between gap-3 px-6 py-3 hover:bg-superficie-50 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-superficie-900">
                              {tarefa.titulo}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-superficie-500">
                              <Clock className="h-3 w-3" />
                              <span className={corPrazo}>
                                {prazoInfo.texto}
                              </span>
                            </p>
                          </div>
                          <Etiqueta
                            className={
                              PRIORIDADE_TAREFA[tarefa.prioridade]?.classe
                            }
                          >
                            {PRIORIDADE_TAREFA[tarefa.prioridade]?.rotulo}
                          </Etiqueta>
                        </LinkJornada>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CartaoConteudo>
          </Cartao>
        </div>
      </div>
    </div>
  );
}
