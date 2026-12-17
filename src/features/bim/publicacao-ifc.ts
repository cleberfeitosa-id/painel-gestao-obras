import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";
import {
  aplicarRevisao,
  prepararParcelas,
  VERSAO_REGRA,
  type CatalogoIfc,
} from "@/features/bim/memorial-orcamento";
import type { Servico } from "@/features/bim/execucao";

const campo = z.object({
  conjunto: z.string(),
  nome: z.string(),
  valor: z.union([z.string(), z.number()]),
  unidade: z.string().optional(),
});
const elemento = z.object({
  guid: z.string().regex(/^[0-3][a-zA-Z0-9_$]{21}$/),
  exp: z.number().int().positive(),
  colide: z.literal(false),
  nome: z.string(),
  tipo: z.string(),
  classe: z.string(),
  local: z.string(),
  ambiente: z.string().optional(),
  nivel: z.string().optional(),
  origem: z.string().optional(),
  cota: z.number().optional(),
  materiais: z.array(z.string()),
  faces: z.number().int().nonnegative(),
  area: z.number().nonnegative().optional(),
  fonte: z.string().optional(),
  campos: z.array(campo),
  caixas: z.array(campo),
});
export const esquemaLeituraIfc = z.object({
  obra: z.uuid(),
  orcamento: z.uuid().optional(),
  tarefa: z.uuid().optional(),
  sha: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  servico: z.string().min(1).max(400).optional(),
  versao: z.number().int().optional(),
});
export const esquemaPublicacaoIfc = esquemaLeituraIfc
  .omit({ tarefa: true })
  .required()
  .extend({
    usuario: z.uuid(),
    revisao: z.string().regex(/^[a-f0-9]{64}$/),
    modelo: z.string().trim().min(1).max(255),
    pecas: z
      .array(
        z.object({
          elemento,
          sequencia: z.number().int().nonnegative(),
          item: z.uuid().nullable().optional(),
          tarefa: z.uuid().nullable(),
          ambiente: z.string().trim().min(1).max(240),
        }),
      )
      .min(1)
      .max(1000),
  });
type Entrada = z.infer<typeof esquemaPublicacaoIfc>;
type Registro = Database["public"]["Tables"]["ifc_associacoes"]["Insert"];

// Reproduzir a regra no servidor sobre as propriedades declaradas. Os dados
// da peca sao evidencia da revisao humana, nao certificacao de producao.
export function montarPublicacao(p: Entrada, c: CatalogoIfc): Registro[] {
  if (
    c.usuario !== p.usuario ||
    c.atual.id !== p.orcamento ||
    c.atual.versao !== p.versao ||
    c.revisao !== p.revisao
  )
    throw Error("Catalogo desatualizado");
  if (
    !["elemento", "caixa42", "reboco"].includes(p.servico) &&
    !p.servico.startsWith("campo:")
  )
    throw Error("Servico invalido");
  const bases = prepararParcelas(
    p.pecas.map((v) => v.elemento),
    p.servico as Servico,
    c,
  );
  const escolhas = new Map<string, string | null>();
  for (const v of p.pecas)
    if (v.item !== undefined) escolhas.set(v.elemento.guid, v.item);
  return aplicarRevisao(bases, c, escolhas).map((parcela, j) => {
    const v = p.pecas[j],
      i = v.item ? parcela.linha : undefined;
    if (
      parcela.bloqueado ||
      (v.item && (!i || parcela.parcela <= 0)) ||
      (!i && v.tarefa)
    )
      throw Error("Associacao invalida");
    return {
      obra_id: p.obra,
      orcamento_id: p.orcamento,
      versao: p.versao,
      sha: p.sha,
      modelo: p.modelo,
      servico: p.servico,
      guid: v.elemento.guid,
      sequencia: v.sequencia + 1,
      decisao:
        v.item === undefined
          ? "restaurar"
          : v.item === null
            ? "excluir"
            : "conferir",
      item_id: i?.id ?? null,
      tarefa_id: v.tarefa,
      composicao_id: i?.composicao_id ?? null,
      composicao_versao: i?.atualizacaoComposicao ?? null,
      quantidade: i ? parcela.parcela : 0,
      unidade: i?.unidade ?? "",
      ambiente: v.ambiente,
      pavimento: parcela.pavimento,
      memoria: {
        ...parcela.identidade,
        formula: parcela.calculo?.formula ?? "",
        regra: VERSAO_REGRA,
        metodo: i && i.id !== parcela.item?.id ? "manual" : parcela.regra,
        motivo: parcela.justificativa,
        ambienteOriginal: parcela.ambiente,
        descricao: i?.descricao ?? null,
        codigo: i?.codigo ?? null,
      },
    };
  });
}
