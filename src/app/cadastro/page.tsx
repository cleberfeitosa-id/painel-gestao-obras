"use client";

import Link from "next/link";
import { ArrowRight, MailPlus } from "lucide-react";
import { Botao, LogoAplicacao } from "@/components/ui";

export default function CadastroPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-fundo px-6 py-10">
      <div className="w-full max-w-md text-center">
        <div className="mb-8 flex justify-center">
          <LogoAplicacao variante="completa" className="h-16 w-auto" />
        </div>
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-info-fundo text-info">
          <MailPlus className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-superficie-900">
          Cadastro por convite
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-superficie-600">
          Para manter o acesso seguro, novas contas são criadas por convite. Fale
          com o administrador da sua equipe para receber um link de acesso.
        </p>
        <Link href="/login" className="mt-8 inline-flex w-full justify-center">
          <Botao tamanho="lg" className="w-full">
            Voltar para o login
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Botao>
        </Link>
      </div>
    </div>
  );
}
