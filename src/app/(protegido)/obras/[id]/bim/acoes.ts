"use server";
import { z } from "zod";
import { consultarRevisoes } from "@/features/bim/repositorio-revisoes";
import { createAdminClient } from "@/lib/supabase/admin";
const esquemaAbertura = z.object({
  obra: z.string().uuid(),
  revisao: z.string().uuid(),
});
export async function abrirRevisao(obra: string, revisao: string) {
  if (!esquemaAbertura.safeParse({ obra, revisao }).success) return null;
  try {
    const r = (await consultarRevisoes(obra, revisao))?.[0];
    if (!r) return null;
    const { data, error } = await createAdminClient()
      .storage.from("bim-assets")
      .createSignedUrl(r.storage_path, 60);
    return error ? null : (data?.signedUrl ?? null);
  } catch {
    return null;
  }
}
