import { rede } from "./rede-elemento";
import {
  previsto,
  somasDaSelecao,
  type Servico,
} from "@/features/bim/execucao";
import { grupoArmadura } from "@/features/bim/tipicas";
import type { Campo, Elemento } from "@/features/bim/quantitativos";

const nomes: Record<string, string> = {
  NetWeight: "Peso líquido",
  GrossWeight: "Peso bruto",
  NetVolume: "Volume líquido",
  GrossVolume: "Volume bruto",
  NetArea: "Área líquida",
  GrossArea: "Área bruta",
  NetSideArea: "Área lateral líquida",
  GrossSideArea: "Área lateral bruta",
  NetFootprintArea: "Área de projeção líquida",
  GrossFootprintArea: "Área de projeção bruta",
  Length: "Comprimento",
  Width: "Largura",
  Height: "Altura",
  Depth: "Profundidade",
  Thickness: "Espessura",
  Diameter: "Diâmetro",
  NominalDiameter: "Diâmetro nominal",
  Perimeter: "Perímetro",
};
export const nomeMedida = (campo: Campo) => nomes[campo.nome] ?? campo.nome;
const formato = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
export function medidaIfc(v: number, unidade?: string) {
  return `${v !== 0 && Math.abs(v) < 0.0001 ? v.toLocaleString("pt-BR", { maximumSignificantDigits: 3 }) : formato.format(v)} ${unidade ?? ""}`.trim();
}

// A soma de alturas ou bitolas nao representa, em geral, uma quantidade de servico.
export function aditiva(c: Campo) {
  return (
    c.unidade === "kg" ||
    c.unidade === "m³" ||
    c.unidade === "m²" ||
    c.unidade === "un." ||
    (c.unidade === "m" &&
      /^(length|comprimento|comprimento modelado|comprimento entre conectores|barlength|perimeter|perímetro)$/i.test(
        c.nome,
      ))
  );
}
function prioridade(c: Campo) {
  if (c.nome === "NetVolume" && c.unidade === "m³") return 0;
  if (c.unidade === "m³") return 1;
  if (c.unidade === "m²") return 2;
  if (c.unidade === "m") return 3;
  return 4;
}
export function medidasOrdenadas(
  itens: Elemento[],
  manter?: Servico,
  catalogo?: ReadonlyMap<Servico, Campo>,
) {
  const dados = somasDaSelecao(itens);
  // Uma selecao parcial pode nao conter a propriedade escolhida no filtro maior.
  const campo = manter && catalogo?.get(manter);
  if (itens.length && manter && campo && !dados.has(manter))
    dados.set(manter, { campo, medidos: 0, repetidos: 0, total: 0 });
  return [...dados].sort(
    ([, a], [, b]) =>
      Number(!a.medidos) - Number(!b.medidos) ||
      prioridade(a.campo) - prioridade(b.campo) ||
      b.medidos - a.medidos ||
      a.campo.nome.localeCompare(b.campo.nome, "pt-BR"),
  );
}
export type AgrupamentoIfc =
  | "tipo"
  | "bitola"
  | "dn"
  | "material"
  | "pavimento"
  | "classe";
function categorias(e: Elemento, grupo: AgrupamentoIfc) {
  switch (grupo) {
    case "dn": {
      return [rede(e).dn || "Outras peças"];
    }
    case "bitola":
      return [
        e.classe === "IfcReinforcingBar" ? grupoArmadura(e) : "Outras peças",
      ];
    case "material":
      return [...new Set(e.materiais.filter(Boolean))];
    case "tipo":
      return [e.tipo || e.classe];
    case "classe":
      return [e.classe];
    case "pavimento":
      return [e.nivel || e.local];
  }
}
export function itensDistribuicao(
  itens: Elemento[],
  grupo: AgrupamentoIfc,
  nome: string,
) {
  return itens.filter((e) => categoriasGrupo(e, grupo).includes(nome));
}
function categoriasGrupo(e: Elemento, grupo: AgrupamentoIfc) {
  const nomes = categorias(e, grupo);
  return nomes.length
    ? nomes.map((n) => n || "Não informado")
    : ["Não informado"];
}
export function distribuicaoIfc(
  itens: Elemento[],
  grupo: AgrupamentoIfc,
  medida?: Servico,
  isoladas?: ReadonlySet<Elemento>,
) {
  const grupos = new Map<
    string,
    { quantidade: number; soma: number; medidos: number; isoladas?: number }
  >();
  for (const e of itens) {
    // Um componente pode ter mais de um material. Seu volume nao pertence todo a cada camada.
    const valor =
      medida && grupo !== "material" ? previsto(e, medida) : undefined;
    for (const chave of categoriasGrupo(e, grupo)) {
      const linha = grupos.get(chave) ?? { quantidade: 0, soma: 0, medidos: 0 };
      linha.quantidade++;
      if (isoladas?.has(e)) linha.isoladas = (linha.isoladas ?? 0) + 1;
      if (valor !== undefined) {
        linha.soma += valor;
        linha.medidos++;
      }
      grupos.set(chave, linha);
    }
  }
  return [...grupos].sort(
    ([a, n], [b, m]) =>
      m.quantidade - n.quantidade || a.localeCompare(b, "pt-BR"),
  );
}
export function etiquetaPeca(e: Elemento, medida?: Servico) {
  const identificacao = String(
    e.campos.find(
      (c) => c.conjunto === "Identificação" && c.nome === "Etiqueta",
    )?.valor || e.nome,
  );
  const linhas = [`#${e.exp} · ${identificacao}`];
  const escolhida = medida
    ? somasDaSelecao([e]).get(medida)
    : medidasOrdenadas([e]).find(([, d]) => d.medidos)?.[1];
  if (escolhida?.medidos)
    linhas.push(
      `${nomeMedida(escolhida.campo)}: ${medidaIfc(escolhida.total, escolhida.campo.unidade)}`,
    );
  else if (medida)
    linhas.push(escolhida?.repetidos ? "Medida repetida" : "Medida ausente");
  if (e.tipo !== identificacao) linhas.push(e.tipo);
  const material = [...new Set(e.materiais)].join(" · ");
  if (material) linhas.push(material);
  else if (e.local) linhas.push(e.nivel ?? e.local);
  return linhas;
}
