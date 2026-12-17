"use server";

import { revalidatePath } from "next/cache";
import {
  limiteEnvioExpirado,
  EMAIL_MASTER,
  esquemaSolicitacao,
} from "@/lib/acesso";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { urlPublicaApp } from "@/lib/url-app";
import type { PapelUsuario } from "@/lib/supabase/database.types";

const esquemaPapel = z.enum(["admin", "gestor", "colaborador"]);

const esquemaConvite = esquemaSolicitacao.extend({ papel: esquemaPapel });

type ResultadoUsuario = { erro?: string };

// Revalida no servidor que o chamador e admin antes de qualquer mutacao.
async function verificarAdmin(): Promise<{ erro: string } | { id: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const { data: perfil } = await supabase
    .from("perfis")
    .select("papel, ativo")
    .eq("id", user.id)
    .single();

  if (!perfil?.ativo || perfil.papel !== "admin") {
    return { erro: "Acesso restrito. Somente administradores." };
  }

  return { id: user.id };
}

export async function atualizarPapel(
  userId: string,
  papel: PapelUsuario,
): Promise<ResultadoUsuario> {
  const autor = await verificarAdmin();
  if ("erro" in autor) return autor;

  const resultado = esquemaPapel.safeParse(papel);
  if (!resultado.success) {
    return { erro: "Papel invalido." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("perfis")
    .update({ papel: resultado.data })
    .eq("id", userId)
    .not("email", "ilike", EMAIL_MASTER)
    .select("id")
    .single();

  if (error) {
    return { erro: "Nao foi possivel atualizar o papel. Tente novamente." };
  }

  revalidatePath("/usuarios");
  return {};
}

export async function convidarUsuario(
  dados: unknown,
): Promise<ResultadoUsuario> {
  const autor = await verificarAdmin();
  if ("erro" in autor) return autor;

  const resultado = esquemaConvite.safeParse(dados);
  if (!resultado.success) {
    return { erro: resultado.error.issues[0]?.message ?? "Dados invalidos." };
  }

  return enviarConvite(resultado.data, autor.id);
}

async function enviarConvite(
  { nome, email, papel, telefone, cargo }: z.infer<typeof esquemaConvite>,
  autor: string,
): Promise<ResultadoUsuario> {
  if (email === EMAIL_MASTER) return { erro: "Conta master protegida." };
  const admin = createAdminClient();

  const existente = await admin
    .from("perfis")
    .select("id")
    .eq("email", email)
    .limit(1);
  if (existente.error) return { erro: "Falha ao consultar usuários." };
  if (existente.data.length)
    return {
      erro: "Usuário já cadastrado. Use o reenvio na lista de usuários.",
    };

  let urlConvite: string;
  try {
    urlConvite = await urlPublicaApp();
  } catch {
    return {
      erro: "URL publica da aplicacao nao configurada (NEXT_PUBLIC_APP_URL).",
    };
  }

  const { data: convidado, error } = await admin.auth.admin.inviteUserByEmail(
    email,
    {
      data: {
        nome,
        cargo: cargo || undefined,
        telefone: telefone || undefined,
      },
      redirectTo: `${urlConvite}/auth/confirmar`,
    },
  );

  if (error) {
    if (
      error.message.includes("already been registered") ||
      error.message.includes("already registered")
    ) {
      return { erro: "Este e-mail ja esta cadastrado." };
    }
    return { erro: "Nao foi possivel enviar o convite. Tente novamente." };
  }

  if (!convidado.user) {
    return { erro: "Nao foi possivel enviar o convite. Tente novamente." };
  }

  // O trigger handle_new_user ja criou a linha em perfis; registramos quem convidou.
  const { error: erroConvidante } = await admin
    .from("perfis")
    .update({ convidado_por: autor, papel })
    .eq("id", convidado.user.id)
    .is("convidado_por", null)
    .select("id")
    .single();

  revalidatePath("/usuarios");
  if (erroConvidante) {
    return {
      erro: "Convite enviado. Confira o papel na lista de usuários antes de continuar.",
    };
  }

  return {};
}

export async function alternarAtivo(
  userId: string,
  ativo: boolean,
): Promise<ResultadoUsuario> {
  const autor = await verificarAdmin();
  if ("erro" in autor) return autor;

  const supabase = await createClient();
  const { error } = await supabase
    .from("perfis")
    .update({ ativo })
    .eq("id", userId)
    .not("email", "ilike", EMAIL_MASTER)
    .select("id")
    .single();

  if (error) {
    return { erro: "Nao foi possivel alterar o status. Tente novamente." };
  }

  revalidatePath("/usuarios");
  return {};
}

export async function reenviarAcesso(id: string): Promise<ResultadoUsuario> {
  const autor = await verificarAdmin();
  if ("erro" in autor) return autor;
  if (!z.uuid().safeParse(id).success) return { erro: "Usuário inválido." };

  const admin = createAdminClient();
  const { data: perfil } = await admin
    .from("perfis")
    .select("email")
    .eq("id", id)
    .eq("ativo", true)
    .single();
  if (!perfil || perfil.email.toLowerCase() === EMAIL_MASTER) {
    return { erro: "Reenvio indisponível para esta conta." };
  }

  const {
    data: { user },
  } = await admin.auth.admin.getUserById(id);
  if (!user?.email || user.email.toLowerCase() !== perfil.email.toLowerCase()) {
    return { erro: "Confira o e-mail da conta antes de reenviar." };
  }
  const falha = {
    erro: "Não foi possível reenviar. Aguarde alguns minutos e tente novamente.",
  };
  try {
    const redirectTo = (await urlPublicaApp()) + "/auth/confirmar";
    // Recuperacao sem PKCE do administrador: o destinatario usa outro navegador.
    const { error } = user.email_confirmed_at
      ? await admin.auth.resetPasswordForEmail(user.email, { redirectTo })
      : await admin.auth.admin.inviteUserByEmail(user.email, { redirectTo });
    return error ? falha : {};
  } catch {
    return falha;
  }
}

export async function decidirSolicitacao(
  id: string,
  decisao: "aprovar" | "arquivar",
): Promise<ResultadoUsuario> {
  const autor = await verificarAdmin();
  if ("erro" in autor) return autor;
  if (
    !z.uuid().safeParse(id).success ||
    !["aprovar", "arquivar"].includes(decisao)
  ) {
    return { erro: "Solicitação inválida." };
  }

  const admin = createAdminClient();
  const agora = new Date().toISOString();
  const limite = limiteEnvioExpirado();
  const aprovar = decisao === "aprovar";
  // Apenas um administrador assume o envio. Permite retomar apos timeout.
  const { data: pedido, error } = await admin
    .from("solicitacoes_acesso")
    .update({
      estado: aprovar ? "enviando" : "arquivada",
      decidido_por: autor.id,
      atualizado_em: agora,
    })
    .eq("id", id)
    .or(`estado.eq.pendente,and(estado.eq.enviando,atualizado_em.lt.${limite})`)
    .select("nome, email, telefone, cargo")
    .maybeSingle();
  revalidatePath("/usuarios");
  if (error || !pedido)
    return { erro: "Pedido indisponível ou já em análise. Atualize a página." };
  if (!aprovar) return {};

  let resultado: ResultadoUsuario;
  try {
    resultado = await enviarConvite(
      {
        ...pedido,
        cargo: pedido.cargo ?? undefined,
        telefone: pedido.telefone ?? undefined,
        papel: "colaborador",
      },
      autor.id,
    );
  } catch {
    resultado = {
      erro: "Falha no envio. Confira a lista de usuários antes de tentar de novo.",
    };
  }

  const final = await admin
    .from("solicitacoes_acesso")
    .update({
      estado: resultado.erro ? "pendente" : "aprovada",
      decidido_por: resultado.erro ? null : autor.id,
      atualizado_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("estado", "enviando")
    .eq("atualizado_em", agora)
    .select("id")
    .single();
  if (final.error)
    return {
      erro: "Não foi possível atualizar o pedido. Confira a lista de usuários.",
    };
  return resultado;
}

const esquemaExclusao = z.object({
  id: z.uuid(),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
});

export async function excluirUsuarioDefinitivo(
  dados: unknown,
): Promise<ResultadoUsuario> {
  const autor = await verificarAdmin();
  if ("erro" in autor) return autor;
  const validado = esquemaExclusao.safeParse(dados);
  if (!validado.success) return { erro: "Confira o e-mail de confirmação." };
  const { id, email } = validado.data;
  if (id === autor.id || email === EMAIL_MASTER)
    return { erro: "Esta conta é protegida." };

  const admin = createAdminClient();
  const { data: alvo, error } = await admin
    .from("perfis")
    .select("email,ativo")
    .eq("id", id)
    .maybeSingle();
  if (error || !alvo || alvo.email.toLowerCase() !== email)
    return { erro: "Confira a conta selecionada e o e-mail." };
  if (alvo.ativo)
    return { erro: "Desative a conta antes da exclusão definitiva." };
  const { data: identidade, error: erroAuth } =
    await admin.auth.admin.getUserById(id);
  if (erroAuth || identidade.user?.email?.toLowerCase() !== email)
    return {
      erro: "Não foi possível confirmar a identidade. Atualize a lista.",
    };
  const { data: historico, error: falha } = await admin.rpc(
    "perfil_possui_historico",
    { p_perfil: id },
  );
  if (falha || historico == null)
    return {
      erro: "Não foi possível verificar os vínculos. A conta foi mantida.",
    };
  if (historico)
    return {
      erro: "Esta conta possui registros ou arquivos vinculados. Mantenha-a inativa para preservar o histórico.",
    };

  const { error: erroExclusao } = await admin.auth.admin.deleteUser(id, false);
  if (erroExclusao)
    return {
      erro: "A exclusão não foi confirmada. Atualize a lista e confira os vínculos da conta.",
    };
  revalidatePath("/usuarios");
  return {};
}
