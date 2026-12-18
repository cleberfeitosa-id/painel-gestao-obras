"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { CONFIGURACAO_APLICACAO } from "@/lib/configuracao-aplicacao";

const Agentation =
  process.env.NODE_ENV === "development"
    ? dynamic(() => import("agentation").then((modulo) => modulo.Agentation), {
        ssr: false,
      })
    : null;

// showModal() impede cliques e foco fora do dialogo, inclusive na barra.
function observarModal(atualizar: () => void) {
  document.addEventListener("toggle", atualizar, true);
  document.addEventListener("close", atualizar, true);
  return () => {
    document.removeEventListener("toggle", atualizar, true);
    document.removeEventListener("close", atualizar, true);
  };
}

export function AnotacoesDev() {
  const rota = usePathname();
  const modal = useSyncExternalStore(
    observarModal,
    () => document.querySelector<HTMLDialogElement>("dialog:modal"),
    () => null,
  );

  if (!Agentation) return null;
  return (
    <Agentation
      key={rota}
      appName={CONFIGURACAO_APLICACAO.nomeAplicacao}
      className="nao-imprimir"
      portalContainer={modal}
    />
  );
}
