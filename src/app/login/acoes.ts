"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { destinoLogin } from "@/lib/destino-login";
import { urlPublicaApp } from "@/lib/url-app";

function traduzirErro(mensagem: string): string {
  if (mensagem.includes("Invalid login credentials"))
    return "E-mail ou senha incorretos.";
  if (mensagem.includes("User already registered"))
    return "Este e-mail ja esta cadastrado.";
  if (mensagem.includes("Email not confirmed"))
    return "Confirme seu e-mail antes de entrar.";
  if (mensagem.includes("Password should be at least"))
    return "A senha deve ter pelo menos 6 caracteres.";
  if (mensagem.includes("Unable to validate email address"))
    return "Endereco de e-mail invalido.";
  return "Ocorreu um erro. Tente novamente.";
}

export async function entrar(
  _estadoAnterior: { erro?: string },
  formData: FormData,
): Promise<{ erro?: string }> {
  const email = String(formData.get("email") ?? "").trim();
  const senha = String(formData.get("senha") ?? "");
  const redirecionar = destinoLogin(formData.get("redirecionar"));

  if (!email || !senha) {
    return { erro: "Preencha todos os campos obrigatorios." };
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: senha,
  });

  if (error) {
    return { erro: traduzirErro(error.message) };
  }

  revalidatePath("/", "layout");
  redirect(redirecionar);
}

export async function solicitarRecuperacao(
  _estadoAnterior: { erro?: string; sucesso?: boolean },
  formData: FormData,
): Promise<{ erro?: string; sucesso?: boolean }> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!email) return { erro: "Informe seu e-mail." };

  let url: string;
  try {
    url = await urlPublicaApp();
  } catch {
    return { erro: "URL publica da aplicacao nao configurada." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${url}/auth/confirmar`,
  });

  if (error) return { erro: traduzirErro(error.message) };

  return { sucesso: true };
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}
