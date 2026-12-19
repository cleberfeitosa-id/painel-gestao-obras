import { Box3, Vector3, MathUtils } from "three";

const eixos = ["x", "y", "z"] as const;
const valido = (b: Box3) =>
  !b.isEmpty() &&
  eixos.every((e) => Number.isFinite(b.min[e]) && Number.isFinite(b.max[e]));

// Somente para a camera. Nunca usar este recorte para filtrar, somar ou selecionar.
export function nucleoDaObra(caixas: Box3[]) {
  const validas = caixas.filter(valido);
  const total = validas.length;
  if (total < 10) return validas;
  const centros = new Float64Array(total);
  const faixa = new Box3();
  // Uma ala inteira nao deve sumir por ter menos pecas que outra. Limitamos
  // apenas as caudas, com folga. Para uma extensao exata ha "Enquadrar tudo".
  const corte = Math.max(1, Math.floor(total * 0.02));
  const dist = new Vector3();
  for (const e of eixos) {
    for (let i = 0; i < total; i++)
      centros[i] = (validas[i].min[e] + validas[i].max[e]) / 2;
    centros.sort();
    faixa.min[e] = centros[corte];
    faixa.max[e] = centros[total - 1 - corte];
    dist[e] = faixa.max[e] - faixa.min[e];
  }
  // Folga minima para modelos quase planos e pequenas diferencas de nivel.
  const base = Math.max(0.01, dist.length() * 0.03);
  for (const e of eixos) {
    const folga = Math.max(base, dist[e] * 0.12);
    faixa.min[e] -= folga;
    faixa.max[e] += folga;
  }
  const proximas = validas.filter((b) => faixa.containsBox(b));
  return proximas.length >= total * 0.9 ? proximas : validas;
}

// Encaixa os limites de cada peca nos quatro planos laterais da perspectiva.
// Evita reservar tela para cantos vazios da envoltoria de uma rede comprida.
export function ajustarEnquadramento(
  caixas: Box3[],
  direcao: Vector3,
  fov: number,
  aspecto: number,
) {
  const caixa = new Box3();
  for (const b of caixas) caixa.union(b);
  const alvo = caixa.getCenter(new Vector3());
  const z = direcao.clone().normalize();
  const x = new Vector3(z.z, 0, -z.x).normalize();
  if (x.lengthSq() === 0) x.set(1, 0, 0);
  const y = new Vector3().crossVectors(z, x);
  const v = Math.tan(MathUtils.degToRad(fov / 2)) * 0.9;
  const h = v * aspecto;
  // Para cada limite, so o vertice mais externo pode furar o plano.
  const suporte = (n: Vector3) => {
    let max = -Infinity;
    for (const b of caixas) {
      const d =
        n.x * (n.x < 0 ? b.min.x : b.max.x) +
        n.y * (n.y < 0 ? b.min.y : b.max.y) +
        n.z * (n.z < 0 ? b.min.z : b.max.z);
      max = Math.max(max, d);
    }
    return max - alvo.dot(n);
  };
  const esq = suporte(z.clone().addScaledVector(x, -1 / h));
  const dir = suporte(z.clone().addScaledVector(x, 1 / h));
  const cima = suporte(z.clone().addScaledVector(y, 1 / v));
  const baixo = suporte(z.clone().addScaledVector(y, -1 / v));
  const distancia = Math.max(
    0.3,
    (esq + dir) / 2,
    (cima + baixo) / 2,
    suporte(z) + 0.1,
  );
  alvo
    .addScaledVector(x, ((dir - esq) * h) / 2)
    .addScaledVector(y, ((cima - baixo) * v) / 2);
  return { alvo, posicao: alvo.clone().addScaledVector(z, distancia) };
}
