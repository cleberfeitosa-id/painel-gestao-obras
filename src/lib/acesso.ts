import { z } from "zod";

export const EMAIL_MASTER = "cleber@feitosaengenharia.com";

export const esquemaSolicitacao = z.object({
  nome: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().max(254).email(),
  cargo: z.string().trim().max(100).optional(),
  telefone: z.string().trim().max(30).optional(),
});

export function sessaoDoFragmento(hash: string) {
  const dados = new URLSearchParams(hash.replace(/^#/, ""));
  const tipo = dados.get("type");
  const acesso = dados.get("access_token");
  const renovacao = dados.get("refresh_token");
  if (
    dados.has("error") ||
    !acesso ||
    !renovacao ||
    (tipo !== "invite" && tipo !== "recovery")
  )
    return null;
  return { tipo, acesso, renovacao };
}

export function limiteEnvioExpirado() {
  return new Date(Date.now() - 10 * 60_000).toISOString();
}
