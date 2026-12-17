import { formatarMoeda } from "@/lib/utils";
import type { SaldoOrcado } from "@/lib/orcamento/saldo-insumo";

export function SaldoOrcadoCompra({ saldo }: { saldo?: SaldoOrcado | null }) {
  if (!saldo)
    return (
      <p className="text-xs text-superficie-500">
        {saldo === null
          ? "Conferir vínculo, quantidade e unidade"
          : "Sem vínculo com insumo orçado"}
      </p>
    );
  const qtd = (v: number) =>
    v.toLocaleString("pt-BR", { maximumFractionDigits: 4 }) +
    " " +
    saldo.unidade;
  return (
    <div className="space-y-1 text-xs tabular-nums">
      <p
        className={
          saldo.quantidade < 0
            ? "font-semibold text-perigo"
            : "font-medium text-superficie-800"
        }
      >
        {saldo.quantidade < 0 ? "Acima do previsto" : "Disponível"} ·{" "}
        {qtd(Math.abs(saldo.quantidade))}
      </p>
      <p
        className={
          saldo.valor < 0
            ? "font-semibold text-perigo"
            : "font-semibold text-sucesso"
        }
      >
        {saldo.valor < 0 ? "Acima do orçamento" : "Saldo em valor"} ·{" "}
        {formatarMoeda(Math.abs(saldo.valor))}
      </p>
      <details>
        <summary className="cursor-pointer py-1 font-medium text-azul-700">
          Ver cálculo
        </summary>
        <p>
          Orçado · {qtd(saldo.previsto)} · {formatarMoeda(saldo.orcado)}
        </p>
        <p>
          Comprado · {qtd(saldo.comprado)} · {formatarMoeda(saldo.gasto)}
        </p>
        <p className="mt-1 text-superficie-500">
          Acumulado do insumo neste serviço, incluindo as demais compras. Não
          representa estoque.
        </p>
      </details>
    </div>
  );
}
