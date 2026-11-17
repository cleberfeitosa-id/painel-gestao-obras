export function calcularMatrizTransformacao(
  baseP1: { x: number; y: number },
  baseP2: { x: number; y: number },
  targetP1: { x: number; y: number },
  targetP2: { x: number; y: number }
) {
  const bx = baseP2.x - baseP1.x;
  const by = baseP2.y - baseP1.y;
  const tx = targetP2.x - targetP1.x;
  const ty = targetP2.y - targetP1.y;

  const b_len = Math.sqrt(bx * bx + by * by);
  const t_len = Math.sqrt(tx * tx + ty * ty);

  // Se o comprimento for 0 (pontos iguais), retorna matriz identidade
  if (t_len === 0 || b_len === 0) {
    return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  }

  const scale = b_len / t_len;
  const b_angle = Math.atan2(by, bx);
  const t_angle = Math.atan2(ty, tx);
  const angle = b_angle - t_angle;

  const a = scale * Math.cos(angle);
  const b = scale * Math.sin(angle);
  const c = -scale * Math.sin(angle);
  const d = scale * Math.cos(angle);

  const e = baseP1.x - (a * targetP1.x + c * targetP1.y);
  const f = baseP1.y - (b * targetP1.x + d * targetP1.y);

  return { a, b, c, d, e, f };
}

export interface PontoCompatibilizacao {
  x: number;
  y: number;
}

export interface RetanguloPdf {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function referenciasCompatibilizacaoValidas(referencias: {
  ref1_x: number | null;
  ref1_y: number | null;
  ref2_x: number | null;
  ref2_y: number | null;
}): boolean {
  const { ref1_x, ref1_y, ref2_x, ref2_y } = referencias;
  if (![ref1_x, ref1_y, ref2_x, ref2_y].every((valor) => typeof valor === "number" && Number.isFinite(valor))) {
    return false;
  }
  if (ref1_x === null || ref1_y === null || ref2_x === null || ref2_y === null) return false;
  return Math.hypot(ref2_x - ref1_x, ref2_y - ref1_y) > 0.000001;
}

export function distanciaEntrePontos(a: PontoCompatibilizacao, b: PontoCompatibilizacao): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function pontoMaisProximo(
  ponto: PontoCompatibilizacao,
  candidatos: PontoCompatibilizacao[],
  raio: number,
): PontoCompatibilizacao | null {
  let melhor: PontoCompatibilizacao | null = null;
  let menorDistancia = raio;

  for (const candidato of candidatos) {
    const distancia = distanciaEntrePontos(ponto, candidato);
    if (distancia < menorDistancia) {
      menorDistancia = distancia;
      melhor = candidato;
    }
  }

  return melhor;
}

export function normalizarRetanguloPdf(
  a: PontoCompatibilizacao,
  b: PontoCompatibilizacao,
): RetanguloPdf {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}

export function expandirRetanguloParaProporcao(
  retangulo: RetanguloPdf,
  proporcao: number,
): RetanguloPdf {
  const largura = retangulo.maxX - retangulo.minX;
  const altura = retangulo.maxY - retangulo.minY;
  if (largura <= 0 || altura <= 0 || proporcao <= 0) return retangulo;

  const centroX = (retangulo.minX + retangulo.maxX) / 2;
  const centroY = (retangulo.minY + retangulo.maxY) / 2;
  const larguraFinal = largura / altura > proporcao ? largura : altura * proporcao;
  const alturaFinal = largura / altura > proporcao ? largura / proporcao : altura;

  return {
    minX: centroX - larguraFinal / 2,
    minY: centroY - alturaFinal / 2,
    maxX: centroX + larguraFinal / 2,
    maxY: centroY + alturaFinal / 2,
  };
}
