import { z } from "zod";
import type { Campo, Elemento } from "@/features/bim/quantitativos";
export type Servico = "elemento" | "caixa42" | "reboco" | `campo:${string}`;

export function chaveCampo(c: Campo): Servico | undefined {
  if (typeof c.valor !== "number" || !Number.isFinite(c.valor) || !c.unidade)
    return;
  return `campo:${JSON.stringify([c.conjunto, c.nome, c.unidade])}`;
}
export function medidas(itens: Elemento[]) {
  const mapa = new Map<Servico, Campo>();
  for (const e of itens)
    for (const c of e.campos) {
      const chave = chaveCampo(c);
      if (chave) mapa.set(chave, c);
    }
  return mapa;
}

const esquema = z
  .object({
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    registros: z
      .array(
        z
          .object({
            guid: z.string().regex(/^[0-3][a-zA-Z0-9_$]{21}$/),
            servico: z.union([
              z.enum(["elemento", "caixa42", "reboco"]),
              z.templateLiteral(["campo:", z.string()]),
            ]),
            quantidade: z.number().nonnegative(),
            aprovado: z.boolean(),
          })
          .strict(),
      )
      .max(100000),
  })
  .strict();

export function conferirExecucao(
  json: unknown,
  sha: string,
  itens: Elemento[],
) {
  const entrada = esquema.safeParse(json);
  if (!entrada.success)
    throw Error("Formato inválido. Use o modelo JSON desta revisão.");
  if (entrada.data.sha256 !== sha)
    throw Error("O arquivo pertence a outra revisão.");
  const porGuid = new Map(itens.map((e) => [e.guid, e]));
  const vistos = new Set<string>(),
    valores = new Map<string, number>();
  for (const r of entrada.data.registros) {
    const e = porGuid.get(r.guid);
    const chave = r.servico + "/" + r.guid;
    if (!e || e.colide || vistos.has(chave))
      throw Error("GUID ausente, ambíguo ou repetido no serviço.");
    vistos.add(chave);
    if (
      (r.servico === "elemento" && ![0, 1].includes(r.quantidade)) ||
      (r.servico === "caixa42" &&
        (!e.caixas.length || !Number.isInteger(r.quantidade))) ||
      (r.servico === "reboco" && !e.faces) ||
      (r.servico.startsWith("campo:") && previsto(e, r.servico) === undefined)
    )
      throw Error("Quantidade ou serviço incompatível com o elemento.");
    if (r.aprovado) valores.set(chave, r.quantidade);
  }
  return valores;
}
export function previsto(e: Elemento, s: Servico) {
  if (s === "elemento") return 1;
  if (s === "caixa42")
    return e.caixas.length
      ? e.caixas.reduce((a, c) => a + Number(c.valor), 0)
      : undefined;
  if (s !== "reboco") {
    const campos = e.campos.filter((c) => chaveCampo(c) === s);
    return campos.length === 1 ? Number(campos[0].valor) : undefined;
  }
  return !e.faces || e.area === undefined ? undefined : e.faces * e.area;
}
export function resumo(
  itens: Elemento[],
  s: Servico,
  valores: Map<string, number>,
) {
  let total = 0,
    medidos = 0,
    executado = 0,
    informados = 0;
  for (const e of itens) {
    const q = previsto(e, s);
    if (q !== undefined) {
      total += q;
      medidos++;
    }
    const v = valores.get(s + "/" + e.guid);
    if (v !== undefined) {
      executado += v;
      informados++;
    }
  }
  return { total, medidos, executado, informados };
}

export type EstatisticaCampo = {
  campo: Campo;
  total: number;
  medidos: number;
  repetidos: number;
  minimo?: number;
  maximo?: number;
};

export function somasDaSelecao(itens: Elemento[]) {
  const somas = new Map<Servico, EstatisticaCampo>();
  for (const e of itens) {
    const unicos = new Map<Servico, number | undefined>();
    for (const campo of e.campos) {
      const id = chaveCampo(campo);
      if (!id) continue;
      if (!somas.has(id))
        somas.set(id, { campo, total: 0, medidos: 0, repetidos: 0 });
      unicos.set(id, unicos.has(id) ? undefined : Number(campo.valor));
    }
    for (const [id, valor] of unicos) {
      const soma = somas.get(id)!;
      if (valor === undefined) {
        soma.repetidos++;
        continue;
      }
      soma.minimo = Math.min(soma.minimo ?? valor, valor);
      soma.maximo = Math.max(soma.maximo ?? valor, valor);
      soma.total += valor;
      soma.medidos++;
    }
  }
  return somas;
}
