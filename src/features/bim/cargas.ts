import type { Perfil } from "@/features/bim/eletrica";
import { campo, calcularCarga } from "@/features/bim/quadro";
export type Distancia = {
  m: number;
  destino: string;
  trechos: string[];
  parcial: boolean;
};
export type Protecao = {
  protecao?: string;
  curva?: string;
  ruptura?: string;
};
export type Ajuste = Protecao & {
  barras?: string[];
  fase?: string;
  cabo?: string;
  secao?: string;
  veias?: string;
  metros?: string;
  u?: string;
  fp?: string;
  iz?: string;
  revisto?: boolean;
  rota?: Distancia;
  r?: string;
  x?: string;
};
export type Revisao = Record<string, Ajuste>;
export const paleta: Record<string, string> = {
  R: "Branco",
  S: "Preto",
  T: "Vermelho",
  N: "Azul",
  Retorno: "Amarelo",
};
export const tipos = [
  "Cobre flexível multifilar · PVC simples",
  "Cobre flexível · XLPE",
  "PP multivias",
];
// Schneider Electric, Electrical Installation Guide, fig. G38 (cobre, 60 Hz).
export function impedancia(a: Ajuste) {
  const cabo = a.cabo ?? tipos[0];
  const secao = Number(a.secao);
  const rho = cabo === tipos[0] ? 22.21 : cabo === tipos[1] ? 23.69 : undefined;
  const estimar = rho !== undefined && Number.isFinite(secao) && secao > 0;
  const r = a.r ?? (estimar ? String(+(rho / secao).toPrecision(6)) : "");
  const x = a.x ?? (estimar ? "0.096" : "");
  const z =
    +r > 0 && x !== "" && +x >= 0 && Number.isFinite(Math.hypot(+r, +x))
      ? Math.hypot(+r, +x)
      : undefined;
  return { cabo, r, x, z };
}

export const chave = (id: number, c: string) => JSON.stringify([id, c]);
export function cargas(q: Perfil, ps: Perfil[], rev: Revisao) {
  const grupos = new Map<string, Perfil[]>();
  for (const p of ps)
    if (p.e.origem === q.e.origem)
      for (const c of p.circuitos.values())
        if (c.quadro === q.nome) {
          if (!grupos.has(c.nome)) grupos.set(c.nome, []);
          grupos.get(c.nome)!.push(p);
        }
  const tensao = campo(q, "Tensão").match(
    /(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/,
  );
  let mono = 0;
  return Array.from(grupos)
    .sort(([a], [b]) => a.localeCompare(b, "pt-BR", { numeric: true }))
    .map(([nome, pontos]) => {
      const id = chave(q.e.exp, nome),
        a = rev[id] ?? {};
      const medidos = pontos.filter(
        (p) => p.circuitos.size === 1 && p.watts !== undefined,
      );
      const w = medidos.reduce((s, p) => s + p.watts!, 0);
      const fatores = new Set(
        medidos.map(
          (p) =>
            Number(
              p.e.campos.find(
                (c) =>
                  c.conjunto === "AltoQi_Builder-Ponto1" &&
                  c.nome === "Fator de potência (%)",
              )?.valor,
            ) / 100,
        ),
      );
      const fpBase = fatores.size === 1 ? Array.from(fatores)[0] : undefined;
      const sugestao = /trifás|3f\b/i.test(nome)
        ? "RST"
        : /bifás|2f\b/i.test(nome)
          ? "?"
          : /3F/i.test(campo(q, "Esquema"))
            ? "RST"[mono++ % 3]
            : "?";
      const fase = a.fase ?? sugestao;
      const tri = fase === "RST";
      const u = a.u ?? tensao?.[tri ? 1 : 2]?.replace(",", ".") ?? "";
      const fp = a.fp ?? (fpBase && fpBase <= 1 ? String(fpBase) : "");
      const metros = a.metros ?? (a.rota ? String(+a.rota.m.toFixed(2)) : "");
      const { cabo, r, x, z } = impedancia(a);
      const calc =
        fase === "?"
          ? undefined
          : calcularCarga(
              w,
              +u,
              +fp,
              tri,
              +metros,
              Number(r),
              x ? Number(x) : NaN,
            );
      return {
        nome,
        id,
        a,
        w,
        parcial: medidos.length !== pontos.length,
        fp,
        u,
        fase,
        metros,
        calc,
        cabo,
        r,
        x,
        z,
        cor: tri ? "Branco / Preto / Vermelho" : (paleta[fase] ?? "A conferir"),
      };
    });
}
export type Linha = ReturnType<typeof cargas>[number];
export function totais(ls: Linha[]) {
  return ["R", "S", "T"].map((f) =>
    ls.reduce(
      (t, l) => t + (l.fase === f ? l.w : l.fase === "RST" ? l.w / 3 : 0),
      0,
    ),
  );
}
export function funcao(cor: string) {
  const s = cor.toLowerCase();
  return s === "azul claro"
    ? "N"
    : s === "verde-amarelo" || s === "verde"
      ? "PE"
      : Object.keys(paleta).find((k) => paleta[k].toLowerCase() === s);
}
export function possiveis(
  cor: string,
  nomes: string[],
  fases: Record<string, string>,
) {
  const f = funcao(cor);
  if (!f) return [];
  return nomes.filter(
    (n) => f.length > 1 || f === "N" || fases[n]?.includes(f),
  );
}
