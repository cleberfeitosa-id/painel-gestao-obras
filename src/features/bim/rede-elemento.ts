import type { Campo, Elemento } from "./quantitativos";
import { codigo, mm, rotuloDn, tubo } from "./tubos-dn";

// Uma identidade por peça. A faceta aceita qualquer bitola; o quantitativo
// usa a combinação inteira, nunca uma parcela separada para cada saída.
export type RedeElemento = {
  dns: number[];
  dn: string;
  fonte: string;
  sistema: string;
  sistemas: string[];
  origemSistema: string;
  comercial: string;
  material: string;
  aviso: string;
  relevante: boolean;
};
const cache = new WeakMap<Elemento, RedeElemento>();
const nomes = new Map<string, string>();
function nome(c: Campo) {
  let n = nomes.get(c.nome);
  if (n === undefined) {
    n = codigo(c.nome);
    if (nomes.size < 5000) nomes.set(c.nome, n);
  }
  return n;
}
const nominal =
  /^(?:dn|diametronominal|nominaldiameter)(\d+|entrada|saida|inlet|outlet)?(?:\(mm\))?$/;
const chavesSistema = [
  "sistema",
  "tipodesistema",
  "darivabim:tipodesistema",
  "systemtype",
  "classificacaodosistema",
  "systemclassification",
  "systemname",
  "nomedosistema",
  "nomedesistema",
  "system",
  "tigre:sistema",
];
const nomesRede: Record<string, string> = {
  aguafria: "Água Fria",
  aguaquente: "Água Quente",
  esgoto: "Esgoto",
  pluvial: "Pluvial",
};
export function sistema(s: string) {
  const k = codigo(s);
  return Object.hasOwn(nomesRede, k) ? nomesRede[k] : s;
}
function medida(c: Campo) {
  // A conversão DDC mistura comprimentos IFC (já em m) e reais do Revit.
  // Estes últimos só são candidatos na origem específica e em escala plausível.
  if (
    !c.unidade &&
    typeof c.valor === "number" &&
    /^Revit_Parameters(?:_FormulaCache)?$/.test(c.conjunto) &&
    c.valor > 0 &&
    c.valor < 1 &&
    !/\(mm\)$/i.test(c.nome)
  ) {
    const d = c.valor * 304.8;
    return d >= 1 && Math.abs(d - Math.round(d)) < 1e-5
      ? { v: Math.round(d), estimado: true }
      : undefined;
  }
  const v =
    mm(c) ??
    (/^dn\d+$/.test(nome(c)) && !c.unidade
      ? mm({ ...c, nome: "DN" })
      : undefined);
  return v != null && v >= 1 ? { v, estimado: false } : undefined;
}
const numero = (n: number) => String(n).replace(".", ",");
export const nomeDN = (dn: number) => `DN ${numero(dn)}`;
export function combinacao(ns: number[]) {
  return (
    "DN " +
    [...new Set(ns)]
      .sort((a, b) => b - a)
      .map(numero)
      .join(" × ")
  );
}
export function rede(e: Elemento): RedeElemento {
  const anterior = cache.get(e);
  if (anterior) return anterior;
  const t = tubo(e);
  let material = t?.material ?? e.materiais.filter(Boolean).join(" / "),
    comercial = "",
    origemSistema = "",
    prioridade = Infinity;
  const valores: string[] = [];
  const portas = new Map<string, number>();
  let estimado = false,
    incerto = false,
    conflito = false,
    ignorar = false;
  for (const c of e.campos) {
    const n = nome(c);
    const i = chavesSistema.indexOf(n);
    if (
      i >= 0 &&
      i <= prioridade &&
      typeof c.valor === "string" &&
      c.valor.trim()
    ) {
      if (i < prioridade) valores.length = 0;
      prioridade = i;
      origemSistema = c.nome;
      valores.push(c.valor.trim());
    }
    if (t) continue;
    if (
      !material &&
      (n === "tigre:material" || n === "material") &&
      typeof c.valor === "string"
    )
      material = c.valor.trim();
    if (
      (n === "docol:bitola" || n === "bitolacomercial" || n === "bitola") &&
      typeof c.valor === "string" &&
      /\d/.test(c.valor)
    )
      comercial = c.valor.trim();
    if (
      n === "darivabim:descricao" &&
      /^desconsiderar\b/i.test(String(c.valor))
    )
      ignorar = true;
    const m = nominal.exec(n);
    if (!m) continue;
    // Listas explícitas como “DN 50 x 25 mm”, não o texto livre de um catálogo.
    if (
      !m[1] &&
      typeof c.valor === "string" &&
      !c.unidade &&
      /^(?:DN\s*)?\d+(?:[.,]\d+)?(?:\s*[x×]\s*(?:DN\s*)?\d+(?:[.,]\d+)?)+\s*(?:mm)?$/i.test(
        c.valor.trim(),
      ) &&
      (n === "dn" || /mm|dn/i.test(c.valor))
    ) {
      const valores = c.valor
        .match(/\d+(?:[.,]\d+)?/g)!
        .map((x) => Number(x.replace(",", ".")));
      if (valores.some((d) => !(d >= 1 && d < 100000))) {
        incerto = true;
        continue;
      }
      valores
        .sort((a, b) => b - a)
        .forEach((v, i) => {
          const k = "par" + i;
          if (portas.has(k) && portas.get(k) !== v) conflito = true;
          portas.set(k, v);
        });
      continue;
    }
    const d = medida(c);
    if (!d) {
      incerto = true;
      continue;
    }
    const pos = m[1] || "geral";
    if (portas.has(pos) && portas.get(pos) !== d.v) conflito = true;
    portas.set(pos, d.v);
    estimado ||= d.estimado;
  }
  const sistemas = [
    ...new Set(
      valores.flatMap((s) =>
        s
          .split(/\s*;\s*|\s*\/\s*|,\s+/)
          .filter(Boolean)
          .map(sistema),
      ),
    ),
  ].sort();
  // `Diâmetro Nominal` + `Diâmetro Nominal2` são posições distintas;
  // duas declarações para a MESMA posição são conflito, não redução.
  if (t?.fonte === "DN conflitante") conflito = true;
  const dns = t
    ? t.dn
      ? [t.dn]
      : []
    : conflito
      ? []
      : [...new Set(portas.values())].sort((a, b) => b - a);
  const relevante = !!(
    t ||
    sistemas.length ||
    comercial ||
    portas.size ||
    incerto ||
    /^Ifc(?:PipeFitting|SanitaryTerminal|Valve|Pump|Tank|DistributionElement|FlowFitting|FlowController|FlowTerminal|FireSuppressionTerminal|WasteTerminal|Boiler|WaterHeater)$/.test(
      e.classe,
    )
  );
  const dn = t
    ? rotuloDn(t)
    : conflito
      ? "DN conflitante"
      : dns.length
        ? combinacao(dns)
        : relevante
          ? "Sem DN"
          : "";
  const fonte =
    t?.fonte ??
    (conflito
      ? "Campos nominais incompatíveis"
      : !dns.length
        ? ""
        : estimado
          ? "Referência RVT · unidade inferida (pés → mm)"
          : "DN declarado no IFC");
  const aviso = [
    conflito ? "DN conflitante" : null,
    incerto ? "Campo nominal sem unidade confiável" : null,
    ignorar || /NAO_?UTILIZAR|DESCONSIDERAR/i.test(e.tipo)
      ? "Família sinalizada no projeto · conferir uso"
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const info = {
    dns,
    dn,
    fonte,
    sistema: sistemas.join(" / "),
    sistemas,
    origemSistema,
    comercial,
    material,
    aviso,
    relevante,
  };
  cache.set(e, info);
  return info;
}
// Aceita DN25 e DN 32 x 25; uma combinação não é uma busca por texto solto.
export function consultaRede(s: string) {
  const m = s.match(
    /(?:^|\s)dn\s*[:=]?\s*(\d+(?:[.,]\d+)?(?:\s*[x×]\s*(?:dn\s*)?\d+(?:[.,]\d+)?)*)\s*(?:mm)?(?=\s|$)/i,
  );
  const ns = m
    ? m[1]
        .split(/\s*[x×]\s*(?:dn\s*)?/i)
        .map((n) => Number(n.replace(",", ".")))
    : [];
  return {
    dn: ns[0],
    rotulo: ns.length ? combinacao(ns) : "",
    resto: m ? s.replace(m[0], " ") : s,
  };
}
export function temDn(e: Elemento, rotulo: string) {
  const r = rede(e);
  return (
    r.dn === rotulo ||
    (r.dns.length > 1 && r.dns.some((n) => nomeDN(n) === rotulo))
  );
}
