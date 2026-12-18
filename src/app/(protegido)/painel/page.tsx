import { perfilJornada } from "@/lib/perfil-jornada";
import { FalhaConsulta, LinkJornada, RetomarPosicao } from "@/components/obras/jornada";
import Link from "next/link";
import {
  HardHat,
  CheckSquare,
  Clock,
  AlertTriangle,
  ArrowRight,
  Plus,
  Hammer,
  Layers,
  Ruler,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { hojeChave } from "@/lib/datas";
import { SITUACAO_TAREFA } from "@/lib/domain/rotulos";
import {
  agruparTarefasUrgentes,
  ordenarObrasCompletude,
  type OrdenacaoObrasPainel,
} from "@/lib/painel/visualizacao";
import { BUCKET_PLANTAS, urlsAssinadas } from "@/lib/armazenamento";
import {
  contarTarefasPorPlanta,
  montarResumoPlantas,
  organizarPlantasSelecionadas,
  selecionarPlantasPainel,
  type PlantaComResumoPainel,
} from "@/lib/painel/plantas";
import type { TarefaResumoPlanta } from "@/lib/painel/plantas";
import { buscarTodasLinhas } from "@/lib/supabase/paginacao";
import { SeletorPlantasPainel } from "@/components/plantas/seletor-plantas-painel";
import { CartaoPlantaPainel } from "@/components/plantas/cartao-planta-painel";
import { Cartao, CartaoCabecalho, CartaoConteudo, EstadoVazio } from "@/components/ui";

import { PainelInterativo } from "@/components/painel/painel-interativo";

interface ObraComCompletude {
  id: string;
  nome: string;
  status: string;
  cidade: string | null;
  totalTarefas: number;
  tarefasConcluidas: number;
  tarefasExecucao: number;
  tarefasPendentes: number;
  tarefasAtrasadas: number;
  percentualTarefas: number;
}

async function buscarDados() {
  const supabase = await createClient();
  const hoje = hojeChave();

  const [
    { count: totalObrasAndamento },
    { count: totalObrasGeral },
    { count: tarefasPendentes },
    { count: tarefasExecucao },
    { count: tarefasConcluidas },
    { count: tarefasAtrasadas },
    { data: tarefasUrgentes, error: erroUrgentes },
    { data: todasObras, error: erroObras },
    { data: medicoesRecentes, error: erroMedicoes },
    perfil,
  ] = await Promise.all([
    supabase.from("obras").select("*", { count: "exact", head: true }).eq("status", "em_andamento"),
    supabase.from("obras").select("*", { count: "exact", head: true }),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("status", "pendente")
      .eq("aprovacao", "pendente"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("status", "em_execucao")
      .eq("aprovacao", "pendente"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("status", "concluido")
      .eq("aprovacao", "pendente"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .neq("status", "concluido")
      .lt("prazo", hoje),
    buscarTodasLinhas(
      supabase
        .from("tarefas")
        .select("id, obra_id, titulo, prioridade, prazo, status, criado_em, obras!inner(id, nome)")
        .in("status", ["pendente", "em_execucao", "concluido"])
        .order("prazo", { ascending: true, nullsFirst: false })
        .order("prioridade", { ascending: false })
        .order("id"),
    ),
    buscarTodasLinhas(
      supabase
        .from("obras")
        .select("id, nome, status, cidade, criado_em")
        .order("criado_em", { ascending: false })
        .order("id"),
    ),
    supabase
      .from("medicoes")
      .select("id, obra_id, titulo, obras!inner(nome)")
      .order("criado_em", { ascending: false })
      .limit(5),
    perfilJornada(),
  ]);

  const obrasLista = (todasObras ?? []) as Array<{
    id: string;
    nome: string;
    status: string;
    cidade: string | null;
    criado_em: string;
  }>;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const ordenarObras: OrdenacaoObrasPainel = "completude";
  const [
    { data: todasTarefasObra, error: erroTarefas },
    { data: todasPlantas, error: erroPlantas },
    { data: preferenciaPainel },
  ] = await Promise.all([
    buscarTodasLinhas(
      supabase.from("tarefas").select("id, obra_id, planta_id, status, prazo").order("id"),
    ),
    buscarTodasLinhas(
      supabase
        .from("plantas")
        .select(
          "id, obra_id, nome, arquivo_path, total_paginas, criado_em, obras!inner(id, nome, status)",
        )
        .neq("obras.status", "concluida")
        .order("criado_em", { ascending: false }),
    ),
    user
      ? supabase.from("preferencias_painel").select("plantas_ids").eq("usuario_id", user.id).single()
      : Promise.resolve({ data: null }),
  ]);

  if (
    erroObras ||
    erroTarefas ||
    erroUrgentes ||
    [
      totalObrasAndamento,
      totalObrasGeral,
      tarefasPendentes,
      tarefasExecucao,
      tarefasConcluidas,
      tarefasAtrasadas,
    ].includes(null)
  )
    return null;

  const tarefasAgrupadas = new Map<
    string,
    { total: number; concluidas: number; execucao: number; pendentes: number; atrasadas: number }
  >();

  for (const t of todasTarefasObra ?? []) {
    if (!t.obra_id) continue;
    const atual = tarefasAgrupadas.get(t.obra_id) ?? {
      total: 0,
      concluidas: 0,
      execucao: 0,
      pendentes: 0,
      atrasadas: 0,
    };
    atual.total += 1;
    if (t.status === "concluido") atual.concluidas += 1;
    else if (t.status === "em_execucao") atual.execucao += 1;
    else if (t.status === "pendente") atual.pendentes += 1;

    if (t.status !== "concluido" && t.prazo && t.prazo < hoje) {
      atual.atrasadas += 1;
    }
    tarefasAgrupadas.set(t.obra_id, atual);
  }

  const obrasCompletude: ObraComCompletude[] = obrasLista.map((obra) => {
    const t = tarefasAgrupadas.get(obra.id) ?? {
      total: 0,
      concluidas: 0,
      execucao: 0,
      pendentes: 0,
      atrasadas: 0,
    };
    const percentualTarefas = t.total > 0 ? Math.round((t.concluidas / t.total) * 100) : 0;

    return {
      id: obra.id,
      nome: obra.nome,
      status: obra.status,
      cidade: obra.cidade,
      totalTarefas: t.total,
      tarefasConcluidas: t.concluidas,
      tarefasExecucao: t.execucao,
      tarefasPendentes: t.pendentes,
      tarefasAtrasadas: t.atrasadas,
      percentualTarefas,
    };
  });

  const plantasLista = (todasPlantas ?? []) as Array<{
    id: string;
    obra_id: string;
    nome: string;
    arquivo_path: string;
    total_paginas: number;
    criado_em: string;
    obras: { id: string; nome: string; status: string };
  }>;
  const contagensPorPlanta = contarTarefasPorPlanta(todasTarefasObra, hoje);
  const resumoPorPlantaId = new Map<string, PlantaComResumoPainel>();
  for (const planta of plantasLista) {
    const contagem = contagensPorPlanta.get(planta.id) ?? {
      total: 0,
      concluidas: 0,
      emExecucao: 0,
      pendentes: 0,
      atrasadas: 0,
    };
    resumoPorPlantaId.set(planta.id, {
      id: planta.id,
      nome: planta.nome,
      obraNome: planta.obras.nome,
      ...contagem,
      percentual: contagem.total > 0 ? Math.round((contagem.concluidas / contagem.total) * 100) : 0,
      criadoEm: planta.criado_em,
    });
  }
  const resumosPlantas = [...resumoPorPlantaId.values()];
  const preferenciasSalvas = preferenciaPainel?.plantas_ids ?? null;
  const plantasEscolhidas = selecionarPlantasPainel(resumosPlantas, preferenciasSalvas);
  const plantasPorId = new Map(plantasLista.map((planta) => [planta.id, planta]));
  const plantasAtivas = plantasEscolhidas
    .map((planta) => plantasPorId.get(planta.id))
    .filter((planta): planta is (typeof plantasLista)[number] => planta !== undefined);
  const idsPlantasAtivas = plantasAtivas.map((planta) => planta.id);
  const { data: tarefasPlantas } =
    idsPlantasAtivas.length > 0
      ? await buscarTodasLinhas(
          supabase
            .from("tarefas")
            .select(
              "id, planta_id, pagina, titulo, status, aprovacao, localizacao_tipo, ponto_x, ponto_y, regiao, localizacao_detalhe, prazo",
            )
            .in("planta_id", idsPlantasAtivas),
        )
      : { data: [] };
  const resumoPorPlanta = montarResumoPlantas(tarefasPlantas as unknown as TarefaResumoPlanta[], hoje);
  const urlsPlantas = await urlsAssinadas(
    BUCKET_PLANTAS,
    plantasAtivas.map((planta) => planta.arquivo_path),
  );
  const plantasPainel = plantasAtivas.map((planta) => {
    const paginas = resumoPorPlanta.filter((resumo) => resumo.plantaId === planta.id);
    const paginaPreview = [...paginas].sort(
      (a, b) => b.marcadores.length - a.marcadores.length || b.total - a.total || a.pagina - b.pagina,
    )[0];
    const total = paginas.reduce((soma, pagina) => soma + pagina.total, 0);
    const concluidas = paginas.reduce((soma, pagina) => soma + pagina.concluidas, 0);
    return {
      ...planta,
      obraNome: planta.obras.nome,
      criadoEm: planta.criado_em,
      urlPdf: urlsPlantas.get(planta.arquivo_path) ?? null,
      total,
      concluidas,
      emExecucao: paginas.reduce((soma, pagina) => soma + pagina.emExecucao, 0),
      pendentes: paginas.reduce((soma, pagina) => soma + pagina.pendentes, 0),
      atrasadas: paginas.reduce((soma, pagina) => soma + pagina.atrasadas, 0),
      percentual: total > 0 ? Math.round((concluidas / total) * 100) : 0,
      paginaPreview,
    };
  });
  const gruposPlantasPainel = organizarPlantasSelecionadas(plantasPainel);

  return {
    gestor: perfil.eGestor,
    erroPlantas: !!erroPlantas,
    erroMedicoes: !!erroMedicoes,
    totalObrasAndamento: totalObrasAndamento ?? 0,
    totalObrasGeral: totalObrasGeral ?? 0,
    tarefasPendentes: tarefasPendentes ?? 0,
    tarefasExecucao: tarefasExecucao ?? 0,
    tarefasConcluidas: tarefasConcluidas ?? 0,
    tarefasAtrasadas: tarefasAtrasadas ?? 0,
    tarefasUrgentes: (tarefasUrgentes ?? []) as Array<{
      id: string;
      titulo: string;
      prioridade: string;
      prazo: string | null;
      status: string;
      criado_em: string;
      obra_id: string;
      obras: { id: string; nome: string };
    }>,
    obrasCompletude: ordenarObrasCompletude(obrasCompletude, ordenarObras),
    ordenarObras,
    plantasPainel,
    gruposPlantasPainel,
    plantasDisponiveis: resumosPlantas,
    medicoesRecentes: (medicoesRecentes ?? []) as Array<{
      id: string;
      obra_id: string;
      titulo: string;
      obras: { nome: string };
    }>,
  };
}

function CartaoMetricaClicavel({
  icone,
  rotulo,
  valor,
  subtitulo,
  cor,
  href,
}: {
  icone: React.ReactNode;
  rotulo: string;
  valor: number | string;
  subtitulo?: string;
  cor: string;
  href: string;
}) {
  return (
    <LinkJornada
      href={href}
      className="group flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-borda bg-fundo-card p-4 transition-colors hover:border-azul-300 hover:bg-azul-50/40"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={`flex size-10 shrink-0 items-center justify-center rounded-lg [&>svg]:size-5 ${cor}`}
        >
          {icone}
        </span>
        <span className="text-2xl font-semibold tabular-nums text-texto">{valor}</span>
        <ArrowRight
          aria-hidden
          className="ml-auto size-4 shrink-0 text-superficie-500 group-hover:text-azul-700"
        />
      </div>
      <div>
        <p className="text-sm font-semibold text-texto">{rotulo}</p>
        {subtitulo && <p className="mt-0.5 text-xs text-texto-secundario">{subtitulo}</p>}
      </div>
    </LinkJornada>
  );
}

export default async function PainelPage() {
  const dados = await buscarDados();

  if (!dados) return <FalhaConsulta>Não foi possível carregar os indicadores das obras.</FalhaConsulta>;

  const temDados =
    dados.totalObrasGeral > 0 ||
    dados.tarefasPendentes > 0 ||
    dados.tarefasExecucao > 0 ||
    dados.tarefasConcluidas > 0;

  if (!temDados) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">Painel de Gestão</h1>
          <p className="mt-1 text-sm text-superficie-500">
            Visão geral e métricas de acompanhamento de obras.
          </p>
        </div>

        <EstadoVazio
          icone={<Hammer className="h-8 w-8" />}
          titulo={dados.gestor ? "Nenhuma obra cadastrada" : "Nenhuma obra disponível"}
          descricao={
            dados.gestor
              ? "Cadastre uma obra para acompanhar a execução."
              : "Peça à gestão que confira seu acesso às obras."
          }
          acao={
            dados.gestor && (
              <Link
                href="/obras/nova"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-azul-600 px-4 text-sm font-medium text-white hover:bg-azul-700"
              >
                <Plus aria-hidden className="size-4" /> Cadastrar obra
              </Link>
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">Painel de Gestão</h1>
          <p className="mt-1 text-sm text-superficie-500">
            Acompanhe o andamento das obras e as tarefas que pedem atenção.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkJornada
            href="/obras"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-azul-600 px-4 text-sm font-medium text-white hover:bg-azul-700"
          >
            <HardHat aria-hidden className="size-4" /> Ver obras
          </LinkJornada>
          {dados.gestor && (
            <Link
              href="/tarefas/nova"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borda px-4 text-sm font-medium"
            >
              <Plus aria-hidden className="size-4" /> Nova tarefa
            </Link>
          )}
        </div>
      </div>

      <RetomarPosicao />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <CartaoMetricaClicavel
          href="/tarefas?prazo=atrasadas"
          icone={<AlertTriangle className="h-6 w-6 text-perigo" />}
          rotulo="Tarefas atrasadas"
          valor={dados.tarefasAtrasadas}
          subtitulo="Prazo vencido"
          cor="bg-perigo-fundo"
        />
        <CartaoMetricaClicavel
          href="/obras?status=em_andamento"
          icone={<HardHat className="h-6 w-6 text-info" />}
          rotulo="Obras em andamento"
          valor={dados.totalObrasAndamento}
          subtitulo={
            dados.totalObrasGeral === 1
              ? "1 obra cadastrada"
              : `${dados.totalObrasGeral} obras cadastradas`
          }
          cor="bg-info-fundo"
        />
        <CartaoMetricaClicavel
          href="/tarefas?status=pendente"
          icone={<Clock className="h-6 w-6 text-aviso" />}
          rotulo="Não iniciadas"
          valor={dados.tarefasPendentes}
          subtitulo={`${dados.tarefasExecucao} em execução`}
          cor="bg-aviso-fundo"
        />
        <CartaoMetricaClicavel
          href="/tarefas?status=concluido"
          icone={<CheckSquare className="h-6 w-6 text-info" />}
          rotulo="Aguardando aprovação"
          valor={dados.tarefasConcluidas}
          subtitulo="Execução concluída"
          cor="bg-info-fundo"
        />
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Cartao className="shadow-none">
            <CartaoCabecalho className="px-4 py-2">
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-5 w-5 text-superficie-600" />
                  <h2 className="text-base font-semibold text-superficie-900 sm:text-lg">
                    Progresso por obra
                  </h2>
                </div>
                <LinkJornada
                  href="/obras"
                  className="min-h-11 shrink-0 text-sm font-medium text-azul-700 hover:underline flex items-center gap-1"
                >
                  Todas as obras
                  <ArrowRight className="h-3.5 w-3.5" />
                </LinkJornada>
              </div>
            </CartaoCabecalho>
            <CartaoConteudo className="p-0">
              {dados.obrasCompletude.length === 0 ? (
                <p className="px-6 py-8 text-sm text-superficie-500 text-center">
                  Nenhuma obra cadastrada no momento.
                </p>
              ) : (
                <PainelInterativo
                  modo="obras"
                  obras={dados.obrasCompletude}
                  ordenarInicial={dados.ordenarObras}
                />
              )}
            </CartaoConteudo>
          </Cartao>
          {dados.erroMedicoes ? (
            <FalhaConsulta>Não foi possível consultar as medições recentes.</FalhaConsulta>
          ) : (
            dados.medicoesRecentes.length > 0 && (
              <Cartao className="shadow-none">
                <CartaoCabecalho className="px-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-2">
                    <h2 className="text-base font-semibold text-superficie-900 sm:text-lg">
                      Medições recentes
                    </h2>
                    <Ruler className="h-4 w-4 text-superficie-400" />
                  </div>
                </CartaoCabecalho>
                <CartaoConteudo className="p-0">
                  <ul className="divide-y divide-superficie-100">
                    {dados.medicoesRecentes.map((medicao) => (
                      <li key={medicao.id}>
                        <Link
                          href={`/obras/${medicao.obra_id}/medicoes/${medicao.id}`}
                          className="block px-5 py-3 hover:bg-superficie-50"
                        >
                          <p className="truncate text-sm font-medium text-superficie-900">
                            {medicao.titulo}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-superficie-500">
                            {medicao.obras?.nome}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CartaoConteudo>
              </Cartao>
            )
          )}
        </div>
        <Cartao className="min-w-0 shadow-none">
          <CartaoCabecalho className="px-4 py-2">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <div className="flex items-center gap-2">
                <CheckSquare aria-hidden className="size-5 text-superficie-600" />
                <h2 className="text-base font-semibold text-superficie-900 sm:text-lg">
                  Tarefas por obra
                </h2>
              </div>
              <LinkJornada
                href="/tarefas"
                className="min-h-11 shrink-0 text-sm font-medium text-azul-700 hover:underline flex items-center gap-1"
              >
                Ver todas
                <ArrowRight className="h-3.5 w-3.5" />
              </LinkJornada>
            </div>
          </CartaoCabecalho>
          <CartaoConteudo className="p-0">
            {dados.tarefasUrgentes.length === 0 ? (
              <p className="px-6 py-8 text-sm text-superficie-500 text-center">
                Nenhuma tarefa encontrada.
              </p>
            ) : (
              <PainelInterativo
                modo="tarefas"
                tarefas={agruparTarefasUrgentes(
                  dados.tarefasUrgentes.map((tarefa) => ({
                    id: tarefa.id,
                    titulo: tarefa.titulo,
                    obra_id: tarefa.obra_id,
                    obra_nome: tarefa.obras?.nome ?? "Obra",
                    prazo: tarefa.prazo,
                    prioridade: tarefa.prioridade as "baixa" | "media" | "alta" | "urgente",
                    status: tarefa.status as "pendente" | "em_execucao" | "concluido",
                    criado_em: tarefa.criado_em,
                  })),
                  hojeChave(),
                )}
              />
            )}
          </CartaoConteudo>
        </Cartao>
      </div>

      <section aria-labelledby="titulo-plantas-painel" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="titulo-plantas-painel" className="text-lg font-semibold text-superficie-900">
              Plantas e andamento das obras
            </h2>
            <p className="mt-1 text-sm text-superficie-500">
              Abra uma planta para conferir os serviços e sua localização.
            </p>
            {!dados.erroPlantas && dados.plantasPainel.length > 0 && (
              <ul
                aria-label="Legenda dos marcadores"
                className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-superficie-600"
              >
                {(["pendente", "em_execucao", "concluido", "aprovado", "reprovado"] as const).map(
                  (situacao) => (
                    <li key={situacao} className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={`h-2.5 w-2.5 rounded-full ${SITUACAO_TAREFA[situacao].pino}`}
                      />
                      {SITUACAO_TAREFA[situacao].rotulo}
                    </li>
                  ),
                )}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!dados.erroPlantas && dados.plantasDisponiveis.length > 0 && (
              <SeletorPlantasPainel
                plantas={dados.plantasDisponiveis}
                selecionadas={dados.plantasPainel.map((planta) => planta.id)}
              />
            )}
            <Link
              href="/plantas"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-azul-600 hover:text-azul-700"
            >
              Todas as plantas <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {dados.erroPlantas ? (
          <FalhaConsulta>Não foi possível consultar as plantas. Sua seleção foi mantida.</FalhaConsulta>
        ) : dados.plantasPainel.length === 0 ? (
          <Cartao className="border-dashed shadow-none">
            <CartaoConteudo className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <p className="text-sm text-superficie-600">
                {dados.plantasDisponiveis.length > 0
                  ? "Nenhuma planta selecionada. Personalize a seleção para exibir as que deseja acompanhar."
                  : "Nenhuma planta disponível nas obras em aberto."}
              </p>
              {dados.plantasDisponiveis.length === 0 && dados.gestor && (
                <LinkJornada
                  href="/obras"
                  className="inline-flex min-h-11 items-center text-sm font-medium text-azul-600 hover:underline"
                >
                  Abrir obras e adicionar plantas
                </LinkJornada>
              )}
            </CartaoConteudo>
          </Cartao>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[
              ...dados.gruposPlantasPainel.concluidas,
              ...(dados.gruposPlantasPainel.maiorPendente
                ? [dados.gruposPlantasPainel.maiorPendente]
                : []),
              ...dados.gruposPlantasPainel.outras,
            ].map((planta) => {
              const pagina = planta.paginaPreview?.pagina ?? 1;
              return (
                <CartaoPlantaPainel
                  key={planta.id}
                  planta={planta}
                  pagina={pagina}
                  href={`/obras/${planta.obra_id}/plantas/${planta.id}?pagina=${pagina}`}
                />
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
