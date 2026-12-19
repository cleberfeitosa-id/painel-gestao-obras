import { rede, consultaRede, temDn } from "./rede-elemento";
import type { Elemento } from "./quantitativos";
import { normalizar } from "./quantitativos";
import { classe } from "./nome-classe";
import { previsto, type Servico } from "./execucao";
import { csvPecas } from "./escopo-trabalho";
import {
  tubo,
  rotuloDn,
  csvLinhasTubos,
  lotesTubos,
  type ModoLista,
  type LoteTubos,
  type Tubo,
} from "./tubos-dn";

export type PorPeca = "tipo" | "pavimento" | "peca";
export type Por = ModoLista | PorPeca;
export type FonteTabela =
  | { tubos: Tubo[] }
  | { pecas: Elemento[]; servico: Servico; regra: string };
export type LinhaResumo = {
  titulo: string;
  subtitulo: string;
  pavimento: string;
  dn?: number | string;
  aviso: string;
  pendentes?: number;
  quantidade: number;
  medidos: number;
  valor?: number;
  lote?: LoteTubos;
  pecas?: Elemento[];
};
export const elementosLinha = (l: LinhaResumo) =>
  l.lote ? l.lote.lote.map((t) => t.e) : l.pecas!;
export function linhasResumo(fonte: FonteTabela, por: Por): LinhaResumo[] {
  if ("tubos" in fonte) {
    const modo = por === "tipo" || por === "peca" ? "total" : por;
    return lotesTubos(fonte.tubos, modo).map((lote) => {
      const { t, metros, medidos } = lote;
      return {
        lote,
        titulo: t.serie || t.e.nome || "Tipo não informado",
        subtitulo: [
          t.sistema,
          t.material,
          modo === "trecho" ? `#${t.e.exp}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        pavimento: modo === "total" ? "" : t.e.local,
        dn: t.dn,
        aviso: t.revisar,
        quantidade: lote.lote.length,
        medidos,
        valor: metros,
      };
    });
  }
  const mapa = new Map<string, LinhaResumo>();
  for (const e of fonte.pecas) {
    const t = tubo(e),
      r = rede(e);
    const andar = e.nivel || e.local || "Não informado";
    const tipo = e.tipo || classe(e.classe);
    // Uma peça por parcela. Não multiplicar a medida pelo número de camadas.
    const material = r.material;
    const chave =
      por === "pavimento"
        ? andar
        : por === "peca"
          ? String(mapa.size)
          : JSON.stringify([
              e.origem,
              e.classe,
              tipo,
              material,
              r.sistema,
              r.comercial,
              r.dn,
              r.fonte,
              r.aviso,
              t?.interno,
              t?.externo,
              t?.modelo,
              t?.fabricante,
              t?.revisar,
            ]);
    let linha = mapa.get(chave);
    if (!linha) {
      linha = {
        pecas: [],
        titulo:
          por === "pavimento" ? andar : por === "peca" ? e.nome || tipo : tipo,
        subtitulo:
          por === "pavimento"
            ? ""
            : [
                por === "peca" ? `#${e.exp}` : classe(e.classe),
                r.sistema,
                r.comercial,
                material,
                e.origem,
              ]
                .filter(Boolean)
                .join(" · "),
        pavimento: por === "peca" ? andar : "",
        dn:
          por === "pavimento" || !r.dns.length
            ? undefined
            : r.dns.length === 1
              ? r.dns[0]
              : r.dn.slice(3),
        aviso: por === "pavimento" ? "" : t?.revisar || r.aviso,
        quantidade: 0,
        medidos: 0,
      };
      mapa.set(chave, linha);
    }
    if (t?.revisar || r.aviso) linha.pendentes = (linha.pendentes ?? 0) + 1;
    linha.pecas!.push(e);
    linha.quantidade++;
    const q = previsto(e, fonte.servico);
    if (q !== undefined) {
      linha.medidos++;
      linha.valor = (linha.valor ?? 0) + q;
    }
  }
  const linhas = [...mapa.values()];
  if (por === "pavimento")
    for (const linha of linhas)
      if (linha.pendentes)
        linha.aviso = `${linha.pendentes} ${linha.pendentes === 1 ? "peça" : "peças"} a conferir`;
  return linhas;
}
export function totaisResumo(linhas: LinhaResumo[]) {
  let quantidade = 0,
    medidos = 0,
    valor = 0,
    pendentes = 0;
  for (const l of linhas) {
    quantidade += l.quantidade;
    medidos += l.medidos;
    valor += l.valor ?? 0;
    pendentes += l.lote?.pendentes ?? l.pendentes ?? 0;
  }
  return { quantidade, medidos, valor: medidos ? valor : undefined, pendentes };
}
export type Ordem = "titulo" | "dn" | "pavimento" | "quantidade" | "valor";
const collator = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});
export function ordenarResumo(
  linhas: LinhaResumo[],
  ordem: Ordem,
  desc: boolean,
) {
  return [...linhas].sort((a, b) => {
    const x = a[ordem],
      y = b[ordem];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const c =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : collator.compare(String(x), String(y));
    return (desc ? -c : c) || collator.compare(a.titulo, b.titulo);
  });
}
// Buscar antes de agrupar: mudar de aba não pode incluir peças fora da busca.
const textos = new WeakMap<Elemento, string>();
function textoPeca(e: Elemento) {
  const pronto = textos.get(e);
  if (pronto !== undefined) return pronto;
  const t = tubo(e),
    r = rede(e);
  const s = normalizar(
    [
      e.nome,
      e.tipo,
      classe(e.classe),
      e.nivel,
      e.local,
      e.guid,
      `#${e.exp}`,
      e.origem,
      ...e.materiais,
      r.dn,
      r.sistema,
      r.comercial,
      r.material,
      r.fonte,
      r.aviso,
      t?.modelo,
      t?.fabricante,
      t?.fonte,
      t?.sistema,
      t?.material,
      t?.revisar,
    ].join(" "),
  );
  textos.set(e, s);
  return s;
}
export function buscarResumo(fonte: FonteTabela, busca: string): FonteTabela {
  if (!busca.trim()) return fonte;
  const { rotulo, resto } = consultaRede(busca);
  const termos = normalizar(resto.trim()).split(/\s+/).filter(Boolean);
  const inclui = (e: Elemento) =>
    (!rotulo || temDn(e, rotulo)) &&
    termos.every((q) => textoPeca(e).includes(q));
  return "tubos" in fonte
    ? { tubos: fonte.tubos.filter((t) => inclui(t.e)) }
    : { ...fonte, pecas: fonte.pecas.filter(inclui) };
}
export function exportarResumo(
  fonte: FonteTabela,
  por: Por,
  linhas: LinhaResumo[],
  sha: string,
) {
  if ("tubos" in fonte)
    return csvLinhasTubos(
      linhas.map((l) => l.lote!),
      por === "pavimento" || por === "trecho" ? por : "total",
      sha,
    );
  if (por === "peca")
    return csvPecas(
      linhas.map((l) => l.pecas![0]),
      fonte.servico,
      fonte.regra,
      sha,
    );
  const texto = (v: string) =>
    '"' + (/^\s*[=+@-]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
  const cab = [
    "Revisão",
    por === "pavimento" ? "Pavimento" : "Tipo",
    "Classe / sistema / material / origem",
    "DN de referência",
    "Fonte do DN",
    "Sistema",
    "Bitola comercial",
    "Conferência",
    "Peças",
    "Com medida",
    "Regra",
    "Quantidade",
  ];
  return (
    "\uFEFF" +
    [
      cab.join(";"),
      ...linhas.map((l) =>
        [
          texto(sha),
          texto(l.titulo),
          texto(l.subtitulo),
          l.dn == null ? "" : String(l.dn).replace(".", ","),
          ...(["fonte", "sistema", "comercial"] as const).map((k) =>
            texto(por === "pavimento" ? "" : rede(l.pecas![0])[k]),
          ),
          texto(l.aviso),
          l.quantidade,
          l.medidos,
          texto(fonte.regra),
          l.valor == null ? "" : String(l.valor).replace(".", ","),
        ].join(";"),
      ),
    ].join("\r\n")
  );
}
export function detalheLinha(l: LinhaResumo, por: Por) {
  const e =
    por === "trecho" ? l.lote?.t.e : por === "peca" ? l.pecas?.[0] : undefined;
  const t =
    l.lote?.t ??
    (por !== "pavimento" && l.pecas ? tubo(l.pecas[0]) : undefined);
  const r = por !== "pavimento" && l.pecas ? rede(l.pecas[0]) : undefined;
  return [
    ["DN de referência", t ? rotuloDn(t) : r?.dn],
    ["Fonte do DN", t?.fonte ?? r?.fonte],
    ["Sistema", r?.sistema],
    ["Bitola comercial", r?.comercial],
    ["Ø interno", t?.interno ? `${t.interno.toLocaleString("pt-BR")} mm` : ""],
    ["Ø externo", t?.externo ? `${t.externo.toLocaleString("pt-BR")} mm` : ""],
    ["Modelo", t?.modelo],
    ["Fabricante", t?.fabricante],
    ["Metragem", l.lote?.t.medicao],
    ["Origem", e?.origem ?? t?.e.origem],
    ["Tipo", e?.tipo],
    ["Elemento", e?.nome],
    ["Etiqueta", e?.campos.find((c) => c.nome === "Etiqueta")?.valor],
    ["GlobalId", e?.guid],
  ].filter(([, v]) => v !== undefined && v !== "");
}
