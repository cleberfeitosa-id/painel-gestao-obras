import { z } from "zod";
import type { SaldoInsumoIfc } from "@/lib/supabase/database.types";
import type { InsumoCompra } from "@/app/(protegido)/obras/[id]/compras/acoes";
import type { Nota } from "@/components/compras/nota-fiscal";

export const hashXml = z.string().regex(/^[a-f0-9]{64}$/);
export const cabecalhoNfe = z
  .object({
    hash: hashXml,
    chave: z.string().regex(/^\d{20}55\d{22}$/),
    data: z.iso.date(),
    fornecedor: z.string().trim().min(1).max(200),
    cnpj: z.string().regex(/^\d{14}$/),
    serie: z.string().regex(/^\d{1,3}$/),
    numeroNota: z.string().regex(/^\d{1,9}$/),
    alertas: z.array(z.string()).max(0),
  })
  .refine(
    (n) =>
      n.chave.slice(6, 34) ===
      n.cnpj + "55" + n.serie.padStart(3, "0") + n.numeroNota.padStart(9, "0"),
  );

export function referencia(n: Nota) {
  const { hash, chave, data, fornecedor, cnpj, serie, numeroNota, alertas } = n;
  return { hash, chave, data, fornecedor, cnpj, serie, numeroNota, alertas };
}
const decimal = z
  .number()
  .nonnegative()
  .max(1e9)
  .refine((n) => Number(n.toFixed(4)) === n);
const texto = (max: number) => z.string().trim().min(1).max(max);
export const produtoNfe = z.object({
  n: z.number().int().min(1).max(990),
  quantidade: decimal.refine((n) => n > 0),
  unitario: decimal,
  total: z.number().nonnegative(),
  codigo: texto(80),
  descricao: texto(300),
  unidade: texto(20),
  gtin: z
    .string()
    .regex(/^(?:\d{8}|\d{12,14})$/)
    .optional(),
  ncm: texto(8),
  cfop: texto(4),
  ajuste: z.literal(false),
  bloqueio: z.literal(""),
});
export type Candidata = {
  id: string;
  servico: string;
  componente: string;
  unidade: string;
  quantidade: number;
  preco: number;
  fornecedor: string | null;
  data: string;
  documento: string | null;
};
export type ReferenciaFiscal = { item: string; hash: string; rotulo: string };

export function destinoDoSaldo(r: SaldoInsumoIfc): InsumoCompra {
  const previsto = r.contratado * r.coeficiente;
  return {
    componenteId: r.componente_id,
    orcamentoItemId: r.item_id,
    orcamentoCodigo: r.servico,
    orcamentoDescricao: r.descricao,
    quantidadeComposicao: r.contratado,
    quantidadePrevista: previsto,
    valorPrevisto: previsto * r.custo_unitario,
    codigo: r.codigo,
    nome: r.nome,
    unidade: r.unidade,
    coeficiente: r.coeficiente,
    custoUnitario: r.custo_unitario,
    composicaoId: r.composicao_id,
    composicaoCodigo: r.codigo_composicao,
    composicaoNome: r.composicao,
    categoria: r.categoria,
    quantidadeReal: 0,
    valorUnitarioReal: 0,
    quantidadeComprada: r.comprado,
    valorComprado: r.valor,
    comprasAnteriores: [],
  };
}

export function alertaLuminaria(servico: string | null, insumo: string) {
  return /\bLED\b/i.test(servico ?? "") && /\bfluorescentes?\b/i.test(insumo)
    ? "O serviço indica LED e o insumo menciona fluorescente. Confirme o corpo e os soquetes antes da compra."
    : null;
}
