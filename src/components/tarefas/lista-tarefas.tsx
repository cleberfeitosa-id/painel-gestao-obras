"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { LinkJornada, RetomarPosicao, useRetomarVista } from "@/components/obras/jornada";
import { escopoSelecao } from "@/lib/jornada-obras";
import { CheckSquare, MapPin, Clock, ChevronDown, ChevronRight } from "lucide-react";
import {
  Cartao,
  CartaoConteudo,
  Etiqueta,
  EstadoVazio,
  Avatar,
  Tabela,
  Cabecalho,
  LinhaCabecalho,
  CelulaCabecalho,
  Corpo,
  Linha,
  Celula,
  Botao,
} from "@/components/ui";
import { SITUACAO_TAREFA, situacaoDaTarefa, PRIORIDADE_TAREFA } from "@/lib/domain/rotulos";
import { situacaoPrazo } from "@/lib/datas";
import { cn } from "@/lib/utils";
import { BotaoExcluirTarefa } from "./botao-excluir-tarefa";
import { BotaoDuplicarTarefa } from "./botao-duplicar-tarefa";
import { BotaoEdicaoEmLote } from "./botao-edicao-em-lote";
import { BotaoExcluirEmLote } from "./botao-excluir-em-lote";
import { BotaoAprovarEmLote } from "./botao-aprovar-em-lote";
import { BotaoReverterAprovacaoEmLote } from "./botao-reverter-aprovacao-em-lote";
import type { TarefaComDados } from "@/app/(protegido)/tarefas/page";
import type { PerfilRow, ExecutorRow } from "@/lib/supabase/database.types";

interface ListaTarefasProps {
  tarefas: TarefaComDados[];
  podeExcluir: boolean;
  temFiltros: boolean;
  responsaveis: Pick<PerfilRow, "id" | "nome">[];
  supervisores: Pick<PerfilRow, "id" | "nome">[];
  executores: Pick<ExecutorRow, "id" | "nome">[];
  tags: { id: string; nome: string }[];
  catalogoPrecos: {
    id: string;
    nome: string;
    unidade: string;
    medicoes: { id: string; titulo: string; obra_id: string };
  }[];
  selecionadas: Set<string>;
  aoAlternarSelecao: (tarefaId: string) => void;
  aoAlternarVarias: (tarefasIds: string[], selecionar: boolean) => void;
  usuarioId: string;
  aoRetomarSelecao: (ids: Set<string>) => void;
  aoLimparSelecao: () => void;
  tarefaDestaque: string | null;
  aoDestaque: (tarefaId: string | null) => void;
}

const COR_PRAZO: Record<string, string> = {
  atrasado: "text-perigo",
  hoje: "text-aviso",
  proximo: "text-aviso",
  ok: "text-superficie-500",
  sem_prazo: "text-superficie-400",
};

export function ListaTarefas({
  tarefas,
  podeExcluir,
  temFiltros,
  responsaveis,
  supervisores,
  executores,
  tags,
  catalogoPrecos,
  selecionadas,
  aoAlternarSelecao,
  aoAlternarVarias,
  usuarioId,
  aoRetomarSelecao,
  aoLimparSelecao,
  tarefaDestaque,
  aoDestaque,
}: ListaTarefasProps) {
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());

  const { noFiltro, fora, todas } = escopoSelecao(tarefas, selecionadas);
  const ids = noFiltro.map((t) => t.id);
  const vista = JSON.stringify({ usuarioId, ids: [...selecionadas], recolhidos: [...recolhidos] });
  useRetomarVista((texto) => {
    const salvo = JSON.parse(texto);
    if (salvo.usuarioId !== usuarioId) return;
    setRecolhidos(new Set(salvo.recolhidos));
    aoRetomarSelecao(new Set(salvo.ids));
  });
  const grupos = tarefas.reduce((acc, tarefa) => {
    const tituloNormalizado = tarefa.titulo.trim().toLocaleLowerCase("pt-BR");
    const grupo = acc.find((g) => g.chave === tituloNormalizado);
    if (grupo) {
      grupo.tarefas.push(tarefa);
    } else {
      acc.push({ chave: tituloNormalizado, titulo: tarefa.titulo.trim(), tarefas: [tarefa] });
    }
    return acc;
  }, [] as { chave: string; titulo: string; tarefas: TarefaComDados[] }[]);

  const ocultas = grupos.filter((g) => g.tarefas.length > 1 && recolhidos.has(g.titulo))
    .reduce((soma, g) => soma + g.tarefas.filter((t) => selecionadas.has(t.id)).length, 0);
  const podeAvaliar = (t: TarefaComDados) => podeExcluir || t.supervisor_id === usuarioId;
  const podeEditar = (t: TarefaComDados) => podeExcluir || t.responsavel_id === usuarioId;
  const aprovar = noFiltro.every((t) => podeAvaliar(t) && t.status === "concluido" && t.aprovacao !== "aprovado");
  const reverter = noFiltro.every((t) => podeAvaliar(t) && t.aprovacao === "aprovado");
  const editar = noFiltro.every(podeEditar);
  const rotuloSituacao = (t: TarefaComDados) => situacaoDaTarefa(t) === "concluido"
    ? "Aguardando aprovação" : SITUACAO_TAREFA[situacaoDaTarefa(t)].rotulo;

  const alternarRecolhido = (titulo: string) => {
    setRecolhidos((atual) => {
      const novas = new Set(atual);
      if (novas.has(titulo)) {
        novas.delete(titulo);
      } else {
        novas.add(titulo);
      }
      return novas;
    });
  };

  const alternarGrupo = (tarefasDoGrupo: TarefaComDados[]) => {
    const ids = tarefasDoGrupo.map((t) => t.id);
    const todasSelecionadas = ids.every((id) => selecionadas.has(id));
    aoAlternarVarias(ids, !todasSelecionadas);
  };

  const renderizarLinhaTarefa = (tarefa: TarefaComDados) => {
    const prazoInfo = situacaoPrazo(
      tarefa.prazo,
      tarefa.status === "concluido",
    );
    const isSelecionada = selecionadas.has(tarefa.id);
    const isDestaque = tarefaDestaque === tarefa.id;
    return (
      <Linha 
        key={tarefa.id} 
        className={cn(isSelecionada && "bg-azul-50/50", isDestaque && "bg-superficie-50 ring-1 ring-inset ring-azul-200")}
        onMouseEnter={() => aoDestaque(tarefa.id)}
        onMouseLeave={() => aoDestaque(null)}
      >
        <Celula className="px-1 text-center">
          <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            aria-label={`Selecionar ${tarefa.titulo}`}
            checked={isSelecionada}
            onChange={() => aoAlternarSelecao(tarefa.id)}
            className="h-4 w-4 rounded border-borda text-azul-600 focus:ring-azul-500 cursor-pointer"
          />
          </label>
        </Celula>
        <Celula>
          <div className="flex flex-wrap items-center gap-1.5">
            <LinkJornada vista={vista}
              href={`/tarefas/${tarefa.id}`}
              className="inline-flex min-h-11 items-center font-medium text-azul-700 hover:underline"
            >
              {tarefa.titulo}
            </LinkJornada>
            {tarefa.tags_tarefa && (
              <span className="inline-flex items-center rounded-md bg-superficie-100 px-2 py-0.5 text-xs font-medium text-superficie-600">
                {tarefa.tags_tarefa.nome}
              </span>
            )}
            {tarefa.tarefa_medicoes && tarefa.tarefa_medicoes.length > 0 && (
              <span
                className="inline-flex items-center rounded-md bg-sucesso/5 text-sucesso border border-sucesso/30 px-1.5 py-0.5 text-[11px] font-medium"
                title={tarefa.tarefa_medicoes
                  .map((tm) =>
                    tm.catalogo_precos
                      ? `${tm.catalogo_precos.medicoes?.titulo ?? "Medição"}: ${tm.catalogo_precos.nome} (${tm.quantidade} ${tm.catalogo_precos.unidade})`
                      : `Medição (${tm.quantidade})`
                  )
                  .join("\n")}
              >
                {tarefa.tarefa_medicoes.length === 1 && tarefa.tarefa_medicoes[0].catalogo_precos
                  ? `${tarefa.tarefa_medicoes[0].catalogo_precos.medicoes?.titulo ?? "Medição"}: ${tarefa.tarefa_medicoes[0].catalogo_precos.nome}`
                  : `${tarefa.tarefa_medicoes.length} medições`}
              </span>
            )}
          </div>
        </Celula>
        <Celula>{tarefa.obras?.nome ?? "Obra não encontrada"}</Celula>
        <Celula>
          {tarefa.responsavel ? (
            <span className="flex items-center gap-2">
              <Avatar nome={tarefa.responsavel.nome} tamanho="sm" />
              <span className="text-superficie-700">
                {tarefa.responsavel.nome}
              </span>
            </span>
          ) : (
            <span className="text-superficie-400">—</span>
          )}
        </Celula>
        <Celula>
          <Etiqueta className={SITUACAO_TAREFA[situacaoDaTarefa(tarefa)].classe}>
            {rotuloSituacao(tarefa)}
          </Etiqueta>
        </Celula>
        <Celula>
          <Etiqueta
            className={PRIORIDADE_TAREFA[tarefa.prioridade].classe}
          >
            {PRIORIDADE_TAREFA[tarefa.prioridade].rotulo}
          </Etiqueta>
        </Celula>
        <Celula>
          <span className={COR_PRAZO[prazoInfo.situacao]}>
            {prazoInfo.texto}
          </span>
        </Celula>
        <Celula>
          {tarefa.localizacao_tipo !== "nenhuma" &&
          tarefa.planta_id ? (
            <Link
              href={`/obras/${tarefa.obra_id}/plantas/${tarefa.planta_id}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 text-azul-600 hover:text-azul-700"
              title={tarefa.plantas?.nome ?? "Ver na planta"}
            >
              <MapPin className="h-4 w-4" />
              {tarefa.plantas?.nome && (
                <span className="hidden xl:inline max-w-[100px] truncate text-xs">
                  {tarefa.plantas.nome}
                </span>
              )}
            </Link>
          ) : (
            <span className="text-superficie-300">—</span>
          )}
        </Celula>
        {podeExcluir && (
          <Celula>
            <div className="flex items-center justify-end gap-1">
              <BotaoDuplicarTarefa
                tarefaId={tarefa.id}
                titulo={tarefa.titulo}
                compacto
              />
              <BotaoExcluirTarefa
                tarefaId={tarefa.id}
                titulo={tarefa.titulo}
                compacto
              />
            </div>
          </Celula>
        )}
      </Linha>
    );
  };

  const renderizarCardTarefa = (tarefa: TarefaComDados) => {
    const prazoInfo = situacaoPrazo(
      tarefa.prazo,
      tarefa.status === "concluido",
    );
    const isSelecionada = selecionadas.has(tarefa.id);
    const isDestaque = tarefaDestaque === tarefa.id;
    return (
      <div 
        key={tarefa.id} 
        className="relative"
        onMouseEnter={() => aoDestaque(tarefa.id)}
        onMouseLeave={() => aoDestaque(null)}
      >
        <div className="absolute left-2 top-2 z-10">
          <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            aria-label={`Selecionar ${tarefa.titulo}`}
            checked={isSelecionada}
            onChange={() => aoAlternarSelecao(tarefa.id)}
            className="h-5 w-5 rounded border-borda text-azul-600 focus:ring-azul-500 cursor-pointer"
          />
          </label>
        </div>
        <Cartao className={cn("transition-shadow group-hover:shadow-md", isSelecionada && "ring-2 ring-azul-500 bg-azul-50/20", isDestaque && !isSelecionada && "ring-1 ring-azul-300 bg-superficie-50")}>
          <LinkJornada vista={vista}
            href={`/tarefas/${tarefa.id}`}
            className="group block pl-10"
          >
            <CartaoConteudo className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 break-words">
                  <p className="font-semibold text-superficie-900">
                    {tarefa.titulo}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {tarefa.tags_tarefa && (
                      <span className="inline-flex items-center rounded-md bg-superficie-100 px-2 py-0.5 text-xs font-medium text-superficie-600">
                        {tarefa.tags_tarefa.nome}
                      </span>
                    )}
                    {tarefa.tarefa_medicoes && tarefa.tarefa_medicoes.length > 0 && (
                      <span
                        className="inline-flex items-center rounded-md bg-sucesso/5 text-sucesso border border-sucesso/30 px-1.5 py-0.5 text-[11px] font-medium"
                        title={tarefa.tarefa_medicoes
                          .map((tm) =>
                            tm.catalogo_precos
                              ? `${tm.catalogo_precos.medicoes?.titulo ?? "Medição"}: ${tm.catalogo_precos.nome} (${tm.quantidade} ${tm.catalogo_precos.unidade})`
                              : `Medição (${tm.quantidade})`
                          )
                          .join("\n")}
                      >
                        {tarefa.tarefa_medicoes.length === 1 && tarefa.tarefa_medicoes[0].catalogo_precos
                          ? `${tarefa.tarefa_medicoes[0].catalogo_precos.medicoes?.titulo ?? "Medição"}: ${tarefa.tarefa_medicoes[0].catalogo_precos.nome}`
                          : `${tarefa.tarefa_medicoes.length} medições`}
                      </span>
                    )}
                  </div>
                </div>
                <Etiqueta className={SITUACAO_TAREFA[situacaoDaTarefa(tarefa)].classe}>
                  {rotuloSituacao(tarefa)}
                </Etiqueta>
              </div>
              <p className="text-sm text-superficie-500">
                {tarefa.obras?.nome ?? "Obra não encontrada"}
              </p>
              <div className="flex flex-wrap gap-2 items-center justify-between border-t border-borda pt-3">
                <div className="flex items-center gap-2">
                  {tarefa.responsavel ? (
                    <>
                      <Avatar nome={tarefa.responsavel.nome} tamanho="sm" />
                      <span className="text-xs text-superficie-600">
                        {tarefa.responsavel.nome}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-superficie-400">
                      Sem responsável
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Etiqueta
                    className={PRIORIDADE_TAREFA[tarefa.prioridade].classe}
                  >
                    {PRIORIDADE_TAREFA[tarefa.prioridade].rotulo}
                  </Etiqueta>
                  {tarefa.localizacao_tipo !== "nenhuma" &&
                    tarefa.planta_id && (
                      <MapPin className="h-4 w-4 text-azul-600" />
                    )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <Clock className="h-3.5 w-3.5 text-superficie-400" />
                <span className={COR_PRAZO[prazoInfo.situacao]}>
                  {prazoInfo.texto}
                </span>
              </div>
            </CartaoConteudo>
          </LinkJornada>
          {podeExcluir && (
            <div className="flex items-center justify-end gap-2 border-t border-borda px-4 py-2">
              <BotaoDuplicarTarefa
                tarefaId={tarefa.id}
                titulo={tarefa.titulo}
                compacto
              />
              <BotaoExcluirTarefa
                tarefaId={tarefa.id}
                titulo={tarefa.titulo}
                compacto
              />
            </div>
          )}
        </Cartao>
      </div>
    );
  };

  return (
    <>
      <RetomarPosicao />
      {selecionadas.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-azul-200 bg-azul-50 p-3 lg:sticky lg:top-16 lg:z-10">
          <div className="flex flex-wrap items-center gap-2">
            <span role="status" className="text-sm font-medium text-azul-900">
              {selecionadas.size} {selecionadas.size === 1 ? "selecionada" : "selecionadas"} · {fora} fora do filtro
              {ocultas > 0 && ` · ${ocultas} em grupos fechados`}
            </span>
            <Botao type="button" variante="fantasma" onClick={aoLimparSelecao}>Desmarcar</Botao>
          </div>
          {fora > 0 || ocultas > 0 ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              Confira a seleção antes de agir.
              {fora > 0 && <Botao variante="contorno" onClick={() => aoRetomarSelecao(new Set(ids))}>Remover fora do filtro</Botao>}
              {ocultas > 0 && <Botao variante="contorno" onClick={() => setRecolhidos(new Set())}>Mostrar grupos</Botao>}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {aprovar &&
                <BotaoAprovarEmLote tarefasSelecionadas={ids} aoConcluir={aoLimparSelecao} />}
              {reverter &&
                <BotaoReverterAprovacaoEmLote tarefasSelecionadas={ids} aoConcluir={aoLimparSelecao} />}
              {editar && <BotaoEdicaoEmLote
                tarefasSelecionadas={noFiltro}
                responsaveis={responsaveis}
                supervisores={supervisores}
                executores={executores}
                tags={tags}
                catalogoPrecos={catalogoPrecos}
                aoConcluir={aoLimparSelecao}
              />}
              {podeExcluir && <BotaoExcluirEmLote tarefasSelecionadas={ids} aoConcluir={aoLimparSelecao} />}
              {!editar && !aprovar && !reverter &&
                <span className="text-sm">Nenhuma ação disponível para toda a seleção. Confira os responsáveis e a situação.</span>}
            </div>
          )}
        </div>
      )}
      {tarefas.length === 0 ? <Cartao>
        <EstadoVazio icone={<CheckSquare className="size-8" />}
          titulo={temFiltros ? "Nenhuma tarefa encontrada" : "Nenhuma tarefa cadastrada"}
          descricao={temFiltros ? "Ajuste a busca ou limpe os filtros para ver outras tarefas."
            : podeExcluir ? "Use Nova tarefa para começar o acompanhamento." : "A gestão ainda não cadastrou tarefas."}
        />
      </Cartao> : <>
      <div role="status" className="mb-3 text-sm text-superficie-600">
        {tarefas.length} {tarefas.length === 1 ? "tarefa encontrada" : "tarefas encontradas"}
      </div>
      <Cartao className="hidden @min-[960px]:block">
        <Tabela>
          <Cabecalho>
              <LinhaCabecalho>
                <CelulaCabecalho className="w-12 px-1 text-center">
                  <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar as ${tarefas.length} tarefas do filtro`}
                    checked={todas}
                    ref={(input) => { if (input) input.indeterminate = noFiltro.length > 0 && !todas; }}
                    onChange={() => aoAlternarVarias(tarefas.map((t) => t.id), !todas)}
                    className="h-4 w-4 rounded border-borda text-azul-600 focus:ring-azul-500 cursor-pointer"
                  />
                  </label>
                </CelulaCabecalho>
                <CelulaCabecalho>Tarefa</CelulaCabecalho>
                <CelulaCabecalho>Obra</CelulaCabecalho>
                <CelulaCabecalho>Responsável</CelulaCabecalho>
                <CelulaCabecalho>Status</CelulaCabecalho>
                <CelulaCabecalho>Prioridade</CelulaCabecalho>
                <CelulaCabecalho>Prazo</CelulaCabecalho>
                <CelulaCabecalho>Local</CelulaCabecalho>
                {podeExcluir && <CelulaCabecalho>Ações</CelulaCabecalho>}
              </LinhaCabecalho>
            </Cabecalho>
            <Corpo>
              {grupos.map((grupo) => {
                if (grupo.tarefas.length === 1) {
                  return renderizarLinhaTarefa(grupo.tarefas[0]);
                }
                const recolhido = recolhidos.has(grupo.titulo);
                const todasSelecionadas = grupo.tarefas.every(t => selecionadas.has(t.id));
                const algumasSelecionadas = grupo.tarefas.some(t => selecionadas.has(t.id));
                
                return (
                  <Fragment key={grupo.titulo}>
                    <Linha className="bg-superficie-50/60 hover:bg-superficie-50">
                      <td
                        colSpan={podeExcluir ? 9 : 8}
                        className="px-4 py-2"
                      >
                        <div className="flex w-full items-center gap-3">
                          <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center">
                          <input
                            type="checkbox"
                            aria-label={`Selecionar grupo ${grupo.titulo}`}
                  checked={todasSelecionadas}
                            ref={(input) => {
                              if (input) {
                                input.indeterminate = algumasSelecionadas && !todasSelecionadas;
                              }
                            }}
                            onChange={() => alternarGrupo(grupo.tarefas)}
                            className="h-4 w-4 rounded border-borda text-azul-600 focus:ring-azul-500 cursor-pointer shrink-0"
                            title={`Selecionar todas as tarefas de "${grupo.titulo}"`}
                          />
                          </label>
                          <button
                            type="button"
                            onClick={() => alternarRecolhido(grupo.titulo)}
                            aria-expanded={!recolhido}
                            className="flex min-h-11 flex-1 items-center gap-2 text-left font-semibold text-superficie-800 hover:text-azul-700"
                          >
                            {recolhido ? (
                              <ChevronRight className="h-4 w-4 text-superficie-400" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-superficie-400" />
                            )}
                            <span>
                              {grupo.titulo} ({grupo.tarefas.length})
                            </span>
                          </button>
                        </div>
                      </td>
                    </Linha>
                    {!recolhido && (
                      <>{grupo.tarefas.map((tarefa) => renderizarLinhaTarefa(tarefa))}</>
                    )}
                  </Fragment>
                );
              })}
            </Corpo>
        </Tabela>
      </Cartao>

      <div className="grid gap-4 @min-[960px]:hidden">
        {grupos.map((grupo) => {
          if (grupo.tarefas.length === 1) {
            return renderizarCardTarefa(grupo.tarefas[0]);
          }
          const recolhido = recolhidos.has(grupo.titulo);
          const todasSelecionadas = grupo.tarefas.every(t => selecionadas.has(t.id));
          const algumasSelecionadas = grupo.tarefas.some(t => selecionadas.has(t.id));
          
          return (
            <div key={grupo.titulo} className="space-y-3">
              <div className="flex w-full items-center gap-3 rounded-lg border border-borda bg-superficie-50 px-4 py-3 hover:bg-superficie-100">
                <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center">
                <input
                  type="checkbox"
                  aria-label={`Selecionar grupo ${grupo.titulo}`}
                  checked={todasSelecionadas}
                  ref={(input) => {
                    if (input) {
                      input.indeterminate = algumasSelecionadas && !todasSelecionadas;
                    }
                  }}
                  onChange={() => alternarGrupo(grupo.tarefas)}
                  className="h-5 w-5 rounded border-borda text-azul-600 focus:ring-azul-500 cursor-pointer shrink-0"
                />
                </label>
                <button
                  type="button"
                  onClick={() => alternarRecolhido(grupo.titulo)}
                  aria-expanded={!recolhido}
                  className="flex min-h-11 flex-1 items-center gap-2 text-left font-semibold text-superficie-800"
                >
                  {recolhido ? (
                    <ChevronRight className="h-4 w-4 text-superficie-400 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-superficie-400 shrink-0" />
                  )}
                  <span>
                    {grupo.titulo} ({grupo.tarefas.length})
                  </span>
                </button>
              </div>
              {!recolhido &&
                grupo.tarefas.map((tarefa) => renderizarCardTarefa(tarefa))}
            </div>
          );
        })}
      </div>
      </>}
    </>
  );
}
