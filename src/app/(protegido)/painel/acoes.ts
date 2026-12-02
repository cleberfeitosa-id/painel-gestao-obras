"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const esquemaPlantasPainel = z.array(z.string().uuid()).max(500);

export async function salvarPlantasPainel(ids: unknown) {
  const resultado = esquemaPlantasPainel.safeParse(ids);
  if (!resultado.success) {
    return { erro: "A selecao de plantas e invalida." };
  }

  const idsUnicos = Array.from(new Set(resultado.data));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const { data: plantas, error: erroPlantas } = await supabase
    .from("plantas")
    .select("id, obras!inner(status)")
    .neq("obras.status", "concluida")
    .in("id", idsUnicos.length > 0 ? idsUnicos : ["00000000-0000-0000-0000-000000000000"]);

  if (erroPlantas) return { erro: "Nao foi possivel validar as plantas selecionadas." };
  if ((plantas ?? []).length !== idsUnicos.length) {
    return { erro: "Uma ou mais plantas nao estao disponiveis para o painel." };
  }

  const { error } = await supabase
    .from("preferencias_painel")
    .upsert({ usuario_id: user.id, plantas_ids: idsUnicos }, { onConflict: "usuario_id" });

  if (error) return { erro: "Nao foi possivel salvar as plantas do painel." };

  revalidatePath("/painel");
  return { sucesso: true };
}
