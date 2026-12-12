import type { PontoPdf } from "@/lib/supabase/database.types";

type Metros = { x: number; y: number; z: number };
type Controle = { pdf: PontoPdf; ifc: Metros };
type Linha = readonly [number, number, number, number];
export type Matriz = readonly [Linha, Linha, Linha, Linha];

// Linhas por ordem, vetor coluna. Plano PDF em z=0, eixo Y para cima.
// Z representa o deslocamento vertical em metros em relacao ao pavimento.
export function transformar(m: Matriz, p: Metros): Metros {
  const aplicar = ([a, b, c, d]: Linha) => a * p.x + b * p.y + c * p.z + d;
  const ponto = { x: aplicar(m[0]), y: aplicar(m[1]), z: aplicar(m[2]) };
  if (!Object.values(ponto).every(Number.isFinite))
    throw new Error("Ponto invalido");
  return ponto;
}

export function alinharDoisPontos(inicio: Controle, fim: Controle) {
  const { pdf: p, ifc: q } = inicio;
  const x = fim.pdf.x - p.x,
    y = fim.pdf.y - p.y;
  const u = fim.ifc.x - q.x,
    v = fim.ifc.y - q.y;
  if (
    ![x, y, u, v, q.z, fim.ifc.z].every(Number.isFinite) ||
    Math.abs(fim.ifc.z - q.z) > 1e-6 ||
    Math.hypot(x, y) < 1e-6 ||
    Math.hypot(u, v) < 1e-6
  )
    throw new Error("Controles invalidos ou em planos distintos");
  const base = x * x + y * y;
  const a = (u * x + v * y) / base,
    b = (v * x - u * y) / base;
  const fator = a * a + b * b;
  const tx = q.x - a * p.x + b * p.y,
    ty = q.y - b * p.x - a * p.y;
  const pdfParaIfc: Matriz = [
    [a, -b, 0, tx],
    [b, a, 0, ty],
    [0, 0, 1, q.z],
    [0, 0, 0, 1],
  ];
  const ifcParaPdf: Matriz = [
    [a / fator, b / fator, 0, -(a * tx + b * ty) / fator],
    [-b / fator, a / fator, 0, (b * tx - a * ty) / fator],
    [0, 0, 1, -q.z],
    [0, 0, 0, 1],
  ];
  if (![...pdfParaIfc, ...ifcParaPdf].flat().every(Number.isFinite))
    throw new Error("Escala fora do intervalo numerico");
  return {
    versao: 1,
    metodo: "two_point_similarity",
    qualidade: "unverified",
    pdfParaIfc,
    ifcParaPdf,
  } as const;
}
