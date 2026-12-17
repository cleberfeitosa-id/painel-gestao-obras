// Conferência local do leiaute textual de DANFE em A4. As coordenadas são
// pontos do PDF. A ordem impressa não determina o nItem do XML.
export type TextoDanfe = { x: number; y: number; str: string };
export type ProdutoDanfe = {
  codigo: string;
  descricao: string;
  unidade: string;
  ncm: string;
  cfop: string;
  quantidade: number;
  unitario: number;
  total: number;
  pagina: number;
};
export type Danfe = {
  chave: string;
  numero: string;
  serie: string;
  emissao: string;
  municipio: string | null;
  produtos: ProdutoDanfe[];
  centavos: number;
};
function exigir(ok: unknown): asserts ok {
  if (!ok)
    throw new Error("DANFE incompleto, divergente ou fora do leiaute aceito.");
}
function validarChave(k: string) {
  if (!/^\d{20}55\d{22}$/.test(k)) return false;
  let soma = 0;
  for (let j = 0; j < 43; j++) soma += Number(k[42 - j]) * (2 + (j % 8));
  const resto = soma % 11;
  return (resto < 2 ? 0 : 11 - resto) === Number(k[43]);
}
function campo(
  p: TextoDanfe[],
  y: number,
  min = 0,
  max = 600,
  tolerancia = 1.5,
) {
  return p
    .filter((t) => Math.abs(t.y - y) <= tolerancia && t.x >= min && t.x < max)
    .sort((a, b) => a.x - b.x)
    .map((t) => t.str)
    .join(" ")
    .trim();
}
function centesimos(s: string) {
  exigir(/^(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(s));
  const valor = Number(s.replace(/[.,]/g, ""));
  exigir(Number.isSafeInteger(valor));
  return valor;
}
function lerProdutos(p: TextoDanfe[], pagina: number) {
  const linhas = p
    .filter((t) => Math.abs(t.x - 212) < 1 && /^\d{8}$/.test(t.str))
    .sort((a, b) => b.y - a.y);
  return linhas.map(({ str: ncm, y }) => {
    const registro = p
      .filter((t) => Math.abs(t.y - y) < 3)
      .sort((a, b) => a.x - b.x);
    const codigo = campo(registro, y, 0, 50);
    // Nas linhas altas, a descrição é impressa em duas linhas. O código
    // fiscal permanece centralizado na primeira faixa numérica.
    const descricao = [
      campo(registro, y, 50, 211, 3),
      campo(p, y - 6.2, 50, 211, 0.7),
    ]
      .filter(Boolean)
      .join(" ");
    const cfop = campo(registro, y, 271, 295);
    const dados = registro.filter((t) => t.x >= 295).map((t) => t.str);
    exigir(
      /^\d{6}$/.test(codigo) &&
        descricao &&
        /^\d{4}$/.test(cfop) &&
        dados.length === 9,
    );
    const [unidade, qtd, preco, valor] = dados;
    exigir(/^[A-Z]{1,6}$/.test(unidade));
    const q = centesimos(qtd),
      u = centesimos(preco),
      v = centesimos(valor);
    exigir(
      q > 0 && Number.isSafeInteger(q * u) && Math.round((q * u) / 100) === v,
    );
    return {
      pagina,
      codigo,
      descricao,
      ncm,
      cfop,
      unidade,
      quantidade: q / 100,
      unitario: u / 100,
      total: v / 100,
    };
  });
}

export function conferirDanfe(paginas: TextoDanfe[][]): Danfe {
  const p = paginas[0];
  exigir(p && paginas.length <= 30);
  const chave = campo(p, 701, 350).replaceAll(" ", "");
  exigir(validarChave(chave));
  const numero = String(Number(chave.slice(25, 34))),
    serie = String(Number(chave.slice(22, 25)));
  const emissao = campo(p, 565, 510);
  const data = /^(\d\d)-(\d\d)-(\d{4})$/.exec(emissao);
  exigir(data && chave.slice(2, 6) === data[3].slice(-2) + data[2]);
  const produtos = paginas.flatMap((folha, i) => {
    exigir(
      campo(folha, 759, 275, 350) === "DANFE" &&
        campo(folha, 701, 350).replaceAll(" ", "") === chave &&
        campo(folha, 599, 380).replace(/\D/g, "") === chave.slice(6, 20) &&
        campo(folha, 670, 300, 345) === numero &&
        campo(folha, 657, 310, 346) === serie &&
        campo(folha, 684, 245, 352) ===
          "FL " + (i + 1) + " / " + paginas.length &&
        /^\d{15}$/.test(campo(folha, 619, 379, 465)),
    );
    return lerProdutos(folha, i + 1);
  });
  const entrega = campo(p, 508).includes("LOCAL DE ENTREGA");
  const municipio = entrega ? campo(p, 447, 0, 280) || null : null;
  function totalDoCampo(nome: string) {
    const [ancora, ...outras] = p.filter(
      (t) => t.str === nome && t.y > 300 && t.y < 510 && t.x > 494,
    );
    exigir(ancora && !outras.length);
    return centesimos(campo(p, ancora.y - 11.7, 500));
  }
  const bruto = totalDoCampo("PRODUTOS"),
    centavos = totalDoCampo("NOTA");
  const recibo = campo(p, 808).match(/VALOR TOTAL: R\$ ([\d.,]+)$/);
  exigir(
    recibo &&
      centesimos(recibo[1]) === centavos &&
      centavos === bruto &&
      bruto > 0 &&
      produtos.length > 0 &&
      produtos.reduce((s, t) => s + Math.round(t.total * 100), 0) === bruto,
  );
  return { chave, numero, serie, emissao, municipio, produtos, centavos };
}
const limpar = (s: string) =>
  s
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
export function destinoEntrega(municipio: string | null) {
  switch (limpar(municipio ?? "")) {
    case "CRATO":
      return "HUV";
    case "JUAZEIRO DO NORTE":
      return "Bloco O";
    default:
      return null;
  }
}
export function obraDaEntrega(nome: string, cidade: string | null) {
  const n = limpar(nome);
  const destino = destinoEntrega(cidade);
  if (/\b(HUV|HVU)\b/.test(n) && destino === "HUV") return destino;
  if (/\bBLOCO[ -]+O\b/.test(n) && destino === "Bloco O") return destino;
  return null;
}
export function agruparDanfe(notas: Danfe[]) {
  const grupos = new Map<string, Danfe[]>();
  for (const n of notas) {
    const g = grupos.get(n.chave) ?? [];
    g.push(n);
    grupos.set(n.chave, g);
  }
  const unicas: Danfe[] = [];
  let repetidas = 0,
    conflitos = 0;
  for (const g of grupos.values()) {
    if (g.some((n) => JSON.stringify(n) !== JSON.stringify(g[0]))) {
      conflitos += g.length;
      continue;
    }
    unicas.push(g[0]);
    repetidas += g.length - 1;
  }
  return {
    unicas: unicas.sort((a, b) => Number(a.numero) - Number(b.numero)),
    repetidas,
    conflitos,
  };
}

// As caixas 4 x 2, 4 x 4 e octogonais podem ter a mesma unidade comercial.
export function dimensoesCompativeis(produto: string, candidato: string) {
  const p = limpar(produto),
    c = limpar(candidato);
  if (!/^(CX LUZ|CAIXA)\b/.test(p)) return true;
  const medida = (s: string) =>
    s
      .match(/\b(\d+)\s*["”]?\s*[X×]\s*(\d+)\b/)
      ?.slice(1)
      .join("x");
  const tamanho = medida(p);
  if (!tamanho) return true;
  return (
    /\bCAIXA\b/.test(c) &&
    tamanho === medida(c) &&
    p.includes("OCTOG") === c.includes("OCTOG")
  );
}
