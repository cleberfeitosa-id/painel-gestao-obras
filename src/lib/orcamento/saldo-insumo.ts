import { unidade } from "@/components/compras/nota-fiscal";

type Linha = {
  orcamento_item_id: string | null;
  composicao_id: string | null;
  composicao_componente_id: string | null;
  quantidade: number;
  unidade: string;
  valor_unitario: number;
};
type Servico = {
  id: string;
  composicao_id: string | null;
  quantidade: number | null;
};
type Material = {
  id: string;
  composicao_id: string;
  quantidade: number;
  custo_unitario: number;
  unidade: string;
};
export type SaldoOrcado = {
  previsto: number;
  comprado: number;
  quantidade: number;
  orcado: number;
  gasto: number;
  valor: number;
  unidade: string;
};
const arredondar = (valor: number, casas: number) =>
  Number(valor.toFixed(casas));

export function saldosOrcados(
  linhas: Linha[],
  servicos: Servico[],
  materiais: Material[],
) {
  const itens = new Map(servicos.map((s) => [s.id, s]));
  const componentes = new Map(materiais.map((m) => [m.id, m]));
  const saldos = new Map<string, SaldoOrcado | null>();
  for (const l of linhas) {
    if (!l.orcamento_item_id || !l.composicao_componente_id) continue;
    const k = l.orcamento_item_id + "/" + l.composicao_componente_id;
    const s = itens.get(l.orcamento_item_id),
      m = componentes.get(l.composicao_componente_id);
    if (
      !s ||
      !m ||
      s.quantidade == null ||
      s.quantidade <= 0 ||
      m.composicao_id !== s.composicao_id ||
      (l.composicao_id != null && l.composicao_id !== s.composicao_id) ||
      !unidade(m.unidade) ||
      unidade(m.unidade) !== unidade(l.unidade)
    ) {
      saldos.set(k, null);
      continue;
    }
    if (saldos.get(k) === null) continue;
    const previsto = s.quantidade * m.quantidade;
    const saldo = saldos.get(k) ?? {
      previsto,
      comprado: 0,
      quantidade: 0,
      orcado: previsto * m.custo_unitario,
      gasto: 0,
      valor: 0,
      unidade: m.unidade,
    };
    saldo.comprado += l.quantidade;
    saldo.gasto += l.quantidade * l.valor_unitario;
    saldos.set(k, saldo);
  }
  for (const v of saldos.values()) {
    if (!v) continue;
    v.quantidade = arredondar(v.previsto - v.comprado, 4);
    v.previsto = arredondar(v.previsto, 4);
    v.orcado = arredondar(v.orcado, 2);
    v.gasto = arredondar(v.gasto, 2);
    v.valor = arredondar(v.orcado - v.gasto, 2);
  }
  return (l: Linha) =>
    saldos.get(l.orcamento_item_id + "/" + l.composicao_componente_id);
}
