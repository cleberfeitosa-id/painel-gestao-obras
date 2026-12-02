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
import { agruparTarefasUrgentes, ordenarObrasCompletude, type OrdenacaoObrasPainel } from "@/lib/painel/visualizacao";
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
import {
  Cartao,
  CartaoCabecalho,
  CartaoTitulo,
  CartaoConteudo,
  EstadoVazio,
  Botao,
} from "@/components/ui";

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
    { data: tarefasUrgentes },
    { data: todasObras },
    { data: medicoesRecentes },
  ] = await Promise.all([
    supabase
      .from("obras")
      .select("*", { count: "exact", head: true })
      .eq("status", "em_andamento"),
    supabase
      .from("obras")
      .select("*", { count: "exact", head: true }),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("status", "pendente"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("status", "em_execucao"),
    supabase
      .from("tarefas")
      .select("*", { count: "exact", head: true })
      .eq("status", "concluido"),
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
        .order("prioridade", { ascending: false }),
    ),
    supabase
      .from("obras")
      .select("id, nome, status, cidade, criado_em")
      .order("criado_em", { ascending: false }),
    supabase
      .from("medicoes")
      .select("id, obra_id, titulo, obras!inner(nome)")
      .order("criado_em", { ascending: false })
      .limit(5),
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
  const [{ data: todasTarefasObra }, { data: todasPlantas }, { data: preferenciaPainel }] =
    await Promise.all([
      buscarTodasLinhas(
        supabase
          .from("tarefas")
          .select("id, obra_id, planta_id, status, prazo"),
      ),
      buscarTodasLinhas(
        supabase
          .from("plantas")
          .select("id, obra_id, nome, arquivo_path, total_paginas, criado_em, obras!inner(id, nome, status)")
          .neq("obras.status", "concluida")
          .order("criado_em", { ascending: false }),
      ),
      user
        ? supabase
            .from("preferencias_painel")
            .select("plantas_ids")
            .eq("usuario_id", user.id)
            .single()
        : Promise.resolve({ data: null }),
    ]);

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
    const percentualTarefas =
      t.total > 0 ? Math.round((t.concluidas / t.total) * 100) : 0;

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
      percentual: contagem.total > 0
        ? Math.round((contagem.concluidas / contagem.total) * 100)
        : 0,
      criadoEm: planta.criado_em,
    });
  }
  const resumosPlantas = [...resumoPorPlantaId.values()];
  const preferenciasSalvas = preferenciaPainel?.plantas_ids ?? null;
  const plantasEscolhidas = selecionarPlantasPainel(
    resumosPlantas,
    preferenciasSalvas,
  );
  const plantasPorId = new Map(plantasLista.map((planta) => [planta.id, planta]));
  const plantasAtivas = plantasEscolhidas
    .map((planta) => plantasPorId.get(planta.id))
    .filter((planta): planta is (typeof plantasLista)[number] => planta !== undefined);
  const idsPlantasAtivas = plantasAtivas.map((planta) => planta.id);
  const { data: tarefasPlantas } = idsPlantasAtivas.length > 0
    ? await buscarTodasLinhas(
        supabase
          .from("tarefas")
          .select("id, planta_id, pagina, titulo, status, aprovacao, localizacao_tipo, ponto_x, ponto_y, regiao, localizacao_detalhe, prazo")
          .in("planta_id", idsPlantasAtivas),
      )
    : { data: [] };
  const resumoPorPlanta = montarResumoPlantas(
    tarefasPlantas as unknown as TarefaResumoPlanta[],
    hoje,
  );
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
    <Link href={href} className="group block focus:outline-none">
      <Cartao className="transition-all duration-200 group-hover:shadow-md group-hover:border-azul-300">
        <CartaoConteudo>
          <div className="flex items-center gap-4">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105 ${cor}`}
            >
              {icone}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-2xl font-bold text-superficie-900 group-hover:text-azul-600 transition-colors">
                {valor}
              </p>
              <p className="text-sm text-superficie-500 truncate">{rotulo}</p>
              {subtitulo && (
                <p className="text-[11px] text-superficie-400 mt-0.5">{subtitulo}</p>
              )}
            </div>
            <ArrowRight className="h-4 w-4 text-superficie-300 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all shrink-0" />
          </div>
        </CartaoConteudo>
      </Cartao>
    </Link>
  );
}

export default async function PainelPage() {
  const dados = await buscarDados();

  const temDados =
    dados.totalObrasGeral > 0 ||
    dados.tarefasPendentes > 0 ||
    dados.tarefasExecucao > 0 ||
    dados.tarefasConcluidas > 0;

  if (!temDados) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">Painel Geral</h1>
          <p className="mt-1 text-sm text-superficie-500">
            Visão geral e métricas de acompanhamento de obras.
          </p>
        </div>

        <EstadoVazio
          icone={<Hammer className="h-8 w-8" />}
          titulo="Nenhuma obra cadastrada"
          descricao="Comece cadastrando sua primeira obra para visualizar métricas, completude e medições no painel."
          acao={
            <Link href="/obras">
              <Botao variante="primario">
                <Plus className="h-4 w-4" />
                Cadastrar obra
              </Botao>
            </Link>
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
            Visão geral do avanço físico e acompanhamento das obras.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/tarefas/nova" prefetch>
            <Botao variante="primario">
              <Plus className="h-4 w-4" />
              Nova Tarefa
            </Botao>
          </Link>
          <Link href="/obras" prefetch>
            <Botao variante="contorno">
              <HardHat className="h-4 w-4" />
              Ver Obras
            </Botao>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CartaoMetricaClicavel
          href="/obras"
          icone={<HardHat className="h-6 w-6 text-info" />}
          rotulo="Obras em andamento"
          valor={dados.totalObrasAndamento}
          subtitulo={`${dados.totalObrasGeral} obras cadastradas`}
          cor="bg-info-fundo"
        />
        <CartaoMetricaClicavel
          href="/tarefas?status=pendente"
          icone={<Clock className="h-6 w-6 text-aviso" />}
          rotulo="Tarefas pendentes"
          valor={dados.tarefasPendentes}
          subtitulo={`${dados.tarefasExecucao} em execução`}
          cor="bg-aviso-fundo"
        />
        <CartaoMetricaClicavel
          href="/tarefas?status=concluido"
          icone={<CheckSquare className="h-6 w-6 text-sucesso" />}
          rotulo="Tarefas concluídas"
          valor={dados.tarefasConcluidas}
          subtitulo="Total finalizado"
          cor="bg-sucesso-fundo"
        />
        <CartaoMetricaClicavel
          href="/tarefas"
          icone={<AlertTriangle className="h-6 w-6 text-perigo" />}
          rotulo="Tarefas atrasadas"
          valor={dados.tarefasAtrasadas}
          subtitulo="Requerem atenção"
          cor="bg-perigo-fundo"
        />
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
            <ul aria-label="Legenda dos marcadores" className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-superficie-600">
              {(["pendente", "em_execucao", "concluido", "aprovado", "reprovado"] as const).map((situacao) => (
                <li key={situacao} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${SITUACAO_TAREFA[situacao].pino}`} />
                  {SITUACAO_TAREFA[situacao].rotulo}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SeletorPlantasPainel
              plantas={dados.plantasDisponiveis}
              selecionadas={dados.plantasPainel.map((planta) => planta.id)}
            />
            <Link
              href="/plantas"
              className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-azul-600 hover:text-azul-700"
            >
              Todas as plantas <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {dados.plantasPainel.length === 0 ? (
          <Cartao>
            <CartaoConteudo className="py-8 text-center">
              <p className="text-sm text-superficie-600">
                {dados.plantasDisponiveis.length > 0
                  ? "Nenhuma planta selecionada. Personalize a seleção para exibir as que deseja acompanhar."
                  : "Ainda não há plantas em obras não concluídas."}
              </p>
              {dados.plantasDisponiveis.length === 0 && (
                <Link href="/obras" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-azul-600 hover:underline">
                  Abrir obras e adicionar plantas
                </Link>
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

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Cartao>
            <CartaoCabecalho>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="h-5 w-5 text-superficie-600" />
                  <CartaoTitulo>Completude das Obras</CartaoTitulo>
                </div>
                <Link
                  href="/obras"
                  className="text-sm font-medium text-azul-600 hover:text-azul-700 flex items-center gap-1"
                >
                  Todas as obras
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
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
        </div>

        <div className="space-y-6">
          {dados.medicoesRecentes.length > 0 && (
            <Cartao>
              <CartaoCabecalho>
                <div className="flex items-center justify-between">
                  <CartaoTitulo>Medições Recentes</CartaoTitulo>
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
                        <p className="truncate text-sm font-medium text-superficie-900">{medicao.titulo}</p>
                        <p className="mt-0.5 truncate text-xs text-superficie-500">{medicao.obras?.nome}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </CartaoConteudo>
            </Cartao>
          )}
        </div>
      </div>

      <Cartao>
        <CartaoCabecalho>
          <div className="flex items-center justify-between">
            <CartaoTitulo>Tarefas Urgentes</CartaoTitulo>
            <Link
              href="/tarefas"
              className="text-sm font-medium text-azul-600 hover:text-azul-700 flex items-center gap-1"
            >
              Ver todas
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </CartaoCabecalho>
        <CartaoConteudo className="p-0">
          {dados.tarefasUrgentes.length === 0 ? (
            <p className="px-6 py-8 text-sm text-superficie-500 text-center">
              Nenhuma tarefa urgente pendente.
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
  );
}
