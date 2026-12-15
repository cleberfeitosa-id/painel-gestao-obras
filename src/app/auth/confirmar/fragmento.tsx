"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Botao } from "@/components/ui";
import { sessaoDoFragmento } from "@/lib/acesso";

function observar(atualizar: () => void) {
  window.addEventListener("hashchange", atualizar);
  return () => window.removeEventListener("hashchange", atualizar);
}

export function Fragmento() {
  const hash = useSyncExternalStore(
    observar,
    () => window.location.hash,
    () => null,
  );
  if (hash === null) return <p>Verificando link…</p>;
  const sessao = sessaoDoFragmento(hash);
  if (!sessao) {
    return (
      <>
        <h1 className="text-2xl font-bold">Link inválido ou expirado</h1>
        <p className="my-4 text-sm text-superficie-600">
          Peça ao administrador para reenviar o convite. Se já confirmou o
          e-mail, use “Esqueci minha senha” na tela de login.
        </p>
        <Link className="font-medium text-azul-600" href="/login">
          Voltar ao login
        </Link>
      </>
    );
  }

  return (
    <form
      action="/auth/confirmar/validar"
      method="post"
      onSubmit={() =>
        window.history.replaceState(null, "", window.location.pathname)
      }
    >
      <h1 className="text-2xl font-bold">Definir senha</h1>
      <p className="my-4 text-sm text-superficie-600">
        Continue para validar o link recebido por e-mail e criar sua senha.
      </p>
      <input type="hidden" name="type" value={sessao.tipo} />
      <input type="hidden" name="access_token" value={sessao.acesso} />
      <input type="hidden" name="refresh_token" value={sessao.renovacao} />
      <Botao type="submit" tamanho="lg" className="w-full">
        Continuar
      </Botao>
    </form>
  );
}
