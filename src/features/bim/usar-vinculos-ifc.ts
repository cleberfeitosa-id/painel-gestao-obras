"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { consultarVinculosIfc } from "@/app/(protegido)/obras/[id]/bim/orcamento/acoes";
import type { ColaboracaoIfc } from "@/features/bim/avanco-ifc";
import { canalAvanco, EVENTO_AVANCO } from "@/features/bim/avisar-avanco";

type Filtros = {
  obra: string;
  orcamento?: string;
  tarefa?: string;
  sha?: string;
  servico?: string;
  versao?: number;
  usuario?: string;
  somenteParcelas?: boolean;
};
export function useVinculosIfc({
  obra,
  orcamento,
  tarefa,
  sha,
  servico,
  versao,
  usuario,
  somenteParcelas,
}: Filtros) {
  const chave = JSON.stringify({
    obra,
    orcamento,
    tarefa,
    sha,
    servico,
    versao,
    usuario,
    somenteParcelas,
  });
  const [estado, definir] = useState<{
    chave: string;
    dados?: ColaboracaoIfc;
    erro?: string;
    local?: boolean;
  }>();
  const geracao = useRef(0);
  const emissor = useRef<BroadcastChannel | null>(null);
  const atualizar = useCallback(async () => {
    const n = ++geracao.current;
    try {
      const resposta = await consultarVinculosIfc({
        obra,
        orcamento,
        tarefa,
        sha,
        servico,
        versao,
        somenteParcelas,
      });
      if (n !== geracao.current) return;
      if ("erro" in resposta)
        definir({ chave, erro: resposta.erro, local: resposta.local });
      else if (usuario && resposta.usuario !== usuario)
        definir({ chave, erro: "Sessão alterada. Reabra a obra." });
      else definir({ chave, dados: resposta });
    } catch {
      if (n === geracao.current)
        definir({
          chave,
          erro: "Falha ao consultar vínculos. Atualize para tentar novamente.",
        });
    }
  }, [
    chave,
    obra,
    orcamento,
    tarefa,
    sha,
    servico,
    versao,
    usuario,
    somenteParcelas,
  ]);
  useEffect(() => {
    const invalidar = () => {
      geracao.current++;
    };
    const canal = canalAvanco();
    emissor.current = canal;
    let agendada: number | undefined;
    const ler = () => {
      if (document.hidden) return;
      window.clearTimeout(agendada);
      agendada = window.setTimeout(atualizar, 80);
    };
    if (canal) canal.onmessage = ler;
    ler();
    const timer = window.setInterval(ler, 20000);
    window.addEventListener("focus", ler);
    window.addEventListener(EVENTO_AVANCO, ler);
    document.addEventListener("visibilitychange", ler);
    return () => {
      invalidar();
      canal?.close();
      emissor.current = null;
      window.clearTimeout(agendada);
      window.clearInterval(timer);
      window.removeEventListener("focus", ler);
      window.removeEventListener(EVENTO_AVANCO, ler);
      document.removeEventListener("visibilitychange", ler);
    };
  }, [atualizar]);
  return {
    atualizar,
    avisarOutrasAbas: () => emissor.current?.postMessage(null),
    local: estado?.chave === chave && estado.local,
    dados: estado?.chave === chave ? estado.dados : undefined,
    erro: estado?.chave === chave ? estado.erro : undefined,
  };
}
