import type { Perfil } from "@/features/bim/eletrica";
import type { Elemento } from "@/features/bim/quantitativos";

export function materiais(itens: Elemento[]) {
  const soma = new Map<string, number>();
  for (const e of new Set(itens))
    for (const c of e.campos) {
      if (
        !/itens.associados/i.test(c.conjunto) ||
        typeof c.valor !== "number" ||
        !c.unidade
      )
        continue;
      const k = c.nome + " · " + c.unidade;
      soma.set(k, (soma.get(k) ?? 0) + c.valor);
    }
  return Array.from(soma);
}

export function calcularCarga(
  w: number,
  u: number,
  fp: number,
  tri: boolean,
  l: number,
  r: number,
  x: number,
) {
  if (
    ![w, u, fp].every(Number.isFinite) ||
    w <= 0 ||
    u <= 0 ||
    fp <= 0 ||
    fp > 1
  )
    return;
  const i = w / ((tri ? Math.sqrt(3) : 1) * u * fp);
  const queda =
    [l, r, x].every(Number.isFinite) && l > 0 && r > 0 && x >= 0
      ? ((tri ? Math.sqrt(3) : 2) *
          i *
          (r * fp + x * Math.sqrt(1 - fp * fp)) *
          l) /
        1000
      : undefined;
  return {
    i,
    queda,
    percentual: queda === undefined ? undefined : (100 * queda) / u,
  };
}
export const campo = (p: Perfil, n: string) =>
  String(
    p.e.campos.find((c) => c.conjunto === "AltoQi_Builder" && c.nome === n)
      ?.valor ?? "",
  );
export const corrente = (s: string) =>
  Number(s.match(/(\d+(?:[.,]\d+)?)\s*A\b/i)?.[1].replace(",", ".")) ||
  undefined;
export function montar(
  q: Perfil,
  n: number,
  propor = true,
  secoes: number[] = [],
) {
  const tri = /3F/i.test(campo(q, "Esquema"));
  const furos = Array.from({ length: n }, (_, i) =>
    secoes[i] > 0 && secoes[i] <= 1000
      ? Math.ceil(Math.sqrt((secoes[i] * 4) / Math.PI) + 2)
      : 4,
  );
  const passo = Math.max(8, ...furos.map((v) => v + 3));

  const dim = ["Comprimento", "Profundidade", "Largura"]
    .map(
      (k) =>
        q.e.campos.find(
          (c) =>
            c.conjunto === "AltoQi_Builder" &&
            c.nome === k &&
            c.unidade === "m",
        )?.valor,
    )
    .map((v) => Math.round(Number(v) * 1000));
  const [larg, alt, prof] = dim;
  const placa = q.e.campos
    .map((c) => c.nome)
    .join(" ")
    .match(/In barr\.\s*[\d.,]+\s*A\b/i);
  const barra = corrente(placa?.[0] ?? "");
  const geral =
    campo(q, "Proteção - Grupo") + " " + campo(q, "Proteção - Peça");
  const amp = corrente(geral);
  const itens = q.protecoes.map((c) => ({ nome: c.nome, n: Number(c.valor) }));
  const extra =
    !!amp &&
    !itens.some(
      (c) =>
        corrente(c.nome) === amp &&
        /tripolar/i.test(c.nome) === /tripolar/i.test(geral),
    );
  if (extra) itens.unshift({ nome: geral, n: 1 });
  const dps = itens
    .filter((c) => /\bdps\b|surto/i.test(c.nome))
    .reduce((a, c) => a + c.n, 0);
  const dedicado =
    itens.reduce(
      (s, c) =>
        s + (/tripolar/i.test(c.nome) && corrente(c.nome) === 63 ? c.n : 0),
      0,
    ) > (amp === 63 && /tripolar/i.test(geral) ? 1 : 0);
  const propostos = tri && propor ? Math.max(0, 4 - dps) : 0;
  if (tri && propor && !dedicado)
    itens.push({ nome: "Tripolar 63 A · sugestão para DPS", n: 1 });
  if (propostos) itens.push({ nome: "DPS · sugestão", n: propostos });
  const dispositivos = itens.flatMap((c) =>
    Array.from({ length: Math.min(120, c.n) }, () => {
      const caixa = /caixa moldada/i.test(c.nome);
      const dr = /\b(idr|dr|rcd)\b|diferencial/i.test(c.nome);
      const polos = /tetrapolar/i.test(c.nome)
        ? 4
        : /tripolar/i.test(c.nome)
          ? 3
          : /bipolar/i.test(c.nome)
            ? 2
            : 1;
      return {
        nome: c.nome,
        dps: /\bdps\b|surto/i.test(c.nome) && !/tripolar/i.test(c.nome),
        caixa,
        polos,
        dr,
        largura: caixa ? 110 : Math.max(dr ? 2 : 1, polos) * 25,
        a: corrente(c.nome),
      };
    }),
  );
  const comandos = q.e.campos
    .filter(
      (c) =>
        /itens.associados/i.test(c.conjunto) &&
        /sinaleir|botoeir|seletor/i.test(c.nome) &&
        c.unidade === "un.",
    )
    .flatMap((c) =>
      Array.from({ length: Math.min(50, Number(c.valor)) }, () => c.nome),
    );

  const principal = dispositivos.find(
    (d) =>
      !!amp &&
      d.a === amp &&
      !d.dr &&
      !d.dps &&
      /tripolar/i.test(d.nome) === /tripolar/i.test(geral),
  );
  const retaguarda = dispositivos.find(
    (d) =>
      d !== principal &&
      !d.dr &&
      d.polos === 3 &&
      (/dps|surto/i.test(d.nome) || (d.a === 63 && tri && propor)),
  );
  const topo = (d: (typeof dispositivos)[number]) =>
    d === principal || d === retaguarda || d.dr || d.dps;
  const laterais = [
    dispositivos.filter((d) => d === retaguarda || d.dps),
    dispositivos.filter((d) => d.dr),
  ];
  const reserva = (principal?.largura ?? 75) / 2 + 16;
  const espaco = Math.max(
    ...laterais.map((ds) => ds.reduce((s, d) => s + d.largura + 4, 0)),
  );
  const W = Math.ceil(
    Math.max(
      450,
      2 * (reserva + espaco + 54),
      160 + 2 * n * passo,
      100 + Math.min(6, comandos.length) * 55,
    ),
  );
  const metade = W / 2;
  const alturas = [0, 0];
  const eixo = 120;
  const inicio = principal?.caixa ? 276 : 246;
  const yGeral = principal?.caixa ? 151 : 131;
  const saidaGeral = yGeral + (principal?.caixa ? 70 : 45);
  const pecas = dispositivos.map((d, i) => {
    let lado = 0,
      cx = metade,
      cy = yGeral;
    if (!topo(d)) {
      const k = alturas[0] <= alturas[1] ? 0 : 1;
      lado = k ? 1 : -1;
      cx += lado * eixo;
      cy = inicio + alturas[k] + d.largura / 2;
      alturas[k] += d.largura + 4;
    } else if (d !== principal) {
      const k = d.dr ? 1 : 0;
      const ds = laterais[k];
      cx +=
        (k ? 1 : -1) *
        (reserva +
          ds.slice(0, ds.indexOf(d)).reduce((s, b) => s + b.largura + 4, 0) +
          d.largura / 2);
    }
    return {
      ...d,
      i,
      cx,
      cy,
      lado,
      principal: d === principal,
      retaguarda: d === retaguarda,
      altura: d.caixa ? 140 : 90,
    };
  });
  const H = Math.max(
    inicio + Math.max(65, ...alturas) + 64,
    130 + Math.ceil(comandos.length / 6) * 55,
  );
  const comprimentoBarra = H - 52 - saidaGeral;
  const trilhos = [-1, 0, 1].flatMap((lado) => {
    const modulares = pecas.filter((p) => p.lado === lado && !p.caixa);
    if (!modulares.length) return [];
    const comprimento = lado ? alturas[lado < 0 ? 0 : 1] + 14 : W - 100;
    return [
      {
        lado,
        comprimento,
        x: metade + lado * eixo,
        y: lado ? inicio - 9 + comprimento / 2 : yGeral,
      },
    ];
  });
  const ramais = pecas.filter((p) => p.lado);
  const derivacoes = ramais.reduce((s, p) => s + p.polos, 0);
  const lateraisM =
    ramais.reduce(
      (s, p) => s + p.polos * (metade - eixo - p.altura / 2 - 26),
      0,
    ) / 1000;
  const D = dispositivos.some((d) => d.caixa) ? 250 : 160;
  const sugerir = (m: number) => Math.ceil(m / 50) * 50;
  const proposta = [W, H, D].map(sugerir);
  const falta = dim.every((v) => v > 0)
    ? larg < W || alt < H || prof < D
    : undefined;
  const canaleta = (2 * (H - 60) + W - 160) / 1000;
  return {
    tri,
    furos,
    passo,
    propostos,
    dedicado,
    dim,
    amp,
    barra,
    geral,
    extra,
    pecas,
    inicio,
    saidaGeral,
    comprimentoBarra,
    derivacoes,
    lateraisM,
    W,
    H,
    D,
    proposta,
    falta,
    trilhos,
    canaleta,

    comandos,
  };
}
