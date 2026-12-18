import { valido, type VinculoIfc } from "@/features/bim/avanco-ifc";
import { unidadeOrcamento } from "@/features/bim/correspondencia-orcamento";
import {
  compativel,
  medidaParcela,
  type LinhaOrcamentoIfc,
} from "@/features/bim/memorial-orcamento";
import type { Elemento } from "@/features/bim/quantitativos";
import type { Servico } from "@/features/bim/execucao";
import { guidIfc } from "@/features/bim/selecao-integrada";

type Contexto = {
  obra: string;
  orcamento: string;
  versao: number;
  sha: string;
  servico: Servico;
  unidade: string;
  financeiro: boolean;
};

// Simulacao local por linha. Nao reaproveitar totais por GUID de outras
// regras, o avanco projetado (sem aprovacao) nem o arquivo de simulacao.
export function planejarFrente(
  itens: Elemento[],
  linha: LinhaOrcamentoIfc,
  contexto: Contexto,
  registros: VinculoIfc[],
) {
  const { obra, orcamento, versao, sha, servico, financeiro } = contexto;
  const unidade = unidadeOrcamento(contexto.unidade);
  if (!unidade || !compativel(linha, unidade)) return;
  const unicos = new Map<string, VinculoIfc | null>();
  for (const v of registros) {
    if (
      v.obra_id !== obra ||
      v.orcamento_id !== orcamento ||
      v.versao !== versao ||
      v.sha !== sha ||
      v.servico !== servico
    )
      continue;
    unicos.set(v.guid, unicos.has(v.guid) ? null : v);
  }
  const vistos = new Set<string>(),
    repetidos = new Set<string>();
  for (const e of itens) {
    if (vistos.has(e.guid)) repetidos.add(e.guid);
    vistos.add(e.guid);
  }
  const tarefas = new Map<
    string,
    { vinculo: VinculoIfc; quantidade: number; pecas: number }
  >();
  let total = 0,
    aprovadas = 0,
    executado = 0,
    vinculadas = 0,
    medidas = 0;
  const fora = { invalidas: 0, excluidas: 0, outras: 0, divergentes: 0 };
  for (const e of itens) {
    const parcela = medidaParcela(e, servico);
    if (
      e.colide ||
      !guidIfc.safeParse(e.guid).success ||
      repetidos.has(e.guid) ||
      parcela?.unidade !== unidade
    ) {
      fora.invalidas++;
      continue;
    }
    const q = parcela.quantidade;
    const v = unicos.get(e.guid);
    if (v === null) {
      fora.divergentes++;
      continue;
    }
    if (v?.decisao === "excluir") {
      fora.excluidas++;
      continue;
    }
    if (v && v.decisao !== "restaurar") {
      if (v.item_id !== linha.id) {
        fora.outras++;
        continue;
      }
      if (
        !valido(v) ||
        v.composicao_id !== linha.composicao_id ||
        v.composicao_versao !== linha.atualizacaoComposicao ||
        unidadeOrcamento(v.unidade) !== unidade ||
        v.quantidade !== q
      ) {
        fora.divergentes++;
        continue;
      }
      vinculadas++;
      if (v.tarefa_id) {
        const tarefa = tarefas.get(v.tarefa_id) ?? {
          vinculo: v,
          quantidade: 0,
          pecas: 0,
        };
        tarefa.quantidade += q;
        tarefa.pecas++;
        tarefas.set(v.tarefa_id, tarefa);
        if (v.status === "concluido" && v.aprovacao === "aprovado") {
          executado += q;
          aprovadas++;
        }
      }
    }
    medidas++;
    total += q;
  }
  if (!Number.isFinite(total)) return;
  const preco =
    financeiro &&
    linha.preco !== null &&
    linha.preco >= 0 &&
    Number.isFinite(linha.preco * total)
      ? linha.preco
      : undefined;
  return {
    unidade,
    total,
    medidas,
    fora,
    vinculadas,
    tarefas: [...tarefas.values()],
    aprovadas,
    executado: aprovadas ? executado : undefined,
    semAprovacao: total - executado,
    preco,
    custo: preco !== undefined && medidas ? total * preco : undefined,
  };
}

export function dimensionarRecursos(
  quantidade: number,
  linha: LinhaOrcamentoIfc,
) {
  const recursos = [];
  let invalidos = 0,
    horas = 0,
    incompleta = false;
  for (const r of linha.recursos ?? []) {
    const unidade = unidadeOrcamento(r.unidade);
    const necessidade = quantidade * r.quantidade;
    const pessoal = r.categoria === "mao_de_obra";
    if (
      !unidade ||
      !r.nome.trim() ||
      !Number.isFinite(r.quantidade) ||
      r.quantidade < 0 ||
      !Number.isFinite(necessidade) ||
      necessidade < 0
    ) {
      invalidos++;
      if (pessoal) incompleta = true;
      continue;
    }
    recursos.push({ ...r, unidade, necessidade });
    if (pessoal) {
      if (["h", "hora", "horas", "hh", "h-h"].includes(unidade))
        horas += r.quantidade;
      else incompleta = true;
    }
  }
  const trabalho =
    !incompleta &&
    horas > 0 &&
    Number.isFinite(horas * quantidade) &&
    Number.isFinite(1 / horas)
      ? { coeficiente: horas, horas: horas * quantidade, rendimento: 1 / horas }
      : undefined;
  return { recursos, invalidos, trabalho, incompleta };
}

// Uma viagem nao pode completar duas concretagens em dias distintos.
export function organizarConcretagem(
  volume: number,
  capacidade: number,
  lote = volume,
) {
  if (![volume, capacidade, lote].every((v) => Number.isFinite(v) && v > 0))
    return;
  const arredondar = (n: number) =>
    Math.max(1, Math.ceil(n - Number.EPSILON * 8 * n));
  const etapas = arredondar(volume / lote);
  const ultima = volume - (etapas - 1) * lote;
  const porEtapa = arredondar(lote / capacidade),
    finais = arredondar(ultima / capacidade);
  const viagens = (etapas - 1) * porEtapa + finais;
  if (
    !Number.isSafeInteger(viagens) ||
    !Number.isSafeInteger(etapas) ||
    ultima <= 0
  )
    return;
  return { etapas, lote, porEtapa, ultima, finais, viagens };
}
