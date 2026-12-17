import { z } from "zod";
import { guidIfc } from "@/features/bim/selecao-integrada";
import { valido, type VinculoIfc } from "@/features/bim/avanco-ifc";
import type { Parcela } from "@/features/bim/memorial-orcamento";
import type { Json } from "@/lib/supabase/database.types";

export const esquemaAprovar = z.object({
  obra: z.uuid(),
  usuario: z.uuid(),
  orcamento: z.uuid(),
  versao: z.number().int(),
  revisao: z.string().regex(/^[a-f0-9]{64}$/),
  sha: z.string().regex(/^[a-f0-9]{64}$/),
  servico: z.string().min(1).max(400),
  item: z.uuid(),
  origens: z
    .record(guidIfc, z.number().int().positive())
    .refine((o) => Object.keys(o).length > 0 && Object.keys(o).length <= 1000),
});
export const memoriaAprovada = z.object({
  recursos: z.array(
    z.object({
      nome: z.string(),
      unidade: z.string(),
      coeficiente: z.number(),
      necessidade: z.number(),
    }),
  ),
  pecas: z.array(
    z.object({
      guid: guidIfc,
      sequencia: z.number(),
      quantidade: z.number(),
      formula: z.string().nullable(),
    }),
  ),
  linha: z.object({ nome: z.string() }),
});

export function paraAprovar(parcelas: Parcela[]) {
  const item = parcelas[0]?.linha;
  const origens: Record<string, number> = {};
  let quantidade = 0;
  if (!item || !item.composicao_id || !item.recursos?.length) return;
  for (const p of parcelas) {
    const v = p.vinculo;
    if (
      p.situacao !== "Conferido" ||
      !v ||
      !valido(v) ||
      p.bloqueado ||
      v.item_id !== item.id ||
      v.guid !== p.elemento.guid ||
      v.composicao_id !== item.composicao_id ||
      v.quantidade !== p.parcela ||
      v.unidade !== item.unidade ||
      p.parcela <= 0 ||
      !Number.isFinite(p.parcela)
    )
      return;
    if (v.quantitativo) continue;
    if (Object.hasOwn(origens, v.guid)) return;
    origens[v.guid] = v.sequencia;
    quantidade += p.parcela;
  }
  const n = Object.keys(origens).length;
  if (!n || n > 1000) return;
  return { origens, quantidade, n, item };
}
type Lote = {
  id: string;
  criado_em: string;
  orcamento_id: string;
  versao: number;
  sha: string;
  servico: string;
  item_id: string;
  origens: Json;
};
function chave(
  l: Pick<Lote, "orcamento_id" | "versao" | "sha" | "servico" | "item_id">,
  guid: string,
  seq: number,
) {
  return JSON.stringify([
    l.orcamento_id,
    l.versao,
    l.sha,
    l.servico,
    l.item_id,
    guid,
    seq,
  ]);
}
export function indexarAprovacoes(lotes: Lote[]) {
  const mapa = new Map<string, { id: string; data: string }>();
  for (const l of lotes) {
    if (!l.origens || typeof l.origens !== "object" || Array.isArray(l.origens))
      continue;
    for (const [guid, seq] of Object.entries(l.origens))
      if (typeof seq === "number")
        mapa.set(chave(l, guid, seq), { id: l.id, data: l.criado_em });
  }
  return (v: VinculoIfc) =>
    v.item_id && valido(v)
      ? mapa.get(chave({ ...v, item_id: v.item_id }, v.guid, v.sequencia))
      : undefined;
}
