"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Botao, Campo, LogoAplicacao } from "@/components/ui";
import { solicitarAcesso } from "./acoes";

export default function CadastroPage() {
  const [estado, enviar, ocupado] = useActionState(solicitarAcesso, {});
  return (
    <main className="flex min-h-screen items-center justify-center bg-fundo px-6 py-10">
      <div className="w-full max-w-md space-y-6">
        <LogoAplicacao variante="completa" className="mx-auto h-16 w-auto" />
        <div className="space-y-4 rounded-xl border border-borda bg-fundo-card p-6 shadow-sm">
          <h1 className="text-2xl font-bold text-superficie-900">
            {estado.sucesso ? "Solicitação recebida" : "Solicitar acesso"}
          </h1>
          {estado.sucesso ? (
            <p role="status">
              Se ainda não tiver uma conta, aguarde a análise da equipe. Após a
              aprovação, você receberá um e-mail para criar sua senha. Se já tem
              conta, use “Esqueci minha senha” no login.
            </p>
          ) : (
            <form action={enviar} className="space-y-4">
              <p className="text-sm text-superficie-600">
                Um administrador analisará seu pedido. Você criará a senha pelo
                link enviado após a aprovação.
              </p>
              <Campo
                rotulo="Nome completo"
                name="nome"
                autoComplete="name"
                minLength={2}
                maxLength={120}
                required
              />
              <Campo
                rotulo="E-mail"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
              />
              <Campo rotulo="Cargo (opcional)" name="cargo" maxLength={100} />
              <Campo
                rotulo="Telefone (opcional)"
                name="telefone"
                type="tel"
                autoComplete="tel"
                maxLength={30}
              />
              <input hidden name="site" autoComplete="off" tabIndex={-1} />
              {estado.erro && (
                <p role="alert" className="text-perigo">
                  {estado.erro}
                </p>
              )}
              <Botao type="submit" carregando={ocupado} className="w-full">
                Enviar solicitação
              </Botao>
            </form>
          )}
        </div>
        <Link
          href="/login"
          className="block text-center font-medium text-azul-600"
        >
          Voltar ao login
        </Link>
      </div>
    </main>
  );
}
