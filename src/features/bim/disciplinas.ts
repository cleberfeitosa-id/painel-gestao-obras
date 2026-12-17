import type { Ajuste, ParIfc } from "@/features/bim/compatibilizacao";

export type DisciplinaIfc = {
  arquivo: File;
  hash: string;
  salvo: Ajuste | null;
};

export function agruparPorBase(pares: ParIfc[]) {
  const grupos = new Map<string, Set<string>>();
  for (const { base, movel } of pares) {
    if (base === movel) continue;
    const grupo = grupos.get(base) ?? new Set<string>();
    grupo.add(movel);
    grupos.set(base, grupo);
  }
  return Array.from(grupos, ([base, grupo]) => ({ base, moveis: [...grupo] }));
}

export function corDisciplina(indice: number) {
  const cores = [
    "#435f75",
    "#ff5800",
    "#008870",
    "#8648cb",
    "#1674da",
    "#cc2772",
    "#a66b00",
  ];
  return (
    cores[indice] ?? `hsl(${Math.round((indice * 137.508) % 360)}, 75%, 42%)`
  );
}

export function posicaoDisciplina(
  indice: number,
  ativa: number,
  ajustes: Ajuste[],
  visiveis: boolean[],
  pontos: number | null,
  previa?: Ajuste,
) {
  const marcando = pontos !== null && pontos < 4;
  const isolada = marcando ? (pontos < 2 ? 0 : ativa) : null;
  const visivel =
    isolada !== null
      ? indice === isolada
      : previa
        ? indice === 0 || indice === ativa
        : visiveis[indice];
  const ajuste =
    indice === 0 || marcando
      ? null
      : indice === ativa && previa
        ? previa
        : ajustes[indice];
  return { visivel, ajuste };
}
