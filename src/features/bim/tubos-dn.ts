import type { Campo, Elemento } from "./quantitativos";

// A bitola pertence ao segmento. Não copiar DN de conexões ou do texto do catálogo.
export type Tubo = {
  e: Elemento;
  dn?: number;
  fonte: string;
  interno?: number;
  externo?: number;
  sistema: string;
  material: string;
  serie: string;
  fabricante: string;
  modelo: string;
  comprimento?: number;
  medicao: string;
  revisar: string;
};
export const codigo = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[ _-]/g, "");
export function mm(c: Campo) {
  const m = String(c.valor)
    .trim()
    .match(/^(?:DN\s*)?(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?$/i);
  if (!m) return;
  const u = m[2]?.toLowerCase() ?? c.unidade;
  // DN sem unidade é a designação, não o valor de uma medida em metros.
  const fator =
    u === "m"
      ? 1000
      : u === "cm"
        ? 10
        : u === "mm" ||
            (!u &&
              (codigo(c.nome) === "dn" ||
                /^DN\s*/i.test(String(c.valor)) ||
                /\(mm\)$/i.test(c.nome)))
          ? 1
          : 0;
  const tamanho = Number(m[1].replace(",", ".")) * fator;
  if (tamanho > 0 && tamanho < 100000) return Math.round(tamanho * 1e5) / 1e5;
}
const cache = new WeakMap<Elemento, Tubo>();
export function tubo(e: Elemento) {
  if (e.classe !== "IfcPipeSegment") return;
  const anterior = cache.get(e);
  if (anterior) return anterior;
  const titulos = new Map(e.campos.map((c) => [codigo(c.nome), c]));
  const texto = (k: string) => String(titulos.get(k)?.valor ?? "").trim();
  const avisos: string[] = [];
  const declarados = e.campos.filter((c) =>
    /^(?:nominaldiameter|diametronominal|dn)(?:\(mm\))?$/.test(codigo(c.nome)),
  );
  const projeto = e.campos.filter(
    (c) =>
      c.conjunto === "RVT_LeituraExperimental" &&
      codigo(c.nome) === "diametrodeprojetorvt(conferirdn)",
  );
  const fontes = [...declarados, ...projeto];
  const valores = new Set(fontes.map(mm).filter((v) => v !== undefined));
  const dn = valores.size === 1 ? [...valores][0] : undefined;
  const fonte =
    valores.size > 1
      ? "DN conflitante"
      : !dn
        ? "Sem DN"
        : declarados.some((c) => mm(c) === dn)
          ? "DN declarado no IFC"
          : "Projeto RVT · conferir DN";
  if (!dn) avisos.push(fonte);
  if (fontes.some((c) => mm(c) === undefined))
    avisos.push("Campo nominal sem unidade ou ilegível");
  const diam = (chaves: string[]) => {
    for (const k of chaves) {
      const c = titulos.get(k);
      if (c && mm(c)) return mm(c);
    }
  };
  const interno = diam([
    "diametrointernorvtinterpretado",
    "innerdiameter",
    "internaldiameter",
    "diametrointerno",
  ]);
  const externo = diam([
    "diametroexternorvtinterpretado",
    "outerdiameter",
    "externaldiameter",
    "diametroexterno",
  ]);
  if (texto("revisardimensoes")) avisos.push(texto("revisardimensoes"));
  if (e.colide || !e.guid) avisos.push("Identificação ambígua");
  const catalogo = texto("darivabim:informacoes").match(
    /Diâmetros(?: disponíveis)?:\s*(?:DN\s*)?(\d+(?:,\s+\d+)+)\s*;/i,
  );
  if (catalogo && dn && !catalogo[1].split(",").map(Number).includes(dn))
    avisos.push("Bitola fora da lista da família");
  const descricao = texto("description");
  if (
    (/série normal/i.test(e.tipo) && /reforçad/i.test(descricao)) ||
    (/série reforçada/i.test(e.tipo) && /série normal/i.test(descricao))
  )
    avisos.push("Série divergente na descrição");
  const material = e.materiais.filter(Boolean).join(" / ");
  const sistema =
    texto("darivabim:tipodesistema") || texto("systemname") || texto("sistema");
  if (!material) avisos.push("Material não informado");
  if (!e.tipo || /^(?:tubo|padrão)$/i.test(e.tipo))
    avisos.push("Tipo genérico");
  // Um só comprimento por trecho, nunca somar Qto + cotas + estimativa.
  const medidas = e.campos.filter(
    (c) =>
      c.unidade === "m" &&
      typeof c.valor === "number" &&
      Number.isFinite(c.valor) &&
      c.valor > 0,
  );
  const grupos = [
    medidas.filter(
      (c) =>
        c.conjunto === "Qto_PipeSegmentBaseQuantities" && c.nome === "Length",
    ),
    medidas.filter((c) => /^(?:comprimento|length)$/i.test(c.nome)),
    medidas.filter(
      (c) =>
        c.conjunto === "UFCA_MedidasGeometricas" &&
        c.nome === "Comprimento entre conectores",
    ),
  ];
  const fontesM = grupos.find((g) => g.length) ?? [];
  const campo = fontesM.length === 1 ? fontesM[0] : undefined;
  if (!campo)
    avisos.push(fontesM.length ? "Comprimento ambíguo" : "Sem comprimento");
  const dado: Tubo = {
    e,
    dn,
    interno,
    externo,
    fonte,
    sistema,
    material,
    serie: e.tipo,
    fabricante: texto("manufacturer") || texto("fabricante"),
    modelo: texto("model"),
    comprimento: campo?.valor as number | undefined,
    medicao: campo
      ? campo.conjunto === "UFCA_MedidasGeometricas"
        ? "Entre conectores · estimado"
        : campo.conjunto + " · " + campo.nome
      : "Sem medida única",
    revisar: avisos.join(" · "),
  };
  cache.set(e, dado);
  return dado;
}
export function tubos(itens: Elemento[]) {
  return itens.map(tubo).filter((t) => t !== undefined);
}
export const rotuloDn = (t: Tubo) =>
  t.dn ? `DN ${String(t.dn).replace(".", ",")}` : t.fonte;
export function consultaDn(s: string) {
  const m = s.match(
    /(?:^|\s)dn\s*[:=]?\s*(\d+(?:[.,]\d+)?)(?:\s*mm)?(?=\s|$)/i,
  );
  return {
    dn: m ? Number(m[1].replace(",", ".")) : undefined,
    resto: m ? s.replace(m[0], " ") : s,
  };
}
export function somarTubos(lista: Tubo[]) {
  let mm = 0,
    medidos = 0,
    pendentes = 0;
  for (const t of lista) {
    if (t.comprimento != null) {
      mm += Math.round(t.comprimento * 1e6);
      medidos++;
    }
    if (t.revisar) pendentes++;
  }
  return { metros: medidos ? mm / 1e6 : undefined, medidos, pendentes };
}
export function agruparTubos(lista: Tubo[], pavimento: boolean) {
  const grupos = new Map<string, Tubo[]>();
  for (const t of lista) {
    const k = JSON.stringify([
      pavimento ? t.e.local : null,
      t.e.origem,
      t.sistema,
      t.serie,
      t.material,
      t.modelo,
      t.fabricante,
      t.dn,
      t.interno,
      t.externo,
      t.fonte,
      t.medicao,
      t.revisar,
    ]);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(t);
  }
  return Array.from(grupos, ([chave, lote]) => ({
    chave,
    lote,
    t: lote[0],
    ...somarTubos(lote),
  })).sort(
    (a, b) =>
      (a.t.dn ?? Infinity) - (b.t.dn ?? Infinity) ||
      a.t.serie.localeCompare(b.t.serie, "pt-BR") ||
      a.t.e.local.localeCompare(b.t.e.local, "pt-BR", { numeric: true }),
  );
}
export type ModoLista = "total" | "pavimento" | "trecho";
export type LoteTubos = Omit<ReturnType<typeof agruparTubos>[number], "chave">;
export function lotesTubos(lista: Tubo[], modo: ModoLista): LoteTubos[] {
  return modo === "trecho"
    ? lista.map((t) => ({ t, lote: [t], ...somarTubos([t]) }))
    : agruparTubos(lista, modo === "pavimento");
}
export function linhasTubos(lista: Tubo[], modo: ModoLista, sha: string) {
  return linhasDosLotes(lotesTubos(lista, modo), modo, sha);
}
function linhasDosLotes(lotes: LoteTubos[], modo: ModoLista, sha: string) {
  const cab = [
    "Revisão",
    "Origem",
    "Pavimento atribuído",
    "Sistema",
    "Tipo / série",
    "Material",
    "Modelo",
    "Fabricante",
    "DN de referência",
    "Fonte do DN",
    "Interno (mm)",
    "Externo (mm)",
    "Trechos",
    "Com comprimento",
    "Metros de projeto",
    "Fonte da metragem",
    "Pendências específicas",
    "GlobalId",
    "Etiqueta",
    "Elemento",
  ];
  return [
    cab,
    ...lotes.map(({ t, lote, metros, medidos }) => [
      sha,
      t.e.origem ?? "",
      modo === "total" ? "Todos do recorte" : t.e.local,
      t.sistema,
      t.serie,
      t.material,
      t.modelo,
      t.fabricante,
      t.dn ?? "",
      t.fonte,
      t.interno ?? "",
      t.externo ?? "",
      lote.length,
      medidos,
      metros ?? "",
      t.medicao,
      t.revisar,
      ...(modo === "trecho"
        ? [
            t.e.guid,
            String(t.e.campos.find((c) => c.nome === "Etiqueta")?.valor ?? ""),
            t.e.nome,
          ]
        : ["", "", ""]),
    ]),
  ];
}
export function csvTubos(lista: Tubo[], modo: ModoLista, sha: string) {
  return csvLinhasTubos(lotesTubos(lista, modo), modo, sha);
}
export function csvLinhasTubos(
  lotes: LoteTubos[],
  modo: ModoLista,
  sha: string,
) {
  return (
    "\ufeff" +
    linhasDosLotes(lotes, modo, sha)
      .map((r) =>
        r
          .map((v) =>
            typeof v === "number"
              ? String(v).replace(".", ",")
              : '"' +
                (/^\s*[=+@-]/.test(v) ? "'" : "") +
                v.replaceAll('"', '""') +
                '"',
          )
          .join(";"),
      )
      .join("\r\n")
  );
}
