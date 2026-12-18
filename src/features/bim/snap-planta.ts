import type { PontoPdf } from "@/lib/supabase/database.types";

// Coordenadas de viewport (escala 1), com Y para cima, como na compatibilizacao.
export function indiceVertices(vertices: PontoPdf[]) {
  const ordenados = [...vertices].sort((a, b) => a.x - b.x);
  return (alvo: PontoPdf, tolerancia: number) => {
    let a = 0,
      b = ordenados.length;
    while (a < b) {
      const m = (a + b) >>> 1;
      if (ordenados[m].x < alvo.x - tolerancia) a = m + 1;
      else b = m;
    }
    let melhor: PontoPdf | undefined,
      limite = tolerancia ** 2;
    for (
      let i = a;
      i < ordenados.length && ordenados[i].x <= alvo.x + tolerancia;
      i++
    ) {
      const p = ordenados[i],
        d = (p.x - alvo.x) ** 2 + (p.y - alvo.y) ** 2;
      if (d <= limite) {
        melhor = p;
        limite = d;
      }
    }
    return melhor;
  };
}
