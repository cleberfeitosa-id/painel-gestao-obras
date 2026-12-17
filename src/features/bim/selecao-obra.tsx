"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { X, Focus, ListChecks, ClipboardPlus, Calculator } from "lucide-react";
import { criarTarefaIfc } from "@/app/(protegido)/tarefas/acoes";
import { identificarElemento } from "@/features/bim/identificar-elemento";
import {
  montarAncora,
  type EquipeIfc,
  type Escolhida,
  type Retomada,
} from "@/features/bim/selecao-integrada";
import { medidas, previsto, type Servico } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";
import "./selecao-obra.css";

type Props = {
  grupo: Escolhida[];
  obra: string;
  usuario: string;
  sha: string;
  modelo: string;
  equipe: EquipeIfc;
  gerir: boolean;
  tarefa?: Retomada;
  aoCriar: (v: Retomada) => void;
  destacar: (pecas: Elemento[]) => void;
  limpar: () => void;
  remover: (e: Elemento) => void;
  orcar: (s: Servico) => void;
};
export function SelecaoObra(p: Props) {
  const [aberta, abrir] = useState(false);
  const [criando, criar] = useState<Escolhida[]>();
  const [servico, mudar] = useState<Servico>("elemento");
  const itens = p.grupo.map((t) => t.item);
  const opcoes = new Map<Servico, string>([["elemento", "Contar peças · UN"]]);
  if (aberta) {
    const servicos = new Map<Servico, string>([
      ["caixa42", "Caixas 4×2"],
      ["reboco", "Reboco · m²"],
    ]);
    for (const [id, c] of medidas(itens))
      servicos.set(id, c.nome + " · " + c.unidade);
    for (const [s, nome] of servicos)
      if (itens.every((e) => (previsto(e, s) ?? 0) > 0)) opcoes.set(s, nome);
  }
  const atual = opcoes.has(servico) ? servico : "elemento";
  const n = itens.length;
  return (
    <section className="vidro selecao-obra" aria-label="Seleção integrada">
      <div className="atalhos-selecao">
        <button aria-expanded={aberta} onClick={() => abrir(!aberta)}>
          <ListChecks />
          Seleção · {n}
        </button>
        <button
          aria-label="Enquadrar seleção"
          title="Enquadrar seleção"
          onClick={() => p.destacar(itens)}
        >
          <Focus />
        </button>
        {p.gerir && (
          <button className="primario" onClick={() => criar(p.grupo)}>
            <ClipboardPlus />
            Criar tarefa
          </button>
        )}
        <button
          aria-label="Limpar seleção integrada"
          title="Limpar seleção"
          onClick={p.limpar}
        >
          <X />
        </button>
      </div>
      {p.tarefa && (
        <Link
          className="tarefa-selecao"
          target="_blank"
          href={"/tarefas/" + p.tarefa.id}
        >
          Abrir tarefa · {p.tarefa.titulo} ↗
        </Link>
      )}
      {aberta && (
        <div className="pecas-selecao">
          {p.gerir && (
            <div className="atalhos-selecao">
              <select
                aria-label="Regra de quantidade"
                value={atual}
                onChange={(e) => mudar(e.target.value as Servico)}
              >
                {Array.from(opcoes, ([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
              <button className="primario" onClick={() => p.orcar(atual)}>
                <Calculator />
                Orçamento
              </button>
            </div>
          )}
          <small>
            {p.grupo.filter((t) => t.pdf).length} com referência PDF · IFC{" "}
            {p.sha.slice(0, 8)}
          </small>
          <div className="lista-selecao">
            {p.grupo.map(({ item, pdf }) => (
              <div className="atalhos-selecao" key={item.guid}>
                <button
                  className="ir-peca"
                  title={item.guid}
                  onClick={() => p.destacar([item])}
                >
                  {identificarElemento(item).titulo}
                  <small>
                    {item.nivel || item.local} · #{item.exp}
                    {pdf ? " · PDF " + pdf.pagina : ""}
                  </small>
                </button>
                <button
                  aria-label={"Remover peça " + item.exp}
                  onClick={() => p.remover(item)}
                >
                  <X />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {criando && (
        <NovaTarefa {...p} grupo={criando} fechar={() => criar(undefined)} />
      )}
    </section>
  );
}
function NovaTarefa({
  grupo,
  obra,
  modelo,
  sha,
  usuario,
  equipe,
  aoCriar,
  fechar,
}: Props & { fechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [id] = useState(() => crypto.randomUUID());
  const [erro, avisar] = useState("");
  const [ocupado, aguardar] = useState(false);
  const trava = useRef(false);
  const niveis = [
    ...new Set(grupo.map(({ item }) => item.nivel || item.local)),
  ];
  useEffect(() => {
    const d = dialogo.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={dialogo}
      aria-label="Nova tarefa IFC"
      className="vidro nova-tarefa-ifc"
      onCancel={(e) => {
        e.preventDefault();
        if (!trava.current) fechar();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (trava.current) return;
          const dados = new FormData(e.currentTarget);
          trava.current = true;
          aguardar(true);
          avisar("");
          try {
            const ancora = montarAncora(sha, modelo, grupo);
            const titulo = String(dados.get("titulo")).trim();
            const r = await criarTarefaIfc({
              id,
              obra,
              usuario,
              titulo,
              ancora,
              descricao: dados.get("descricao"),
              responsavel: dados.get("responsavel") || null,
              prioridade: dados.get("prioridade"),
              prazo: dados.get("prazo") || null,
            });
            if ("erro" in r) {
              avisar(r.erro ?? "Não foi possível registrar a tarefa.");
              return;
            }
            aoCriar({ id: r.id, ancora, titulo });
            fechar();
          } catch {
            avisar(
              "Sem confirmação do servidor. Tente novamente nesta janela para reaproveitar a mesma solicitação.",
            );
          } finally {
            trava.current = false;
            aguardar(false);
          }
        }}
      >
        <header>
          <h2>Nova tarefa no modelo</h2>
          <button
            type="button"
            disabled={ocupado}
            onClick={fechar}
            aria-label="Cancelar criação"
          >
            <X />
          </button>
        </header>
        <fieldset disabled={ocupado}>
          <div className="resumo-tarefa">
            <b>
              {grupo.length === 1 ? "1 peça" : grupo.length + " peças"} ·{" "}
              {niveis.slice(0, 2).join(", ")}
              {niveis.length > 2 ? "…" : ""}
            </b>
            <div>
              {modelo} · {sha.slice(0, 10)}
            </div>
          </div>
          <label>
            Título
            <input
              name="titulo"
              autoFocus
              required
              maxLength={200}
              placeholder="Ex. Instalar tomadas da sala 02"
            />
          </label>
          <label>
            Orientações
            <textarea name="descricao" rows={3} maxLength={4000} />
          </label>
          <label>
            Responsável
            <select name="responsavel">
              <option value="">Sem responsável</option>
              {equipe.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
          <div className="dupla-tarefa">
            <label>
              Prioridade
              <select name="prioridade" defaultValue="media">
                <option value="baixa">Baixa</option>
                <option value="media">Média</option>
                <option value="alta">Alta</option>
                <option value="urgente">Urgente</option>
              </select>
            </label>
            <label>
              Prazo
              <input name="prazo" type="date" />
            </label>
          </div>
          {erro && <p role="alert">{erro}</p>}
          <button className="primario" type="submit">
            {ocupado ? "Salvando…" : "Salvar tarefa e seleção"}
          </button>
        </fieldset>
      </form>
    </dialog>
  );
}
