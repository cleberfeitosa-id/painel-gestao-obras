import type { Elemento } from "@/features/bim/quantitativos";
import type { RaycastResult } from "@thatopen/fragments";
import { Vector3, type Camera, type Vector2, type Plane } from "three";

export const nivelDe = (e: Elemento) =>
  e.nivel || (e.cota !== undefined ? e.local : "");
export const orientacoes = {
  Superior: [0, 1, 0.00001],
  Inferior: [0, -1, 0.00001],
  Frontal: [0, 0, 1],
  Posterior: [0, 0, -1],
  Esquerda: [-1, 0, 0],
  Direita: [1, 0, 0],
  Isométrica: [1, 1, 1],
} as const;
export type Orientacao = keyof typeof orientacoes;
export type RecorteCena = {
  ocultos: ReadonlySet<number>;
  isolados?: ReadonlySet<number>;
  origem?: string;
  nivel?: string;
  simbolos?: ReadonlySet<number>;
};
// A origem, o pavimento e os simbolos sao filtros independentes do destaque.
export function foraDaVista(
  geometria: ReadonlySet<number>,
  porId: ReadonlyMap<number, Elemento>,
  r: RecorteCena,
) {
  const fora = new Set(r.ocultos);
  if (!r.origem && !r.nivel && !r.simbolos && !r.isolados) return fora;
  for (const id of geometria) {
    const item = porId.get(id);
    if (
      (r.isolados && !r.isolados.has(id)) ||
      (r.simbolos && !r.simbolos.has(id)) ||
      (r.origem && item?.origem !== r.origem) ||
      (r.nivel && (!item || nivelDe(item) !== r.nivel))
    )
      fora.add(id);
  }
  return fora;
}
// Trocar o grupo nao acumula isolamentos nem restaura pecas ocultas manualmente.
export function idsParaIsolar(
  itens: Elemento[],
  geometria: ReadonlySet<number>,
  porId: ReadonlyMap<number, Elemento>,
  recorte: RecorteCena,
) {
  const ids = new Set(
    itens.flatMap((e) =>
      e.id !== undefined && geometria.has(e.id) ? [e.id] : [],
    ),
  );
  const fora = foraDaVista(ids, porId, { ...recorte, isolados: undefined });
  for (const id of fora) ids.delete(id);
  return ids;
}
export function primeiroVisivel(
  hits: RaycastResult[] | null,
  fora: ReadonlySet<number>,
  planos: Plane[],
  lote?: ReadonlySet<number>,
) {
  let alvo: RaycastResult | undefined;
  for (const h of hits ?? []) {
    if (
      fora.has(h.localId) ||
      (lote && !lote.has(h.localId)) ||
      planos.some((p) => p.distanceToPoint(h.point) < 0)
    )
      continue;
    if (!alvo || h.distance < alvo.distance) alvo = h;
  }
  return alvo;
}
// A tolerancia e em px CSS, independente de DPR, zoom ou unidade do modelo.
export function encaixeVisivel(
  hits: RaycastResult[] | null,
  fora: ReadonlySet<number>,
  planos: Plane[],
  camera: Camera,
  mouse: Vector2,
  tela: Pick<DOMRect, "left" | "width" | "top" | "height">,
  raio = 10,
) {
  let melhor:
    | { hit: RaycastResult; px: number; x: number; y: number }
    | undefined;
  const p = new Vector3();
  for (const h of hits ?? []) {
    if (
      fora.has(h.localId) ||
      planos.some((c) => c.distanceToPoint(h.point) < 0)
    )
      continue;
    p.copy(h.point).project(camera);
    if (p.z < -1 || p.z > 1) continue;
    const x = ((1 + p.x) * tela.width) / 2,
      y = ((1 - p.y) * tela.height) / 2;
    const px = Math.hypot(mouse.x - tela.left - x, mouse.y - tela.top - y);
    if (!(px <= raio)) continue;
    // Fragments ordena POINT, LINE, FACE. Preferir o canto a uma aresta adjacente.
    if (
      !melhor ||
      h.snappingClass < melhor.hit.snappingClass ||
      (h.snappingClass === melhor.hit.snappingClass &&
        (px < melhor.px ||
          (px === melhor.px && h.distance < melhor.hit.distance)))
    )
      melhor = { hit: h, px, x, y };
  }
  return melhor;
}
