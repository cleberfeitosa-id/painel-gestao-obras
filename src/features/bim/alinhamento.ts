import type { PontoPdf } from "@/lib/supabase/database.types";

type Metros = { x: number; y: number; z: number };
export type Controle = { pdf: PontoPdf; ifc: Metros };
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
  return similaridade(a, b, inicio);
}

function similaridade(a: number, b: number, { pdf: p, ifc: q }: Controle) {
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

// O ultimo par fica fora do ajuste quando ha pelo menos quatro pares.
// As coordenadas da cena sao convertidas para (X, -Z, Y) na borda da UI.
export function conferirAlinhamento(
  pares: Controle[],
  nControle = pares.length >= 4 ? 1 : 0,
) {
  if (
    !Number.isInteger(nControle) ||
    nControle < 0 ||
    pares.length - nControle < 2 ||
    pares.length > 1000
  )
    throw Error("Quantidade de referências inválida.");
  const z = pares[0].ifc.z;
  for (const [i, { pdf, ifc }] of pares.entries()) {
    if (
      ![pdf.x, pdf.y, ifc.x, ifc.y, ifc.z].every(Number.isFinite) ||
      ifc.z !== z
    )
      throw Error("Confira o plano e as coordenadas.");
    for (let j = 0; j < i; j++) {
      const outro = pares[j];
      const repetidoPdf =
        Math.hypot(outro.pdf.x - pdf.x, outro.pdf.y - pdf.y) < 1e-4;
      const repetidoIfc =
        Math.hypot(outro.ifc.x - ifc.x, outro.ifc.y - ifc.y) < 1e-4;
      if (repetidoPdf || repetidoIfc) {
        const onde =
          repetidoPdf && repetidoIfc
            ? "no PDF e no IFC"
            : repetidoPdf
              ? "no PDF"
              : "no IFC (em planta)";
        throw Error(
          `Os pares ${j + 1} e ${i + 1} coincidem ${onde}. Remarque um deles em outra referência.`,
        );
      }
    }
  }
  const ajuste = pares.slice(0, pares.length - nControle);
  const n = ajuste.length;
  const centro = ajuste.reduce(
    (c, p) => ({
      pdf: { x: c.pdf.x + p.pdf.x / n, y: c.pdf.y + p.pdf.y / n },
      ifc: { x: c.ifc.x + p.ifc.x / n, y: c.ifc.y + p.ifc.y / n, z },
    }),
    { pdf: { x: 0, y: 0 }, ifc: { x: 0, y: 0, z } },
  );
  let real = 0,
    imag = 0,
    base = 0;
  for (const { pdf, ifc } of ajuste) {
    const x = pdf.x - centro.pdf.x,
      y = pdf.y - centro.pdf.y;
    const u = ifc.x - centro.ifc.x,
      v = ifc.y - centro.ifc.y;
    real += x * u + y * v;
    imag += x * v - y * u;
    base += x * x + y * y;
  }
  if (base < 1e-10 || Math.hypot(real, imag) / base < 1e-9)
    throw Error("Aumente a distância entre as referências.");
  const { pdfParaIfc, ifcParaPdf } = similaridade(
    real / base,
    imag / base,
    centro,
  );
  const erros = pares.map(({ pdf, ifc }) => {
    const p = transformar(pdfParaIfc, { ...pdf, z: 0 });
    return Math.hypot(p.x - ifc.x, p.y - ifc.y);
  });
  const rms = Math.sqrt(erros.slice(0, n).reduce((s, e) => s + e * e, 0) / n);
  const maximo = Math.max(...erros.slice(0, n));
  const controle = nControle
    ? Math.sqrt(erros.slice(n).reduce((s, e) => s + e * e, 0) / nControle)
    : undefined;
  const picoControle = nControle ? Math.max(...erros.slice(n)) : 0;
  const origem = ajuste[0].ifc;
  const vetores = ajuste.map(({ ifc }) => ({
    x: ifc.x - origem.x,
    y: ifc.y - origem.y,
  }));
  const { x, y } = vetores.reduce((a, b) =>
    Math.hypot(a.x, a.y) > Math.hypot(b.x, b.y) ? a : b,
  );
  const distancia = Math.hypot(x, y);
  if (
    ![distancia, rms, maximo, picoControle, controle ?? 0].every(
      Number.isFinite,
    )
  )
    throw Error("Precisão inválida. Confira as coordenadas.");
  const afastamento = Math.max(
    ...vetores.map((p) => Math.abs(x * p.y - y * p.x) / distancia),
  );
  if (!Number.isFinite(afastamento)) throw Error("Confira as coordenadas.");
  const distribuido = distancia >= 2 && afastamento > 0.3;
  // As mensagens e a liberacao da confirmacao usam os mesmos criterios.
  const bloqueios: string[] = [];
  if (n < 3) bloqueios.push("Marque pelo menos três pares de ajuste.");
  if (controle === undefined)
    bloqueios.push(
      "Falta o par de controle. Use uma quarta referência independente.",
    );
  if (n >= 3 && distancia < 2)
    bloqueios.push(
      "Use um ponto de ajuste a pelo menos 2 m do primeiro no IFC.",
    );
  if (n >= 3 && afastamento <= 0.3)
    bloqueios.push(
      "Os pontos de ajuste estão quase em linha. Marque uma quina a mais de 30 cm do eixo entre o primeiro e o mais distante.",
    );
  if (rms > 0.04 || maximo > 0.08) {
    const pior = erros.indexOf(maximo) + 1;
    bloqueios.push(
      `Confira os pares de ajuste, começando pelo ${pior}. ${rms > 0.04 ? "O erro médio quadrático passa de 4 cm." : ""} ${maximo > 0.08 ? "O maior desvio passa de 8 cm." : ""}`.trim(),
    );
  }
  if (controle !== undefined && (controle > 0.04 || picoControle > 0.08))
    bloqueios.push(
      nControle === 1
        ? `O controle (par ${pares.length}) difere mais de 4 cm da posição prevista. Confira a mesma quina nos dois desenhos.`
        : "Confira os controles: limite de 4 cm para a raiz do erro quadrático médio e 8 cm por ponto.",
    );
  return {
    pdfParaIfc,
    ifcParaPdf,
    erros,
    rms,
    maximo,
    controle,
    nControle,
    picoControle,
    distribuido,
    bloqueios,
    valido: bloqueios.length === 0,
  };
}
