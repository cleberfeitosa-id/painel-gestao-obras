import { aditiva } from "@/features/bim/estatisticas-ifc";
import { chaveCampo, type Servico } from "@/features/bim/execucao";
import { unidadeOrcamento as un } from "@/features/bim/correspondencia-orcamento";
import type { Elemento } from "@/features/bim/quantitativos";
import type { indiceMemorial } from "@/features/bim/evidencias-memorial";

// Indice independente da terminologia do orcamento: nenhuma distribuicao por rateio.
export function inventarioMemorial(indice: ReturnType<typeof indiceMemorial>) {
  type Grupo = {
    fonte: string;
    local: string;
    regra: Servico;
    unidade: string;
    pecas: Elemento[];
    total: number;
  };
  const grupos = new Map<string, Grupo>();
  for (const e of indice.porGuid.values()) {
    if (!e) continue;
    const local = [e.origem, e.local, e.ambiente, e.classe, e.tipo]
      .filter(Boolean)
      .join(" · ");
    function juntar(
      peca: Elemento,
      regra: Servico,
      fonte: string,
      unidade: string,
      valor: number,
    ) {
      const id = JSON.stringify([local, regra]);
      const grupo = grupos.get(id) ?? {
        local,
        regra,
        fonte,
        unidade,
        pecas: [],
        total: 0,
      };
      grupo.pecas.push(peca);
      grupo.total += valor;
      grupos.set(id, grupo);
    }
    juntar(e, "elemento", "Contagem", "UN", 1);
    const usados = new Map<Servico, number>();
    for (const campo of e.campos) {
      const k = chaveCampo(campo);
      if (k) usados.set(k, (usados.get(k) ?? 0) + 1);
    }
    for (const c of e.campos) {
      const regra = chaveCampo(c);
      if (
        !regra ||
        usados.get(regra) !== 1 ||
        typeof c.valor !== "number" ||
        c.valor < 0
      )
        continue;
      if (
        !aditiva(c) &&
        !(c.unidade === "m" && /itens_associados/i.test(c.conjunto))
      )
        continue;
      juntar(e, regra, c.conjunto + " · " + c.nome, un(c.unidade), c.valor);
    }
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, total: Number(g.total.toFixed(8)) }))
    .sort(
      (a, b) =>
        b.pecas.length - a.pecas.length ||
        a.local.localeCompare(b.local, "pt-BR", { numeric: true }),
    );
}
