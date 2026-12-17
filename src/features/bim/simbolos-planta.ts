import { z } from "zod";
import { transformar, type Matriz } from "@/features/bim/alinhamento";
import type { Elemento } from "@/features/bim/quantitativos";
import type { PontoPdf } from "@/lib/supabase/database.types";

const xy = z.tuple([z.number().min(0).max(2384), z.number().min(0).max(1684)]);
const lote = z.object({
  pontos: z
    .array(
      z.object({
        xy,
        ancora: xy.nullish(),
        linha: z.number().int(),
        qtd: z.number().positive().int(),
        familia: z.string().max(80),
        regra: z.string().max(150),
      }),
    )
    .min(1)
    .max(5000),
});
export type Simbolo = {
  pdf: PontoPdf;
  ancora: PontoPdf;
  familia: string;
  qtd: number;
  regra: string;
  linha: number;
};

// HVU-4 usa pontos de pagina a partir do canto inferior esquerdo, antes dos recortes.
export function lerSimbolos(
  json: unknown,
  hash: string,
  pagina: number,
  vista: number[],
  rotacao: number,
  modelo: string,
): Simbolo[] {
  const base = z
    .object({
      versao: z.literal("HVU-4"),
      modelo: z.object({ revisao: z.literal(modelo) }),
      vistas: z
        .array(z.object({ pdf: z.string(), pagina: z.number() }).passthrough())
        .max(100),
    })
    .parse(json);
  const folhas = base.vistas.filter(
    (v) => v.pdf === hash && v.pagina === pagina,
  );
  if (folhas.length !== 1 || rotacao !== 0 || vista.join() !== "0,0,2384,1684")
    throw Error(
      "O lote não corresponde à revisão, à página ou ao formato do PDF.",
    );
  const converter = ([x, y]: number[]) => ({ x, y });
  return lote.parse(folhas[0]).pontos.map(({ xy, ancora, ...p }) => ({
    ...p,
    pdf: converter(xy),
    ancora: converter(ancora ?? xy),
  }));
}

export function familiaEletrica(e: Elemento) {
  if (/^IfcLightFixture$/i.test(e.classe)) return "Iluminação";
  if (/^IfcElectricDistributionBoard$/i.test(e.classe)) return "Quadros";
  if (!/^Ifc(Outlet|SwitchingDevice|JunctionBox)$/i.test(e.classe)) return;
  const texto = [
    e.nome,
    e.tipo,
    ...e.campos
      .filter((c) => /descri|tipo de ponto/i.test(c.nome))
      .map((c) => c.valor),
  ].join(" ");
  if (/tomada/i.test(texto) || /^IfcOutlet$/i.test(e.classe)) return "Tomadas";
  if (/interruptor/i.test(texto) || /^IfcSwitchingDevice$/i.test(e.classe))
    return "Interruptores";
}

export type ObjetoPlano = { item: Elemento; centro: PontoPdf; familia: string };
export type Parecer = { estado: string; distancia?: number; item?: Elemento };
export function compararSimbolos(
  simbolos: Simbolo[],
  objetos: ObjetoPlano[],
  m: Matriz,
): Parecer[] {
  const ids = new Map<string, number>();
  for (const { item: e } of objetos)
    ids.set(e.guid, (ids.get(e.guid) ?? 0) + 1);
  const grade = new Map<string, ObjetoPlano[]>();
  const celula = (x: number) => Math.floor(x / 0.3);
  for (const o of objetos) {
    const { x, y } = o.centro;
    const k = [o.familia, celula(x), celula(y)].join("/");
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k)!.push(o);
  }
  type Par = { s: Simbolo; item: Elemento; d: number };
  const volta = new Map<Elemento, Par[]>();
  const listas = simbolos.map((s) => {
    const { x, y } = transformar(m, { ...s.ancora, z: 0 });
    const limite = ["Tomadas", "Interruptores"].includes(s.familia)
      ? 0.3
      : 0.18;
    const pares: Par[] = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const lista = grade.get(
          [s.familia, celula(x) + i, celula(y) + j].join("/"),
        );
        for (const { centro, item } of lista ?? []) {
          const d = Math.hypot(centro.x - x, centro.y - y);
          if (d > limite) continue;
          const par = { s, item, d };
          pares.push(par);
          if (!volta.has(item)) volta.set(item, []);
          volta.get(item)!.push(par);
        }
      }
    return pares.sort((a, b) => a.d - b.d);
  });
  for (const lista of volta.values()) lista.sort((a, b) => a.d - b.d);
  return listas.map((lista, i) => {
    const p = lista[0];
    if (!p)
      return {
        estado:
          simbolos[i].familia === "Infraestrutura"
            ? "Fora do escopo"
            : "Sem candidato",
      };
    const { item, d } = p;
    const inverso = volta.get(item)!;
    if (!item.guid || item.colide || ids.get(item.guid) !== 1)
      return { estado: "GUID ambíguo" };
    if (
      inverso[0] !== p ||
      Math.min(lista[1]?.d ?? Infinity, inverso[1]?.d ?? Infinity) - d < 0.045
    )
      return { estado: "Disputa" };
    const multiplo =
      p.s.qtd !== 1 ||
      /\b[2-9]\s*tomadas/i.test(item.nome) ||
      item.campos.filter((c) => c.nome === "Tipo de ponto").length > 1;
    return {
      estado: multiplo ? "Rever conjunto" : "Conferir",
      distancia: d,
      item,
    };
  });
}
