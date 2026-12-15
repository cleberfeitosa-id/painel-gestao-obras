"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Botao } from "@/components/ui";
import {
  decidirSolicitacao,
  reenviarAcesso,
} from "@/app/(protegido)/usuarios/acoes";

// Um clique antes da hidratacao nao chegaria ao servidor.
const observarHidratacao = () => () => {};

export function AcoesAcesso({
  id,
  tipo,
}: {
  id: string;
  tipo: "pedido" | "convite" | "senha";
}) {
  const pronto = useSyncExternalStore(
    observarHidratacao,
    () => true,
    () => false,
  );
  const [ocupado, iniciar] = useTransition();
  const [aviso, avisar] = useState("");

  function executar(acao: "aprovar" | "arquivar" | "reenviar") {
    avisar("");
    iniciar(async () => {
      try {
        const resultado =
          acao === "reenviar"
            ? await reenviarAcesso(id)
            : await decidirSolicitacao(id, acao);
        avisar(
          resultado.erro ??
            (acao === "arquivar"
              ? "Pedido arquivado."
              : "Link enviado por e-mail."),
        );
      } catch {
        avisar(
          "Falha de comunicação. Atualize a página antes de tentar novamente.",
        );
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {tipo === "pedido" ? (
        <>
          <Botao
            tamanho="sm"
            variante="contorno"
            disabled={!pronto || ocupado}
            onClick={() => executar("arquivar")}
          >
            Arquivar
          </Botao>
          <Botao
            tamanho="sm"
            disabled={!pronto || ocupado}
            onClick={() => executar("aprovar")}
          >
            Aprovar e convidar
          </Botao>
        </>
      ) : (
        <Botao
          tamanho="sm"
          variante="fantasma"
          disabled={!pronto}
          carregando={ocupado}
          onClick={() => executar("reenviar")}
        >
          {tipo === "convite" ? "Reenviar convite" : "Enviar link de senha"}
        </Botao>
      )}
      {aviso && (
        <p className="max-w-xs whitespace-normal text-sm" role="status">
          {aviso}
        </p>
      )}
    </div>
  );
}
