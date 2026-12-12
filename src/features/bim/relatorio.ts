import { z } from "zod";

export const motivos = {
  SEM_NIVEIS: "Nenhum pavimento identificado. Confira a organização espacial.",
  SEM_CRS_PROJETADO:
    "CRS projetado ausente. Confira as coordenadas antes de combinar modelos.",
  SEM_GEOMETRIA: "Há representações sem geometria no visualizador.",
  GUID_INVALIDO: "Há elementos sem GUID ou com GUID repetido.",
  UNIDADE: "Unidade de comprimento não reconhecida.",
};
const contagem = z.number().int().nonnegative();
export const esquemaRelatorio = z.object({
  schema: z.string().max(32),
  metros: z.number().positive().nullable(),
  niveis: contagem,
  crs: z.boolean(),
  total: contagem,
  geometrias: contagem,
  semGeometria: contagem,
  avisos: z.array(z.enum(Object.keys(motivos) as (keyof typeof motivos)[])),
});
export type Relatorio = z.infer<typeof esquemaRelatorio>;

export function acessoRevisoes(
  obra: string,
  usuario: string,
  configuracao = process.env.BIM_REVISORES,
) {
  return !!configuracao
    ?.split(",")
    .some((par) => par.trim() === obra + "/" + usuario);
}

export const esquemaRevisao = z
  .object({
    id: z.string().uuid(),
    modelo_id: z.string().uuid(),
    obra_id: z.string().uuid(),
    nome_arquivo: z.string().regex(/\.ifc$/i),
    sequencia: contagem.positive(),
    status: z.enum(["ready", "ready_with_warnings"]),
    relatorio_validacao: esquemaRelatorio,
    tamanho_bytes: contagem.positive().max(128 * 1024 ** 2),
    checksum_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    storage_path: z.string(),
  })
  .refine(
    (r) =>
      r.storage_path ===
        r.obra_id + "/" + r.modelo_id + "/" + r.id + "/original.ifc" &&
      (r.status === "ready_with_warnings") ===
        r.relatorio_validacao.avisos.length > 0,
  );
export type RevisaoObra = Omit<z.infer<typeof esquemaRevisao>, "storage_path">;
