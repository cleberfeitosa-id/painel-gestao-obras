import { rede } from "./rede-elemento";
import { tubo } from "@/features/bim/tubos-dn";
import { previsto, type Servico } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";
import type { Escolhida } from "@/features/bim/selecao-integrada";

export type EscopoPecas = "selecao" | "filtro" | "modelo";
export const nomesEscopo = {
  selecao: "Seleção",
  filtro: "Filtro",
  modelo: "Modelo",
};
export function resolverPecas(
  escopo: EscopoPecas,
  selecao: Escolhida[],
  filtro: Elemento[],
  modelo: Elemento[],
) {
  // Nunca substituir uma lista vazia pelo modelo inteiro.
  if (escopo === "selecao") return selecao.map((p) => p.item);
  return escopo === "filtro" ? filtro : modelo;
}
export function origemPecas(itens: Elemento[], grupo: Escolhida[]) {
  const referencias = new Map(grupo.map((p) => [p.item, p.pdf]));
  let simbolos = 0,
    projecoes = 0;
  for (const e of itens) {
    const pdf = referencias.get(e);
    if (pdf?.origem === "simbolo") simbolos++;
    if (pdf?.origem === "projecao") projecoes++;
  }
  return { simbolos, projecoes, demais: itens.length - simbolos - projecoes };
}
export function csvPecas(
  itens: Elemento[],
  servico: Servico,
  regra: string,
  sha: string,
) {
  const texto = (v: string) =>
    '"' + (/^\s*[=+@-]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
  return (
    "\uFEFFRevisão;GlobalId;Elemento;Pavimento;DN de referência;Fonte do DN;Tipo;Material;Sistema;Bitola comercial;Conferência;Regra;Quantidade\r\n" +
    itens
      .map((e) => {
        const q = previsto(e, servico);
        const t = tubo(e),
          r = rede(e);
        return (
          [
            sha,
            e.guid,
            e.nome,
            e.nivel || e.local,
            r.dns.length ? r.dn.slice(3) : "",
            r.fonte,
            e.tipo ?? "",
            r.material,
            r.sistema,
            r.comercial,
            t?.revisar ?? r.aviso,
            regra,
          ]
            .map(texto)
            .join(";") +
          ";" +
          (q == null ? "" : String(q).replace(".", ","))
        );
      })
      .join("\r\n")
  );
}
