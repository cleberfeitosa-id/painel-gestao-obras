import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const TIPOS_TOKEN = new Set<EmailOtpType>([
  "signup",
  "invite",
  "recovery",
  "magiclink",
]);

function tipoTokenValido(valor: string): valor is EmailOtpType {
  return TIPOS_TOKEN.has(valor as EmailOtpType);
}

export async function POST(request: NextRequest) {
  const origem = request.headers.get("origin");
  if (!origem || new URL(request.url).origin !== origem) {
    return new NextResponse(null, { status: 403 });
  }
  const dados = await request.formData();
  const tokenHash = String(dados.get("token_hash") ?? "");
  const tipo = String(dados.get("type") ?? "");
  const code = String(dados.get("code") ?? "");

  const acesso = String(dados.get("access_token") ?? "");
  const renovacao = String(dados.get("refresh_token") ?? "");
  const senha = tipo === "invite" || tipo === "recovery";
  if (
    [tokenHash, code, acesso || renovacao].filter(Boolean).length !== 1 ||
    ((acesso || renovacao) && (!senha || !acesso || !renovacao))
  ) {
    return redirecionar(request, "/auth/confirmar");
  }

  const destino = senha || (code && !tipo) ? "/definir-senha" : "/painel";
  const resposta = redirecionar(request, destino);
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            resposta.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  if (acesso) {
    const { error } = await supabase.auth.setSession({
      access_token: acesso,
      refresh_token: renovacao,
    });
    return error ? redirecionar(request, "/auth/confirmar") : resposta;
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return redirecionar(request, "/auth/confirmar");
    return resposta;
  }

  if (!tipoTokenValido(tipo)) {
    return redirecionar(request, "/auth/confirmar");
  }

  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: tipo,
  });
  if (error) return redirecionar(request, "/auth/confirmar");

  return resposta;
}

function redirecionar(request: NextRequest, caminho: string) {
  const resposta = NextResponse.redirect(new URL(caminho, request.url), 303);
  resposta.headers.set("Cache-Control", "private, no-store");
  return resposta;
}
