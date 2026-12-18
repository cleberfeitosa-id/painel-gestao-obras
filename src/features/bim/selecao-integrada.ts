import { z } from "zod";
import { ambienteIfc } from "@/features/bim/avanco-ifc";
import type { Elemento } from "@/features/bim/quantitativos";

export const guidIfc = z.string().regex(/^[0-3][a-zA-Z0-9_$]{21}$/);
const origemPdf = z.object({
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  pagina: z.number().int().positive(),
  origem: z.enum(["simbolo", "projecao"]).optional(),
  x: z.number(),
  y: z.number(),
});
export type OrigemPdf = z.infer<typeof origemPdf>;
export type Escolhida = { item: Elemento; pdf?: OrigemPdf };
export const ancoraIfc = z
  .object({
    sha: z.string().regex(/^[0-9a-f]{64}$/),
    execucao: z.literal("elemento").optional(),
    modelo: z.string().trim().min(1).max(255),
    pecas: z
      .array(
        z.object({
          guid: guidIfc,
          pavimento: z.string().max(255),
          ambiente: z.string().max(240),
          pdf: origemPdf.optional(),
        }),
      )
      .min(1)
      .max(500),
  })
  .refine((a) => new Set(a.pecas.map((p) => p.guid)).size === a.pecas.length);
export type AncoraIfc = z.infer<typeof ancoraIfc>;
export const pedidoTarefaIfc = z.object({
  id: z.uuid(),
  obra: z.uuid(),
  usuario: z.uuid(),
  titulo: z.string().trim().min(1).max(200),
  descricao: z.string().trim().max(4000),
  prioridade: z.enum(["baixa", "media", "alta", "urgente"]),
  prazo: z.iso.date().nullable(),
  responsavel: z.uuid().nullable(),
  supervisor: z.uuid().nullable().default(null),
  exigeFoto: z.boolean().default(false),
  ancora: ancoraIfc,
});
export function montarAncora(sha: string, modelo: string, pecas: Escolhida[]) {
  return ancoraIfc.parse({
    sha,
    modelo,
    pecas: pecas.map(({ item, pdf }) => ({
      guid: item.guid,
      pavimento: (item.nivel || item.local).slice(0, 255),
      ambiente: ambienteIfc(item).slice(0, 240),
      ...(pdf ? { pdf } : {}),
    })),
  });
}
export function unirSelecao(atuais: Escolhida[], novas: Escolhida[]) {
  const mapa = new Map(atuais.map((p) => [p.item.guid, p]));
  for (const p of novas) {
    if (
      p.item.colide ||
      p.item.id === undefined ||
      !guidIfc.safeParse(p.item.guid).success
    )
      throw Error(
        "Há peça sem geometria identificada ou com GUID ambíguo. Refine a seleção.",
      );
    const antiga = mapa.get(p.item.guid);
    if (antiga && antiga.item !== p.item)
      throw Error("Identidade IFC duplicada.");
    if (!antiga || p.pdf) mapa.set(p.item.guid, p);
  }
  if (mapa.size > 500) throw Error("Selecione até 500 peças por vez.");
  return [...mapa.values()];
}
export function recuperarSelecao(
  ancora: AncoraIfc,
  sha: string,
  itens: Elemento[],
) {
  if (ancora.sha !== sha)
    throw Error(
      "Para retomar a tarefa, abra " +
        ancora.modelo +
        " · " +
        ancora.sha.slice(0, 10),
    );
  const mapa = new Map(itens.map((i) => [i.guid, i]));
  const duplicados = new Set<string>();
  for (const item of itens)
    if (mapa.get(item.guid) !== item) duplicados.add(item.guid);
  return unirSelecao(
    [],
    ancora.pecas.map(({ guid, pdf }) => {
      const item = mapa.get(guid);
      if (!item || duplicados.has(guid))
        throw Error(
          "A tarefa contém uma peça ausente ou ambígua nesta revisão.",
        );
      return { item, pdf };
    }),
  );
}

export type Retomada = {
  campo?: {
    responsavel: boolean;
    exigeFoto: boolean;
    foto: boolean;
    concluida: boolean;
  };
  id: string;
  titulo: string;
  ancora: AncoraIfc;
};
export type EquipeIfc = { id: string; nome: string }[];
export type SelecaoPlanta = {
  selecionadas: Map<Elemento, OrigemPdf | undefined>;
  alternarPeca: (item: Elemento, pdf?: OrigemPdf) => void;
  verPeca?: Escolhida;
};
