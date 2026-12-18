import type { Database } from "@/lib/supabase/database.types";
import type { Escolhida } from "@/features/bim/selecao-integrada";

export type Candidata = Pick<
  Database["public"]["Tables"]["tarefas"]["Row"],
  | "id"
  | "atualizado_em"
  | "titulo"
  | "status"
  | "aprovacao"
  | "pagina"
  | "planta_id"
  | "ponto_x"
  | "ponto_y"
>;
export type PosicaoTarefa = {
  planta: string;
  pagina: number;
  x: number;
  y: number;
};
export function sugerirTarefas(
  tarefas: Candidata[],
  posicoes: PosicaoTarefa[],
  nome: string,
) {
  const palavras = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .split(/[^a-z0-9]+/)
      .filter(
        (p) =>
          p.length >= 4 &&
          !["para", "tipo", "obra", "ponto", "instalacao"].includes(p),
      );
  const termos = new Set(palavras(nome));
  const posicao = (t: Candidata) =>
    t.planta_id && t.pagina != null && t.ponto_x != null && t.ponto_y != null
      ? [t.planta_id, t.pagina, t.ponto_x, t.ponto_y].join(":")
      : undefined;
  const porPonto = new Map<string, number>();
  for (const t of tarefas) {
    const chave = posicao(t);
    if (chave) porPonto.set(chave, (porPonto.get(chave) ?? 0) + 1);
  }
  const lista = tarefas.map((t) => {
    let distancia = Infinity;
    if (t.ponto_x != null && t.ponto_y != null)
      for (const p of posicoes) {
        if (p.planta === t.planta_id && p.pagina === t.pagina)
          distancia = Math.min(
            distancia,
            Math.hypot(t.ponto_x - p.x, t.ponto_y - p.y),
          );
      }
    return {
      t,
      distancia,
      noPonto: porPonto.get(posicao(t) ?? "") ?? 0,
      afinidade: new Set(palavras(t.titulo).filter((p) => termos.has(p))).size,
    };
  });
  return lista.sort(
    (a, b) =>
      a.distancia - b.distancia ||
      b.afinidade - a.afinidade ||
      a.t.titulo.localeCompare(b.t.titulo, "pt-BR"),
  );
}
export type ProducaoPeca = {
  guid: string;
  servico: string;
  quantidade: number;
  unidade: string;
};
export function producaoUnica(pecas: string[], parcelas: ProducaoPeca[]) {
  const mapa = new Map<string, ProducaoPeca>();
  const ambiguas = new Set<string>();
  for (const p of parcelas) {
    const chave = p.servico + "/" + p.guid;
    if (mapa.has(chave)) ambiguas.add(chave);
    mapa.set(chave, p);
  }
  for (const guid of pecas)
    if (!mapa.has("elemento/" + guid))
      mapa.set("elemento/" + guid, {
        guid,
        servico: "elemento",
        quantidade: 1,
        unidade: "UN",
      });
  for (const k of ambiguas) mapa.delete(k);
  return { registros: [...mapa.values()], ambiguas: ambiguas.size };
}
export type MapaPlanta = {
  hash: string;
  pagina: number;
  planta: string;
  converter: (x: number, y: number) => { x: number; y: number };
};
export function pontosDaSelecao(
  grupo: Escolhida[],
  folha?: MapaPlanta,
): PosicaoTarefa[] {
  if (!folha) return [];
  return grupo.flatMap(({ pdf }) =>
    pdf?.hash === folha.hash && pdf.pagina === folha.pagina
      ? [
          {
            planta: folha.planta,
            pagina: folha.pagina,
            ...folha.converter(pdf.x, pdf.y),
          },
        ]
      : [],
  );
}
