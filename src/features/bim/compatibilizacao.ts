import { z } from "zod";
import type { ModeloIfc } from "@/features/bim/arquivo-ifc";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const esquemaPar = z
  .object({ base: hash, movel: hash })
  .refine((p) => p.base !== p.movel);
export const esquemaAjuste = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number(),
  giro: z.number(),
  corte: z.number(),
});
export type Ajuste = z.infer<typeof esquemaAjuste>;
export type ParIfc = z.infer<typeof esquemaPar>;

export function nomeCompatibilizacao(par: ParIfc) {
  return `alinhamento-v1-${par.base}-${par.movel}.json`;
}

export function parDaObra(par: ParIfc, modelos: ModeloIfc[]) {
  return (
    par.base !== par.movel &&
    [par.base, par.movel].every((h) => modelos.some((m) => m.hash === h))
  );
}

export function listarPares(objetos: { name: string }[], modelos: ModeloIfc[]) {
  const pares: ParIfc[] = [];
  for (const { name } of objetos) {
    const match = /^alinhamento-v1-([a-f0-9]{64})-([a-f0-9]{64})\.json$/.exec(
      name,
    );
    if (!match) continue;
    const par = { base: match[1], movel: match[2] };
    if (parDaObra(par, modelos)) pares.push(par);
  }
  return pares;
}
