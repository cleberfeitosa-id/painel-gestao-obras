import { useState } from "react";
import { publicarVinculosIfc } from "@/app/(protegido)/obras/[id]/bim/orcamento/acoes";
import { useVinculosIfc } from "@/features/bim/usar-vinculos-ifc";
import type {
  FonteMemorial,
  CatalogoIfc,
  Parcela,
  Escolhas,
} from "@/features/bim/memorial-orcamento";
import type { Atribuir } from "@/features/bim/vincular-tarefa";

function edicao(
  p: Parcela,
  item?: string | null,
  tarefa?: string | null,
  ambiente?: string,
) {
  return {
    p,
    item,
    tarefa: item
      ? tarefa === undefined
        ? (p.vinculo?.tarefa_id ?? null)
        : tarefa
      : null,
    ambiente: ambiente || p.ambiente,
    sequencia: p.vinculo?.sequencia ?? 0,
  };
}
type Edicao = ReturnType<typeof edicao>;

export function usePublicacaoIfc(
  fonte: Omit<FonteMemorial, "recorte">,
  catalogo: CatalogoIfc,
  escolhas: Escolhas,
  gravar: (e: Escolhas) => void,
) {
  const filtros = {
    obra: fonte.obra.id,
    orcamento: catalogo.atual.id,
    versao: catalogo.atual.versao,
    sha: fonte.sha,
    servico: fonte.servico,
    usuario: catalogo.usuario,
  };
  const colaboracao = useVinculosIfc(filtros);
  const [gravando, aguardar] = useState(false);
  const [mensagem, informar] = useState("");
  const [desfazer, reverter] = useState<Edicao[]>();
  async function publicar(alteracoes: Edicao[], voltar = false) {
    if (!colaboracao.dados || gravando) return false;
    const pecas = alteracoes.map(({ p, ...mudanca }) => ({
      ...mudanca,
      elemento: { ...p.elemento, eixos: undefined },
    }));
    if (
      pecas.length > 1000 ||
      new Blob([JSON.stringify(pecas)]).size > 3000000
    ) {
      informar(
        "Lote grande. Filtre por ambiente ou selecione menos peças antes de compartilhar.",
      );
      return false;
    }
    aguardar(true);
    try {
      const resultado = await publicarVinculosIfc({
        ...filtros,
        modelo: fonte.modelo,
        revisao: catalogo.revisao,
        pecas,
      });
      if ("erro" in resultado) {
        informar(resultado.erro);
        return false;
      }
      const proxima = new Map(escolhas);
      for (const { p } of alteracoes) proxima.delete(p.elemento.guid);
      gravar(proxima);
      reverter(
        voltar
          ? undefined
          : alteracoes.map(({ p, sequencia }) => ({
              ...edicao(
                p,
                p.vinculo && p.vinculo.decisao !== "restaurar"
                  ? p.vinculo.item_id
                  : undefined,
              ),
              sequencia: sequencia + 1,
            })),
      );
      colaboracao.avisarOutrasAbas();
      await colaboracao.atualizar();
      informar(
        resultado.salvos === 1
          ? "1 peça compartilhada."
          : resultado.salvos + " peças compartilhadas.",
      );
      return true;
    } catch {
      informar(
        "Não foi possível confirmar a gravação. Atualize antes de repetir.",
      );
      return false;
    } finally {
      aguardar(false);
    }
  }
  const atribuir: Atribuir = (lista, tarefa, ambiente) =>
    publicar(lista.map((p) => edicao(p, p.linha!.id, tarefa, ambiente)));
  return {
    ...colaboracao,
    gravando,
    mensagem: gravando ? "Salvando na obra…" : mensagem,
    atribuir,
    desfazer: desfazer ? () => publicar(desfazer, true) : undefined,
    decidir: (lista: Parcela[], id: string | null | undefined) =>
      publicar(lista.map((p) => edicao(p, id))),
    compartilhar: (lista: Parcela[]) =>
      publicar(lista.map((p) => edicao(p, escolhas.get(p.elemento.guid)))),
  };
}
