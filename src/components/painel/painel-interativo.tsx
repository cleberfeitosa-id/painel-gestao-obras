"use client";

import { useMemo, useState } from "react";
import { LinkJornada, useRetomarVista } from "@/components/obras/jornada";
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Etiqueta, Selecao } from "@/components/ui";
import { PRIORIDADE_TAREFA, STATUS_OBRA, STATUS_TAREFA } from "@/lib/domain/rotulos";
import { formatarData, hojeChave, situacaoPrazo } from "@/lib/datas";
import {
  ordenarObrasCompletude,
  ordenarTarefasUrgentes,
  type GrupoTarefasUrgentes,
  type OrdenacaoObrasPainel,
  type OrdenacaoTarefasUrgentes,
} from "@/lib/painel/visualizacao";
import type { StatusObra } from "@/lib/supabase/database.types";

interface ObraLinha {
  id: string;
  nome: string;
  status: string;
  cidade: string | null;
  totalTarefas: number;
  tarefasConcluidas: number;
  tarefasAtrasadas: number;
  percentualTarefas: number;
}

type PropsObras = { modo: "obras"; obras: ObraLinha[]; ordenarInicial: OrdenacaoObrasPainel };
type PropsTarefas = { modo: "tarefas"; tarefas: GrupoTarefasUrgentes[]; obras?: never; ordenarInicial?: never };

function SeletorOrdenacao({
  valor,
  aoMudar,
}: {
  valor: OrdenacaoObrasPainel;
  aoMudar: (valor: OrdenacaoObrasPainel) => void;
}) {
  return (
    <Selecao
      rotulo="Ordenar obras"
      value={valor}
      onChange={(evento) => aoMudar(evento.target.value as OrdenacaoObrasPainel)}
      className="min-h-11 max-w-64 text-sm"
    >
      <option value="completude">Mais completas primeiro</option>
      <option value="atrasadas">Mais atrasadas primeiro</option>
      <option value="nome">Nome da obra</option>
    </Selecao>
  );
}

function ListaTarefasUrgentes({ grupos }: { grupos: GrupoTarefasUrgentes[] }) {
  const [ordenacao, setOrdenacao] = useState<OrdenacaoTarefasUrgentes>("prazo");
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set());
  const [paginas, setPaginas] = useState<Record<string, number>>({});
  const vista = JSON.stringify({ ordenacaoTarefas: ordenacao, abertas: [...abertas], paginas });
  useRetomarVista((texto) => {
    const salvo = JSON.parse(texto);
    if (!salvo.ordenacaoTarefas) return;
    setOrdenacao(salvo.ordenacaoTarefas);
    setAbertas(new Set(salvo.abertas));
    setPaginas(salvo.paginas);
  });
  const porObra = useMemo(() => {
    const mapa = new Map<string, { nome: string; grupos: GrupoTarefasUrgentes[] }>();
    for (const grupo of grupos) {
      const obra = mapa.get(grupo.obraId) ?? { nome: grupo.obraNome, grupos: [] };
      obra.grupos.push(grupo);
      mapa.set(grupo.obraId, obra);
    }
    return [...mapa.entries()].map(([id, obra]) => [
      id,
      { ...obra, grupos: ordenarTarefasUrgentes(obra.grupos, ordenacao, hojeChave()) },
    ] as const);
  }, [grupos, ordenacao]);

  function alternarObra(obraId: string) {
    setAbertas((anteriores) => {
      const novas = new Set(anteriores);
      if (novas.has(obraId)) novas.delete(obraId);
      else novas.add(obraId);
      return novas;
    });
  }

  return (
    <div>
      <div className="border-b border-borda bg-superficie-50 px-4 py-3">
        <Selecao
          rotulo="Ordenar tarefas"
          value={ordenacao}
          onChange={(evento) => {
            setOrdenacao(evento.target.value as OrdenacaoTarefasUrgentes);
            setPaginas({});
          }}
          className="min-h-11 max-w-64 text-sm"
        >
          <option value="prazo">Mais atrasadas primeiro</option>
          <option value="prioridade">Maior prioridade primeiro</option>
          <option value="nome">Nome da tarefa</option>
        </Selecao>
      </div>
      <div className="divide-y divide-superficie-100">
        {porObra.map(([obraId, obra]) => {
          const aberta = abertas.has(obraId);
          const totalPaginas = Math.ceil(obra.grupos.length / 10);
          const paginaAtual = Math.min(paginas[obraId] ?? 0, totalPaginas - 1);
          const gruposPagina = obra.grupos.slice(paginaAtual * 10, (paginaAtual + 1) * 10);
          return (
            <section key={obraId} aria-labelledby={`tarefas-obra-${obraId}`}>
              <h3 id={`tarefas-obra-${obraId}`}>
                <button
                  type="button"
                  aria-expanded={aberta}
                  onClick={() => alternarObra(obraId)}
                  className="flex min-h-12 w-full items-center gap-3 px-5 py-3 text-left hover:bg-superficie-50"
                >
                  {aberta ? <ChevronDown className="h-4 w-4 shrink-0 text-superficie-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-superficie-400" />}
                  <span className="min-w-0 flex-1 text-sm font-semibold text-superficie-900">{obra.nome}</span>
                  <span className="text-xs text-superficie-500">{obra.grupos.length} {obra.grupos.length === 1 ? "tipo de tarefa" : "tipos de tarefa"}</span>
                </button>
              </h3>
              {aberta && (
                <>
                  <ul className="divide-y divide-superficie-100 border-t border-superficie-100">
                    {gruposPagina.map((grupo) => {
                      const chaveAberta = `${obraId}:${grupo.chave}`;
                      const tipoAberto = abertas.has(chaveAberta);
                      const tarefaPrioritaria = grupo.tarefas.find((tarefa) => tarefa.status !== "concluido");
                      const prazoInfo = tarefaPrioritaria ? situacaoPrazo(tarefaPrioritaria.prazo, false) : null;
                      const criadaMaisAntiga = grupo.criadaMaisAntiga ? formatarData(grupo.criadaMaisAntiga) : null;
                      const criadaMaisRecente = grupo.criadaMaisRecente ? formatarData(grupo.criadaMaisRecente) : null;
                      const intervaloCriacao = criadaMaisAntiga && criadaMaisRecente
                        ? criadaMaisAntiga === criadaMaisRecente
                          ? `Criadas em ${criadaMaisAntiga}`
                          : `Criadas de ${criadaMaisAntiga} a ${criadaMaisRecente}`
                        : null;
                      const percentual = (quantidade: number) => Math.round((quantidade / grupo.quantidade) * 100);
                      return (
                        <li key={grupo.chave}>
                          <button
                            type="button"
                            aria-expanded={tipoAberto}
                            onClick={() => alternarObra(chaveAberta)}
                            className="flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-2 px-7 py-3 text-left hover:bg-superficie-50"
                          >
                            {tipoAberto ? <ChevronDown className="h-4 w-4 shrink-0 text-superficie-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-superficie-400" />}
                            <span className="min-w-0 flex-1 basis-40 font-medium text-superficie-900">{grupo.titulo}</span>
                            <span className="shrink-0 rounded-full bg-superficie-100 px-2.5 py-1 text-xs font-semibold text-superficie-700">{grupo.quantidade} {grupo.quantidade === 1 ? "tarefa" : "tarefas"}</span>
                            <span className="w-full pl-6 text-xs text-superficie-600 sm:w-auto sm:pl-0">
                              {grupo.concluidas} concluídas ({percentual(grupo.concluidas)}%) · {grupo.emExecucao} em execução ({percentual(grupo.emExecucao)}%) · {grupo.pendentes} não iniciadas ({percentual(grupo.pendentes)}%)
                            </span>
                            {intervaloCriacao && <span className="w-full pl-6 text-xs text-superficie-500 sm:w-auto sm:pl-0">{intervaloCriacao}</span>}
                            {prazoInfo && <span className="pl-6 text-xs text-superficie-600 sm:ml-auto sm:pl-0">{prazoInfo.texto}</span>}
                            {tarefaPrioritaria && <span className="pl-6 sm:pl-0"><Etiqueta className={PRIORIDADE_TAREFA[tarefaPrioritaria.prioridade].classe}>{PRIORIDADE_TAREFA[tarefaPrioritaria.prioridade].rotulo}</Etiqueta></span>}
                          </button>
                          {tipoAberto && (
                            <ul className="divide-y divide-superficie-100 border-t border-superficie-100 bg-superficie-50/60 pl-12">
                              {grupo.tarefas.filter((tarefa) => tarefa.status !== "concluido").map((tarefa) => {
                                const prazo = situacaoPrazo(tarefa.prazo, false);
                                return (
                                  <li key={tarefa.id}>
                                    <LinkJornada vista={vista} href={`/tarefas/${tarefa.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm hover:bg-superficie-100">
                                      <span className="text-superficie-700">{STATUS_TAREFA[tarefa.status ?? "pendente"].rotulo} · {tarefa.criado_em ? `criada em ${formatarData(tarefa.criado_em)}` : "data de criação indisponível"}</span>
                                      <span className="flex items-center gap-3 text-xs text-superficie-600">{prazo.texto}<Etiqueta className={PRIORIDADE_TAREFA[tarefa.prioridade].classe}>{PRIORIDADE_TAREFA[tarefa.prioridade].rotulo}</Etiqueta></span>
                                    </LinkJornada>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {totalPaginas > 1 && (
                    <nav aria-label={`Paginação das tarefas de ${obra.nome}`} className="flex items-center justify-end gap-3 border-t border-superficie-100 px-5 py-2">
                      <button
                        type="button"
                        aria-label="Página anterior"
                        disabled={paginaAtual === 0}
                        onClick={() => setPaginas((atuais) => ({ ...atuais, [obraId]: paginaAtual - 1 }))}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-superficie-600 hover:bg-superficie-100 disabled:cursor-not-allowed disabled:opacity-40"
                      ><ChevronLeft className="h-4 w-4" /></button>
                      <span aria-live="polite" className="text-xs text-superficie-600">Página {paginaAtual + 1} de {totalPaginas}</span>
                      <button
                        type="button"
                        aria-label="Próxima página"
                        disabled={paginaAtual + 1 >= totalPaginas}
                        onClick={() => setPaginas((atuais) => ({ ...atuais, [obraId]: paginaAtual + 1 }))}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-superficie-600 hover:bg-superficie-100 disabled:cursor-not-allowed disabled:opacity-40"
                      ><ChevronRight className="h-4 w-4" /></button>
                    </nav>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function PainelInterativo(props: PropsObras | PropsTarefas) {
  const [ordenacao, setOrdenacao] = useState<OrdenacaoObrasPainel>(props.modo === "obras" ? props.ordenarInicial : "completude");

  useRetomarVista((texto) => {
    const salvo = JSON.parse(texto);
    if (salvo.ordenacaoObras) setOrdenacao(salvo.ordenacaoObras);
  });
  if (props.modo === "tarefas" && !props.tarefas.length) {
    return <p className="px-6 py-8 text-center text-sm text-superficie-500">Nenhuma tarefa urgente pendente.</p>;
  }
  if (props.modo === "tarefas") return <ListaTarefasUrgentes grupos={props.tarefas} />;

  return (
    <div>
      <div className="border-b border-borda bg-superficie-50 px-4 py-3">
        <SeletorOrdenacao valor={ordenacao} aoMudar={setOrdenacao} />
      </div>
      <div className="divide-y divide-superficie-100">
        {ordenarObrasCompletude(props.obras, ordenacao).map((obra) => (
          <LinkJornada vista={JSON.stringify({ ordenacaoObras: ordenacao })} key={obra.id} href={`/obras/${obra.id}`} className="block rounded-lg p-4 transition-colors hover:bg-superficie-50 group">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-superficie-900 group-hover:text-azul-700">{obra.nome}</p>
                {obra.cidade && <p className="text-xs text-superficie-500">{obra.cidade}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Etiqueta className={STATUS_OBRA[obra.status as StatusObra]?.classe}>{STATUS_OBRA[obra.status as StatusObra]?.rotulo}</Etiqueta>
                <span className="rounded-full bg-superficie-100 px-2 py-0.5 text-xs font-bold text-superficie-700">{obra.percentualTarefas}%</span>
              </div>
            </div>
            <div className="mb-1 flex flex-wrap gap-1 items-center justify-between text-xs text-superficie-500">
              <span>Tarefas: {obra.tarefasConcluidas}/{obra.totalTarefas} concluídas</span>
              {obra.tarefasAtrasadas > 0 && <span className="inline-flex items-center gap-1 font-semibold text-perigo"><AlertTriangle className="h-3 w-3" />{obra.tarefasAtrasadas} {obra.tarefasAtrasadas === 1 ? "atrasada" : "atrasadas"}</span>}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-superficie-100"><div className="h-full rounded-full bg-sucesso transition-all duration-500" style={{ width: `${obra.percentualTarefas}%` }} /></div>
          </LinkJornada>
        ))}
      </div>
    </div>
  );
}
