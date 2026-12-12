import { Box3, Line3, Vector3 } from "three";
import type { Perfil } from "@/features/bim/eletrica";
import type { Elemento } from "@/features/bim/quantitativos";

export function eixosDoTrecho(e: Elemento, caixa: Box3) {
  const curvas: Line3[] = [];
  for (const par of e.eixos ?? []) {
    const a = new Vector3().fromArray(par),
      b = new Vector3().fromArray(par, 3);
    if (a.distanceTo(b) < 0.0001) continue;
    // Calha e tampa paralelas representam uma unica passagem.
    const anterior = curvas.at(-1);
    if (
      anterior &&
      anterior.start.distanceTo(a) < 0.09 &&
      anterior.end.distanceTo(b) < 0.09 &&
      Math.abs(anterior.distance() - a.distanceTo(b)) < 0.001 &&
      anterior
        .delta(new Vector3())
        .normalize()
        .dot(b.clone().sub(a).normalize()) > 0.9999 &&
      anterior
        .delta(new Vector3())
        .normalize()
        .dot(a.clone().sub(anterior.start)) **
        2 <
        0.0001
    ) {
      anterior.start.lerp(a, 0.5);
      anterior.end.lerp(b, 0.5);
    } else curvas.push(new Line3(a, b));
  }
  if (!curvas.length || caixa.isEmpty()) return [];
  const limites = new Box3().setFromPoints(
    curvas.flatMap((l) => [l.start, l.end]),
  );
  const offset = caixa
    .getCenter(new Vector3())
    .sub(limites.getCenter(new Vector3()));
  const margem = caixa.clone().expandByScalar(0.08);
  for (const l of curvas) {
    l.start.add(offset);
    l.end.add(offset);
    if (!margem.containsPoint(l.start) || !margem.containsPoint(l.end))
      return [];
  }
  return curvas;
}
export type Trecho = { p: Perfil; linhas: Line3[]; caixa: Box3 };
function distancia(p: Vector3, linhas: Line3[]) {
  let d = Infinity;
  const proj = new Vector3();
  for (const l of linhas)
    d = Math.min(d, p.distanceTo(l.closestPointToPoint(p, true, proj)));
  return d;
}
function terminais(linhas: Line3[]) {
  const pontos = linhas.flatMap((l) => [l.start, l.end]);
  return pontos.filter(
    (p, i) =>
      !pontos.some(
        (q, j) =>
          Math.floor(i / 2) !== Math.floor(j / 2) && p.distanceTo(q) < 0.008,
      ),
  );
}
function ateCaixa(t: Trecho, b: Box3) {
  const centro = b.getCenter(new Vector3());
  let d = Infinity;
  for (const l of t.linhas)
    d = Math.min(
      d,
      b.distanceToPoint(l.closestPointToPoint(centro, true, new Vector3())),
    );
  return d;
}
export function vias(p: Perfil) {
  const m = new Map<string, number | undefined>();
  for (const c of p.cabos) {
    const chave = JSON.stringify([c.tipo, c.bitola, c.cor]);
    const razao = p.comprimento ? c.m / p.comprimento : NaN;
    const n = Math.round(razao);
    const antes = m.has(chave) ? m.get(chave) : 0;
    m.set(
      chave,
      antes !== undefined && n > 0 && Math.abs(n - razao) <= 0.05
        ? antes + n
        : undefined,
    );
  }
  return m;
}
// Limite inferior por especificacao. Ramais que dividem o mesmo circuito
// podem derivar um unico condutor. Evitar somar essas saidas duas vezes.
export function deficit(
  entrada: Map<string, number | undefined>,
  saidas: { q: Map<string, number | undefined>; c: Set<string> }[],
) {
  let falta = 0;
  for (const [chave, n] of entrada) {
    if (!n) continue;
    const usados = new Set<string>();
    let total = 0,
      max = 0;
    for (const { q, c } of saidas) {
      const vias = q.get(chave);
      if (!vias || !c.size) continue;
      const comum = Array.from(c).some((k) => usados.has(k));
      max = Math.max(max, Math.min(vias, c.size));
      if (!comum) total += Math.min(vias, c.size);
      for (const k of c) usados.add(k);
    }
    falta += Math.max(0, Math.max(max, total) - n);
  }
  return falta;
}
export function inferir(
  trechos: Trecho[],
  quadro: Box3,
  pontos: Box3[],
  demanda: { caixa: Box3; circuitos: string[] }[] = [],
  circuito = "",
) {
  const nos = trechos.filter((t) => t.linhas.length && t.p.cabos.length);
  const pontas = nos.map((t) => terminais(t.linhas));
  const adj = nos.map(() => new Map<number, number>());
  const custo = nos.map((t) =>
    Math.max(
      0.01,
      t.linhas.reduce((a, l) => a + l.distance(), 0),
    ),
  );
  const comum = (a: Perfil, b: Perfil) =>
    a.cabos.some((x) =>
      b.cabos.some(
        (y) => x.tipo === y.tipo && x.bitola === y.bitola && x.cor === y.cor,
      ),
    );
  for (let i = 0; i < nos.length; i++) {
    const a = nos[i],
      zona = a.caixa.clone().expandByScalar(0.12);
    for (let j = 0; j < i; j++) {
      const b = nos[j];
      if (!zona.intersectsBox(b.caixa) || !comum(a.p, b.p)) continue;
      let d = Infinity;
      for (const p of pontas[i]) d = Math.min(d, distancia(p, b.linhas));
      for (const p of pontas[j]) d = Math.min(d, distancia(p, a.linhas));
      if (d <= 0.12) {
        adj[i].set(j, d * 8);
        adj[j].set(i, d * 8);
      }
    }
  }
  const dist = nos.map((t, i) => {
    const d = ateCaixa(t, quadro);
    return d <= 0.2 ? custo[i] + d * 8 : Infinity;
  });
  const anterior = nos.map(() => -1),
    visitados = new Set<number>();
  while (true) {
    let i = -1;
    for (let j = 0; j < dist.length; j++)
      if (
        !visitados.has(j) &&
        Number.isFinite(dist[j]) &&
        (i < 0 || dist[j] < dist[i])
      )
        i = j;
    if (i === -1) break;
    visitados.add(i);
    for (const [j, peso] of adj[i]) {
      const v = dist[i] + peso + custo[j];
      if (v < dist[j]) {
        dist[j] = v;
        anterior[j] = i;
      }
    }
  }
  // A primeira passagem estima a procura de cada derivacao pelo quadro inteiro.
  const rotas = nos.map((_, i) => {
    const ids: number[] = [];
    for (let j = i; j >= 0; j = anterior[j]) ids.push(j);
    return ids;
  });
  const acessos = (ponto: Box3) =>
    Array.from(visitados)
      .flatMap((i) => {
        const d = ateCaixa(nos[i], ponto);
        return d > 0.2 ? [] : [{ i, custo: dist[i] + d * 8 }];
      })
      .sort((a, b) => a.custo - b.custo);
  const cargas = nos.map(() => new Set<string>());
  for (const { caixa, circuitos } of demanda) {
    const inicial = acessos(caixa)[0];
    if (inicial)
      for (const j of rotas[inicial.i])
        for (const c of circuitos) cargas[j].add(c);
  }
  const quantidades = nos.map((t) => vias(t.p));
  const filhos = nos.map(() => [] as number[]);
  anterior.forEach((k, j) => {
    if (k >= 0) filhos[k].push(j);
  });
  function resolver(pontos: Box3[], circuito: string) {
    const perdas = nos.map((_, j) => {
      const k = anterior[j];
      if (k < 0) return 0;
      const saidas = filhos[k].map((i) => ({
        q: quantidades[i],
        c: i === j && circuito ? new Set([...cargas[i], circuito]) : cargas[i],
      }));
      return deficit(quantidades[k], saidas);
    });
    const riscos = nos.map((_, i) => {
      if (!visitados.has(i)) return Infinity;
      const comuns = new Set(quantidades[i].keys());
      let excesso = 0,
        desequilibrio = 0,
        incerto = false;
      for (const j of rotas[i]) {
        desequilibrio += perdas[j];
        const q = quantidades[j];
        for (const chave of comuns) if (!q.has(chave)) comuns.delete(chave);
        const k = anterior[j];
        if (k < 0) continue;
        const entrada = quantidades[k];
        let capacidade = 0;
        for (const [chave, n] of q) {
          if (!entrada.has(chave)) continue;
          const m = entrada.get(chave);
          if (n === undefined || m === undefined) incerto = true;
          else capacidade += Math.min(n, m);
        }
        // Um circuito conta uma unica vez mesmo quando tem varios pontos.
        const procura =
          cargas[j].size + Number(!!circuito && !cargas[j].has(circuito));
        if (capacidade) excesso = Math.max(excesso, procura - capacidade);
        else incerto = true;
      }
      return (
        ((comuns.size ? 0 : 4) + (excesso ? 2 : 0) + Number(incerto)) * 10000 +
        Math.min(9999, desequilibrio)
      );
    });
    const usados = new Set<Trecho>();
    let ligados = 0,
      alternativas = 0,
      iniciais = 0,
      repensados = 0,
      ressalvas = 0;
    let maior: { m: number; indice: number; trechos: string[] } | undefined;
    for (const [indice, ponto] of pontos.entries()) {
      const todos = acessos(ponto);
      if (!todos.length) continue;
      ligados++;
      if (todos.length > 1) iniciais++;
      const risco = Math.min(...todos.map((a) => riscos[a.i]));
      const candidatos = todos.filter((a) => riscos[a.i] === risco);
      if (candidatos.length > 1) alternativas++;
      if (candidatos[0].i !== todos[0].i) repensados++;
      if (risco) ressalvas++;
      const caminho = rotas[candidatos[0].i];
      const m = caminho.reduce(
        (s, j) => s + (nos[j].p.comprimento || custo[j]),
        0,
      );
      if (!maior || m > maior.m)
        maior = {
          m,
          indice,
          trechos: caminho.map((j) => nos[j].p.nome).reverse(),
        };
      for (const j of caminho) usados.add(nos[j]);
    }
    return {
      maior,

      trechos: Array.from(usados),
      ligados,
      alternativas,
      iniciais,
      repensados,
      ressalvas,
    };
  }
  return { ...resolver(pontos, circuito), resolver };
}
