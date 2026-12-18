"use client";

import { useState, useTransition } from "react";
import { FILTROS_TAREFAS, atualizarFiltrosTarefas } from "@/lib/jornada-obras";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X, SlidersHorizontal } from "lucide-react";
import { Campo, Selecao, Botao } from "@/components/ui";
import { OPCOES_SITUACAO_TAREFA, OPCOES_PRIORIDADE } from "@/lib/domain/rotulos";
import type { ExecutorRow, ObraRow, PerfilRow } from "@/lib/supabase/database.types";

interface FiltrosTarefasProps {
  obras: Pick<ObraRow, "id" | "nome">[];
  responsaveis: Pick<PerfilRow, "id" | "nome">[];
  supervisores: Pick<PerfilRow, "id" | "nome">[];
  executores: Pick<ExecutorRow, "id" | "nome">[];
  plantas: { id: string; nome: string; obra_id: string }[];
  tags: { id: string; nome: string }[];
  medicoes?: {
    id: string;
    titulo: string;
    obra_id: string;
    obras: { nome: string } | null;
  }[];
}

const OPCOES_PRAZO = [
  { valor: "atrasadas", rotulo: "Atrasadas" },
  { valor: "hoje", rotulo: "Vencem hoje" },
  { valor: "semana", rotulo: "Esta semana" },
  { valor: "sem_prazo", rotulo: "Sem prazo" },
];

const OPCOES_LOCALIZACAO = [
  { valor: "com_local", rotulo: "Com localização" },
  { valor: "sem_local", rotulo: "Sem localização" },
];

const OPCOES_MEDIACAO = [
  { valor: "com_medicao", rotulo: "Com medição" },
  { valor: "sem_medicao", rotulo: "Sem medição" },
];

const OPCOES_ORDENAR = [
  { valor: "prazo", rotulo: "Prazo" },
  { valor: "prioridade", rotulo: "Prioridade" },
  { valor: "criacao", rotulo: "Criação" },
];

export function FiltrosTarefas({
  obras,
  responsaveis,
  supervisores,
  executores,
  plantas,
  tags,
  medicoes = [],
}: FiltrosTarefasProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [busca, setBusca] = useState(searchParams.get("busca") ?? "");

  const obraIdSelecionada = searchParams.get("obra");
  const medicoesFiltradas = obraIdSelecionada
    ? medicoes.filter((m) => m.obra_id === obraIdSelecionada)
    : medicoes;
  const plantasFiltradas = obraIdSelecionada
    ? plantas.filter((planta) => planta.obra_id === obraIdSelecionada)
    : plantas;

  const [carregando, iniciar] = useTransition();
  const ativos = FILTROS_TAREFAS.filter((c) => searchParams.get(c));
  const extras = ativos.filter((c) => !["busca", "obra", "status"].includes(c));
  const [expandido, expandir] = useState(false);
  const aplicar = (mudancas: Record<string, string>) => {
    const destino = atualizarFiltrosTarefas(searchParams, { busca: busca.trim(), ...mudancas });
    iniciar(() => router.push(destino, { scroll: false }));
  };
  const limpar = () => {
    setBusca("");
    expandir(false);
    const params = new URLSearchParams();
    if (obraIdSelecionada) params.set("obra", obraIdSelecionada);
    const voltar = searchParams.get("voltar");
    if (voltar) params.set("voltar", voltar);
    iniciar(() => router.push(params.size ? `/tarefas?${params}` : "/tarefas", { scroll: false }));
  };

  return (
    <form aria-label="Filtros de tarefas" aria-busy={carregando} onSubmit={(e) => { e.preventDefault(); aplicar({}); }}>
      <fieldset disabled={carregando} className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_auto] xl:items-end [&>div]:min-w-0">
          <Campo rotulo="Buscar tarefa" name="busca" type="search" value={busca}
            onChange={(e) => setBusca(e.target.value)} placeholder="Título, descrição ou código" />
          <Selecao
            rotulo="Obra"
            name="obra"
            value={searchParams.get("obra") ?? ""}
             onChange={(e) => {
               const novaObra = e.target.value;
               const plantaAtual = searchParams.get("planta") ?? "";
               const plantaCompativel = !novaObra || plantas.some(
                 (planta) => planta.id === plantaAtual && planta.obra_id === novaObra,
               );
               aplicar({ obra: novaObra, planta: plantaCompativel ? plantaAtual : "" });
             }}
          >
            <option value="">Todas as obras</option>
            {obras.map((obra) => (
              <option key={obra.id} value={obra.id}>
                {obra.nome}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Status"
            name="status"
            value={searchParams.get("status") ?? ""}
            onChange={(e) => aplicar({ status: e.target.value })}
          >
            <option value="">Todos os status</option>
            {OPCOES_SITUACAO_TAREFA.map((opcao) => (
              <option key={opcao.valor} value={opcao.valor}>
                {opcao.valor === "concluido" ? "Aguardando aprovação" : opcao.rotulo}
              </option>
            ))}
          </Selecao>
          <div className="flex items-end gap-2">
            <Botao type="submit" variante="contorno" carregando={carregando}><Search aria-hidden className="size-4" />Buscar</Botao>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Botao type="button" variante="fantasma" aria-expanded={expandido} aria-controls="filtros-extras" onClick={() => expandir(!expandido)}>
            <SlidersHorizontal aria-hidden className="size-4" />{expandido ? "Menos filtros" : "Mais filtros"}{extras.length > 0 && ` (${extras.length})`}
          </Botao>
          {ativos.some((c) => c !== "obra") && <Botao type="button" variante="fantasma" onClick={limpar}>
            <X aria-hidden className="size-4" /> Limpar filtros
          </Botao>}
        </div>
        <div id="filtros-extras" hidden={!expandido} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 [&>div]:min-w-0">
          <Selecao
            rotulo="Planta"
            name="planta"
            value={searchParams.get("planta") ?? ""}
            onChange={(e) => aplicar({ planta: e.target.value })}
          >
            <option value="">Todas as plantas</option>
             {plantasFiltradas.map((planta) => (
              <option key={planta.id} value={planta.id}>
                {planta.nome}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Tag"
            name="tag"
            value={searchParams.get("tag") ?? ""}
            onChange={(e) => aplicar({ tag: e.target.value })}
          >
            <option value="">Todas as tags</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.nome}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Responsável"
            name="responsavel"
            value={searchParams.get("responsavel") ?? ""}
            onChange={(e) => aplicar({ responsavel: e.target.value })}
          >
            <option value="">Todos os responsáveis</option>
            {responsaveis.map((perfil) => (
              <option key={perfil.id} value={perfil.id}>
                {perfil.nome}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Supervisor"
            name="supervisor"
            value={searchParams.get("supervisor") ?? ""}
            onChange={(e) => aplicar({ supervisor: e.target.value })}
          >
            <option value="">Todos os supervisores</option>
            {supervisores.map((perfil) => (
              <option key={perfil.id} value={perfil.id}>
                {perfil.nome}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Executor"
            name="executor"
            value={searchParams.get("executor") ?? ""}
            onChange={(e) => aplicar({ executor: e.target.value })}
          >
            <option value="">Todos os executores</option>
            {executores.map((executor) => (
              <option key={executor.id} value={executor.id}>
                {executor.nome}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Prioridade"
            name="prioridade"
            value={searchParams.get("prioridade") ?? ""}
            onChange={(e) => aplicar({ prioridade: e.target.value })}
          >
            <option value="">Todas as prioridades</option>
            {OPCOES_PRIORIDADE.map((opcao) => (
              <option key={opcao.valor} value={opcao.valor}>
                {opcao.rotulo}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Prazo"
            name="prazo"
            value={searchParams.get("prazo") ?? ""}
            onChange={(e) => aplicar({ prazo: e.target.value })}
          >
            <option value="">Qualquer prazo</option>
            {OPCOES_PRAZO.map((opcao) => (
              <option key={opcao.valor} value={opcao.valor}>
                {opcao.rotulo}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Localização"
            name="localizacao"
            value={searchParams.get("localizacao") ?? ""}
            onChange={(e) => aplicar({ localizacao: e.target.value })}
          >
            <option value="">Qualquer localização</option>
            {OPCOES_LOCALIZACAO.map((opcao) => (
              <option key={opcao.valor} value={opcao.valor}>
                {opcao.rotulo}
              </option>
            ))}
          </Selecao>
          <Selecao
            rotulo="Medição"
            name="medicao"
            value={searchParams.get("medicao") ?? ""}
            onChange={(e) => aplicar({ medicao: e.target.value })}
          >
            <option value="">Todas as medições</option>
            {OPCOES_MEDIACAO.map((opcao) => (
              <option key={opcao.valor} value={opcao.valor}>
                {opcao.rotulo}
              </option>
            ))}
            {medicoesFiltradas.length > 0 && (
              <optgroup label="Por medição específica">
                {medicoesFiltradas.map((medicao) => (
                  <option key={medicao.id} value={medicao.id}>
                    {obraIdSelecionada
                      ? medicao.titulo
                      : `${medicao.titulo} (${medicao.obras?.nome ?? "Obra"})`}
                  </option>
                ))}
              </optgroup>
            )}
          </Selecao>
          <Selecao
            rotulo="Ordenar por"
            name="ordenar"
            value={searchParams.get("ordenar") ?? ""}
            onChange={(e) => aplicar({ ordenar: e.target.value })}
          >
            <option value="">Mais recentes</option>
            {OPCOES_ORDENAR.map((opcao) => (
              <option key={opcao.valor} value={opcao.valor}>
                {opcao.rotulo}
              </option>
            ))}
          </Selecao>
        </div>
        {!expandido && extras.length > 0 && (
          <div className="flex flex-wrap gap-2 text-sm text-superficie-700">
            {extras.map((chave) => {
              const valor = searchParams.get(chave)!;
              const nomes: Record<string, string | undefined> = {
                planta: plantasFiltradas.find((o) => o.id === valor)?.nome,
                tag: tags.find((o) => o.id === valor)?.nome,
                responsavel: responsaveis.find((o) => o.id === valor)?.nome,
                supervisor: supervisores.find((o) => o.id === valor)?.nome,
                executor: executores.find((o) => o.id === valor)?.nome,
                medicao: medicoesFiltradas.find((o) => o.id === valor)?.titulo,
              };
              const opcao = [...OPCOES_ORDENAR, ...OPCOES_PRAZO, ...OPCOES_LOCALIZACAO, ...OPCOES_MEDIACAO, ...OPCOES_PRIORIDADE].find((o) => o.valor === valor);
              const rotulo = ({ responsavel: "Responsável", pagina: "Página", medicao: "Medição", localizacao: "Localização" } as Record<string, string>)[chave] ?? chave[0].toUpperCase() + chave.slice(1);
              const texto = `${rotulo}: ${nomes[chave] ?? opcao?.rotulo ?? (chave === "pagina" ? valor : "Indisponível")}`;
              return <button key={chave} type="button" aria-label={`Remover ${texto}`} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg bg-superficie-100 px-3 text-left" onClick={() => aplicar({ [chave]: "" })}>
                {texto} <X aria-hidden className="size-4 shrink-0" />
              </button>;
            })}
          </div>
        )}
      </fieldset>
    </form>
  );
}
