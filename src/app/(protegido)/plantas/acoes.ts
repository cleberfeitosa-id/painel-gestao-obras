"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const esquemaPastas = z.object({
  plantaId: z.string().uuid(),
  disciplina: z.string().trim().max(100).optional().or(z.literal("")),
  subdisciplina: z.string().trim().max(100).optional().or(z.literal("")),
});

export async function atualizarPastasPlanta(dados: unknown): Promise<{ sucesso?: true; erro?: string }> {
  const resultado = esquemaPastas.safeParse(dados);
  if (!resultado.success) return { erro: "Informe nomes de pasta válidos (até 100 caracteres)." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessão expirada. Entre novamente." };

  const { data: perfil } = await supabase.from("perfis").select("papel,ativo").eq("id", user.id).single();
  if (!perfil?.ativo || (perfil.papel !== "admin" && perfil.papel !== "gestor")) {
    return { erro: "Você não tem permissão para organizar plantas." };
  }

  const { data: planta, error: erroPlanta } = await supabase
    .from("plantas")
    .update({
      disciplina: resultado.data.disciplina?.trim() || null,
      subdisciplina: resultado.data.subdisciplina?.trim() || null,
    })
    .eq("id", resultado.data.plantaId)
    .select("obra_id")
    .single();

  if (erroPlanta || !planta) return { erro: "Não foi possível salvar a organização da planta." };
  revalidatePath("/plantas");
  revalidatePath("/painel");
  revalidatePath("/levantamento");
  revalidatePath(`/obras/${planta.obra_id}`);
  revalidatePath(`/obras/${planta.obra_id}/plantas/${resultado.data.plantaId}`);
  return { sucesso: true };
}
