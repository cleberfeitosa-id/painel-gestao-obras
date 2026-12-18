// Layout textual da planilha de memoria UFCA. Nao inferir totais dos quadros
// internos: ha deducoes, subtotais e formulas diferentes ate na mesma pagina.
export type TextoPdf = { t: string; x: number };
export type DetalhePdf = {
  pagina: number;
  tipo: "quadro" | "parcela" | "total" | "nota";
  secao: string;
  local: string;
  texto: string;
  fatores: string[];
  resultado?: number;
};
export type ServicoPdf = {
  detalhes?: DetalhePdf[];
  pagina: number;
  item: string;
  codigo: string;
  fonte: string;
  descricao: string;
  unidade: string;
  quantidade: number | null;
};
export type MemorialPdf = {
  hash?: string;
  arquivo: string;
  obra: string;
  paginas: number;
  servicos: ServicoPdf[];
  falhas: number[];
};

export function cabecalhoUfca(p: TextoPdf[]) {
  const titulo = p.findIndex((v) => v.t === "MEMÓRIA DE CÁLCULO");
  const inicio = p.findIndex((v) => v.t === "Obra:");
  const fim = p.findIndex((v) => v.t === "Local:");
  const colunas = [
    "Bloco",
    "Ambiente",
    "ITEM",
    "FONTE",
    "CÓDIGO",
    "DISCRIMINAÇÃO DO SERVIÇO",
    "UN",
    "VALOR UNITÁRIO",
    "QUANT.",
    "VALOR TOTAL",
  ];
  const cab = p.slice(titulo + 1, titulo + 1 + colunas.length);
  if (
    inicio < 0 ||
    fim <= inicio + 1 ||
    titulo < fim ||
    colunas.some(
      (c, i) => cab[i]?.t !== c || (i > 0 && cab[i].x <= cab[i - 1].x),
    )
  )
    throw Error("Cabeçalho fora do padrão UFCA");
  return {
    obra: p
      .slice(inicio + 1, fim)
      .map((v) => v.t)
      .join(" "),
    x: cab.map((v) => v.x),
  };
}

// A primeira coluna delimita registros no fluxo de texto (nao pela altura:
// ha celulas mescladas, multilinha e continuacoes em paginas seguintes).
export type Continuacao = { servico?: ServicoPdf; secao?: string };
export function servicosUfca(
  p: TextoPdf[],
  pagina: number,
  x: number[],
  estado: Continuacao = {},
) {
  const servicos: ServicoPdf[] = [],
    falhas: number[] = [];
  for (let i = 0; i < p.length; i++) {
    // HEAD3 vem nas duas primeiras colunas. A descricao pode ocupar varias
    // linhas e o ultimo digito do item pode quebrar (ex.: 9.3.3.1.10).
    if (p[i].x >= x[1] - 1) continue;
    const marca = p[i].t;
    if (marca !== "HEAD3") {
      if (/^HEAD[12]$/.test(marca)) estado.servico = undefined;
      if (!estado.servico) continue;
      let fim = i + 1;
      while (fim < p.length && p[fim].x >= x[1] - 1) fim++;
      const vals = p
        .slice(i + 1, fim)
        .filter((a) => !/^\d+\s*\/\s*\d+$/.test(a.t) || a.x < x[9] + 120);
      i = fim - 1;
      const quadro = marca === "HEAD4";
      const campo = vals.filter((v) => v.x >= x[6] - 3).map((v) => v.t);
      const bloco = [
        marca,
        ...vals.filter((v) => v.x < x[5] - 4).map((v) => v.t),
      ].filter((t) => !/^HEAD\d$/.test(t));
      const local = [...new Set(bloco)].join(" · ");
      const texto = vals
        .filter((v) => v.x >= x[5] - 4 && v.x < x[6] - 3)
        .map((v) => v.t)
        .join(" ");
      const total =
        bloco.some((t) => /^(?:sub)?total\b/i.test(t)) ||
        /^(?:sub)?total\b/i.test(texto);
      if (quadro) estado.secao = [texto, ...campo].filter(Boolean).join(" · ");
      const q = campo.at(-1) ?? "";
      const resultado =
        !quadro &&
        estado.servico.quantidade !== null &&
        /^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(q)
          ? Number(q.replaceAll(".", "").replace(",", "."))
          : undefined;
      const tipo = quadro
        ? "quadro"
        : total
          ? "total"
          : resultado == null
            ? "nota"
            : "parcela";
      (estado.servico.detalhes ??= []).push({
        pagina,
        tipo,
        secao: estado.secao ?? "",
        local,
        texto,
        fatores: campo,
        resultado: Number.isFinite(resultado) ? resultado : undefined,
      });
      continue;
    }
    estado.servico = undefined;
    estado.secao = "";
    const campos: string[][] = x.map(() => []);
    let j = i + 1;
    for (; j < p.length && j < i + 48; j++) {
      const { x: pos, t } = p[j];
      if (pos < x[1] - 1 || pos >= x[9]) break;
      // A fonte e o codigo podem comecar pouco antes do titulo centrado.
      const coluna = x.findLastIndex(
        (a, k) => pos >= a - (k === 3 || k === 4 ? 3 : 0.6),
      );
      if (coluna >= 2) campos[coluna].push(t);
    }
    const item = campos[2].join("");
    const [, , , [fonte], [codigo], descricao, [unidade], , [q]] = campos;
    const percentual = unidade === "%" && /^\d+(,\d+)?%$/.test(q);
    if (
      p[i + 1]?.t !== "HEAD3" ||
      !(p[j]?.x >= x[9]) ||
      !/^\d+(\.\d+)+$/.test(item) ||
      !descricao.length ||
      [3, 4, 6, 8].some((k) => campos[k].length !== 1) ||
      (!percentual && !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(q))
    ) {
      falhas.push(pagina);
      continue;
    }
    // Nao supor que a planilha cadastrada usa 1 ou 100 para 100%.
    const quantidade = percentual
      ? null
      : Number(q.replaceAll(".", "").replace(",", "."));
    if (quantidade !== null && !Number.isFinite(quantidade))
      falhas.push(pagina);
    else {
      servicos.push({
        item,
        fonte,
        codigo,
        descricao: descricao.join(" "),
        unidade,
        quantidade,
        pagina,
      });
      estado.servico = servicos.at(-1);
    }
  }
  return { servicos, falhas };
}

export async function lerMemorialUfca(
  arquivo: File,
  progresso: (n: number, total: number) => void,
  sinal: AbortSignal,
): Promise<MemorialPdf> {
  if (arquivo.size > 50 * 1024 * 1024) throw Error("PDF muito grande");
  const { pdfjs } = await import("@/components/plantas/pdfjs");
  const dados = await arquivo.arrayBuffer();
  sinal.throwIfAborted();
  const hash =
    globalThis.crypto?.subtle &&
    Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", dados)),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
  const tarefa = pdfjs.getDocument({ data: dados, isEvalSupported: false });
  try {
    const doc = await tarefa.promise;
    if (doc.numPages > 500) throw Error("Muitas paginas");
    const resultado: MemorialPdf = {
      arquivo: arquivo.name,
      hash,
      obra: "",
      paginas: doc.numPages,
      servicos: [],
      falhas: [],
    };
    const estado: Continuacao = {};
    let x: number[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      sinal.throwIfAborted();
      const pagina = await doc.getPage(n);
      const { items } = await pagina.getTextContent({
        disableNormalization: true,
      });
      const texto = items.flatMap((v) =>
        "str" in v && v.str.trim()
          ? [{ t: v.str.trim(), x: v.transform[4] }]
          : [],
      );
      pagina.cleanup();
      if (n === 1) {
        const cab = cabecalhoUfca(texto);
        resultado.obra = cab.obra;
        x = cab.x;
      }
      const { servicos, falhas } = servicosUfca(texto, n, x, estado);
      resultado.servicos.push(...servicos);
      resultado.falhas.push(...falhas);
      if (!sinal.aborted) progresso(n, doc.numPages);
    }
    if (!resultado.servicos.length) throw Error("Sem itens UFCA");
    return resultado;
  } finally {
    await tarefa.destroy();
  }
}
