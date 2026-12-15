// Intersecao dos triangulos com o plano horizontal, no eixo Y do Three.
export function linhasCorte(
  pontos: ArrayLike<number>,
  indices: ArrayLike<number>,
  altura: number,
) {
  const linhas: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const acima = pontos[a + 1] > altura;
    if (acima === pontos[b + 1] > altura && acima === pontos[c + 1] > altura)
      continue;
    for (let j = 0; j < 3; j++) {
      const p = indices[i + j] * 3,
        q = indices[i + ((j + 1) % 3)] * 3;
      const y = pontos[p + 1],
        fim = pontos[q + 1];
      if (y > altura === fim > altura) continue;
      const t = (altura - y) / (fim - y);
      linhas.push(
        pontos[p] + t * (pontos[q] - pontos[p]),
        altura,
        pontos[p + 2] + t * (pontos[q + 2] - pontos[p + 2]),
      );
    }
  }
  return new Float32Array(linhas);
}
