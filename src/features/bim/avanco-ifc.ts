import type { Database } from "@/lib/supabase/database.types";
import { STATUS_TAREFA } from "@/lib/domain/rotulos";
import type { Elemento } from "@/features/bim/quantitativos";

export type VinculoIfc =
  Database["public"]["Views"]["ifc_associacoes_atuais"]["Row"] & {
    quantitativo?: { id: string; data: string };
  };
export type TarefaIfc = Pick<
  Database["public"]["Tables"]["tarefas"]["Row"],
  "id" | "titulo" | "aprovacao" | "status"
>;
export type ColaboracaoIfc = {
  registros: VinculoIfc[];
  tarefas: TarefaIfc[];
  usuario: string;
  financeiro: boolean;
  erroQuantitativos?: string;
  historico?: {
    id: string;
    versao: number;
    quantidade: number;
    unidade: string;
    criado_em: string;
    descricao: string | null;
  }[];
};
export const SEM_AMBIENTE = "Ambiente não identificado";
export function ambienteIfc(e: Elemento) {
  const limpar = (s: string) => s.trim().replace(/\s+/g, " ");
  const identificavel = (s: string) =>
    !!s && s !== e.guid && !/^(?:<?nenhum>?|undefined|null|n\/a|-)$/i.test(s);
  if (e.ambiente && identificavel(limpar(e.ambiente)))
    return limpar(e.ambiente);
  const candidatos = e.campos
    .filter((c) =>
      /^(?:ambiente|nome do ambiente|sala|espaço|room(?: name)?|space(?: name)?)$/i.test(
        c.nome.trim(),
      ),
    )
    .map((c) => limpar(String(c.valor)))
    .filter(identificavel);
  // O circuito pode alimentar varias salas e a cota nao define o ambiente.
  const valores = new Set(candidatos.map((s) => s.toLocaleLowerCase("pt-BR")));
  return valores.size === 1 ? candidatos[0] : SEM_AMBIENTE;
}
export function rotuloAmbiente(pavimento: string, ambiente: string) {
  return pavimento + " · " + ambiente;
}
export function valido(v: VinculoIfc) {
  return v.decisao === "conferir" && v.vigente && !v.duplicado;
}
export function situacaoVinculo(v: VinculoIfc) {
  if (v.duplicado) return "Vínculo duplicado";
  if (!v.vigente) return "Rever vínculo";
  if (v.decisao !== "conferir")
    return v.decisao === "excluir" ? "Excluído" : "Restaurado";
  if (!v.tarefa_id || !v.status) return "Sem tarefa";
  if (v.aprovacao === "reprovado") return "Tarefa reprovada";
  if (v.status === "em_execucao") return "Em execução · quantidade a informar";
  if (v.status === "concluido")
    return v.aprovacao === "aprovado"
      ? "Tarefa concluída e aprovada"
      : "Concluída · aguarda aprovação";
  return STATUS_TAREFA[v.status].rotulo;
}
export function projetado(v: VinculoIfc) {
  return valido(v) &&
    v.tarefa_id &&
    v.status === "concluido" &&
    v.aprovacao !== "reprovado"
    ? v.quantidade
    : 0;
}
export function resumoAvanco(registros: VinculoIfc[]) {
  const grupos = new Map<
    string,
    {
      linha: VinculoIfc;
      vinculado: number;
      concluido: number;
      andamento: number;
      aprovado: number;
      pendencias: number;
      pecas: VinculoIfc[];
    }
  >();
  for (const v of registros) {
    if (v.decisao !== "conferir") continue;
    const k = JSON.stringify([v.orcamento_id, v.versao, v.item_id]);
    let g = grupos.get(k);
    if (!g) {
      g = {
        linha: v,
        vinculado: 0,
        concluido: 0,
        andamento: 0,
        aprovado: 0,
        pendencias: 0,
        pecas: [],
      };
      grupos.set(k, g);
    }
    g.pecas.push(v);
    if (!valido(v)) {
      g.pendencias++;
      continue;
    }
    g.linha = v;
    g.vinculado += v.quantidade;
    g.concluido += projetado(v);
    if (v.aprovacao === "aprovado") g.aprovado += projetado(v);
    if (v.status === "em_execucao" && v.aprovacao !== "reprovado")
      g.andamento += v.quantidade;
  }
  return Array.from(grupos.values());
}
