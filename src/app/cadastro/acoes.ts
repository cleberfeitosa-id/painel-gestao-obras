"use server";

import { esquemaSolicitacao } from "@/lib/acesso";
import { createAdminClient } from "@/lib/supabase/admin";

export async function solicitarAcesso(
  _anterior: { erro?: string; sucesso?: boolean },
  form: FormData,
): Promise<{ erro?: string; sucesso?: boolean }> {
  const dados = esquemaSolicitacao.safeParse(Object.fromEntries(form));
  if (!dados.success)
    return { erro: "Confira o nome, o e-mail e os demais campos." };
  if (form.get("site")) return { sucesso: true };

  const falha = {
    erro: "Não foi possível enviar a solicitação. Tente novamente mais tarde.",
  };
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("perfis")
      .select("id")
      .eq("email", dados.data.email)
      .limit(1);
    if (error) return falha;
    if (data.length) return { sucesso: true };
    const { error: erro } = await admin
      .from("solicitacoes_acesso")
      .insert(dados.data);
    if (erro && erro.code !== "23505") return falha;
    return { sucesso: true };
  } catch {
    return falha;
  }
}
