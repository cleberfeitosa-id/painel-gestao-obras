import type { Elemento } from "@/features/bim/quantitativos";

export const redes = {
  AF: { nome: "Água fria", cor: "#1473ce" },
  AQ: { nome: "Água quente", cor: "#dc3927" },
  ESG: { nome: "Esgoto", cor: "#914b24" },
  PLUV: { nome: "Pluvial", cor: "#008870" },
};
export type Rede = keyof typeof redes;

// Convencao de nomenclatura, nao classificacao contratual nem RGB do Revit.
export function gruposPorRede(
  elementos: Iterable<Pick<Elemento, "classe" | "tipo" | "nome" | "id">>,
) {
  const lotes = new Map<Rede, number[]>();
  for (const e of elementos) {
    if (e.id === undefined || !/^IfcPipe(?:Fitting|Segment)$/i.test(e.classe))
      continue;
    const padrao = /^(?:Pipe Types:)?(?:AN_)?(AF|AQ|ESG|PLUV)_/i;
    const rede = (padrao.exec(e.tipo) ??
      padrao.exec(e.nome))?.[1].toUpperCase() as Rede | undefined;
    if (!rede) continue;
    if (!lotes.has(rede)) lotes.set(rede, []);
    lotes.get(rede)!.push(e.id);
  }
  return lotes;
}

// Preservar qualquer variedade de acabamento, inclusive cinza e transparencia.
export function semEstilo(
  materiais: ReadonlyMap<
    number,
    { r: number; g: number; b: number; a: number }
  >,
) {
  if (materiais.size !== 1) return false;
  const m = materiais.values().next().value;
  return m?.r === 255 && m.g === 255 && m.b === 255 && m.a === 255;
}
