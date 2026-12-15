import type { Ajuste } from "@/features/bim/compatibilizacao";

export type ReferenciaIfc = { x: number; y: number; z: number };

export function distanciaHorizontal(a: ReferenciaIfc, b: ReferenciaIfc) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// O primeiro par fixa a origem. O segundo define a direcao sem alterar a escala IFC.
export function calcularReferencias(
  pontos: ReferenciaIfc[],
  anterior: Ajuste,
  planta: boolean,
) {
  if (
    pontos.length !== 4 ||
    pontos.some((p) => ![p.x, p.y, p.z].every(Number.isFinite))
  )
    return null;
  const [a, b, c, d] = pontos;
  const base = distanciaHorizontal(a, b),
    movel = distanciaHorizontal(c, d);
  if (Math.min(base, movel) < 0.01) return null;
  const angulo =
    Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(d.y - c.y, d.x - c.x);
  const cos = Math.cos(angulo),
    sen = Math.sin(angulo);
  const ajuste = {
    x: a.x - (cos * c.x - sen * c.y),
    y: a.y - (sen * c.x + cos * c.y),
    z: planta ? anterior.z : a.z - c.z,
    giro: (Math.atan2(sen, cos) * 180) / Math.PI,
    corte: anterior.corte,
  };
  return {
    ajuste,
    erro: Math.hypot(base - movel, planta ? 0 : b.z - d.z - ajuste.z),
  };
}
