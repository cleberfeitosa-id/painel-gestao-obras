import { useEffect, useState } from "react";
import { consultarOrcamentoIfc } from "@/app/(protegido)/obras/[id]/bim/orcamento/acoes";
import type { CatalogoIfc } from "@/features/bim/memorial-orcamento";

// Uma troca de obra, sessao ou orcamento invalida inclusive a resposta em voo.
export function useCatalogoIfc(obra: string, sessao: string, id?: string) {
  const [consulta, atualizar] = useState(0);
  const chave = JSON.stringify([obra, sessao, id, consulta]);
  const [estado, receber] = useState<{
    chave: string;
    dados: CatalogoIfc | { erro: string };
  }>();
  useEffect(() => {
    let ativo = true;
    consultarOrcamentoIfc(obra, id)
      .then((r) => {
        if (!ativo) return;
        const dados =
          "erro" in r ||
          (r.usuario + ":" + obra === sessao && (!id || id === r.atual.id))
            ? r
            : { erro: "Sessão alterada. Reabra a obra." };
        receber({ chave, dados });
      })
      .catch(() => {
        if (ativo)
          receber({
            chave,
            dados: { erro: "Falha na comunicação. Tente novamente." },
          });
      });
    return () => {
      ativo = false;
    };
  }, [obra, id, sessao, chave]);
  return {
    dados: estado?.chave === chave ? estado.dados : undefined,
    recarregar: () => atualizar((n) => n + 1),
  };
}
