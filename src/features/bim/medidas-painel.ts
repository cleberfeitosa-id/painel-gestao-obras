import type { Servico } from "./execucao";
import type { Campo, Elemento } from "./quantitativos";
import { medidasOrdenadas, aditiva, nomeMedida } from "./estatisticas-ifc";

export type OpcaoMedida = {
  id: Servico;
  titulo: string;
  unidade: string;
  origem: string;
  cobertura: number;
  somavel: boolean;
};
export function medidasPainel(
  itens: Elemento[],
  catalogo: ReadonlyMap<Servico, Campo>,
  atual: Servico,
  regra: boolean,
) {
  const disponiveis = medidasOrdenadas(itens, atual, catalogo);
  const medidas: OpcaoMedida[] = disponiveis.map(([id, d]) => ({
    id,
    titulo: nomeMedida(d.campo),
    unidade: d.campo.unidade ?? "",
    origem: d.campo.conjunto,
    cobertura: d.medidos,
    somavel: aditiva(d.campo),
  }));
  // A cobertura no recorte é mais útil que a ordem do cadastro do arquivo.
  medidas.sort(
    (a, b) =>
      Number(b.id === atual) - Number(a.id === atual) ||
      b.cobertura - a.cobertura ||
      Number(b.somavel) - Number(a.somavel),
  );
  if (!regra) return medidas;
  const base: OpcaoMedida[] = [
    {
      id: "elemento",
      titulo: "Contar peças",
      unidade: "UN",
      origem: "Uma unidade por peça",
      cobertura: itens.length,
      somavel: true,
    },
  ];
  const caixas = itens.filter((e) => e.caixas.length).length;
  const paredes = itens.filter((e) => e.faces && e.area !== undefined).length;
  if (caixas || atual === "caixa42")
    base.push({
      id: "caixa42",
      titulo: "Caixas 4×2",
      unidade: "UN",
      origem: "Itens associados",
      cobertura: caixas,
      somavel: true,
    });
  if (paredes || atual === "reboco")
    base.push({
      id: "reboco",
      titulo: "Reboco",
      unidade: "m²",
      origem: "Área × camadas de reboco",
      cobertura: paredes,
      somavel: true,
    });
  return [
    ...base,
    ...medidas.filter((m) => m.somavel),
    ...medidas.filter((m) => !m.somavel),
  ];
}
