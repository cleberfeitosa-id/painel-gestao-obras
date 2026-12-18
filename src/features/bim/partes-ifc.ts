import { z } from "zod";
import {
  LIMITE_IFC,
  PARTE_IFC,
  type ModeloIfc,
} from "@/features/bim/arquivo-ifc";

export const esquemaModelo = z.object({
  nome: z
    .string()
    .max(180)
    .regex(/^[^/\\\p{Cc}]+\.ifc$/iu),
  tamanho: z.number().int().positive().max(LIMITE_IFC),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
});

// A chave deterministica permite retomar um envio sem sobrescrever partes.
export function prefixoModelo(m: ModeloIfc) {
  return [m.hash, m.tamanho, Buffer.from(m.nome).toString("base64url")].join(
    ".",
  );
}

export function partesModelo(m: ModeloIfc) {
  const prefixo = prefixoModelo(m);
  return Array.from({ length: Math.ceil(m.tamanho / PARTE_IFC) }, (_, i) => ({
    nome: prefixo + "." + i,
    tamanho: Math.min(PARTE_IFC, m.tamanho - i * PARTE_IFC),
  }));
}

type Objeto = {
  name: string;
  metadata: { size?: number } | null;
  created_at: string | null;
};

export function modelosCompletos(objetos: Objeto[]) {
  const indice = new Map(objetos.map((o) => [o.name, o.metadata?.size]));
  const modelos = [];
  for (const objeto of objetos) {
    if (!objeto.created_at || !objeto.name.endsWith(".0")) continue;
    const [hash, tamanho, nome] = objeto.name.split(".");
    if (!nome) continue;
    const resultado = esquemaModelo.safeParse({
      hash,
      tamanho: Number(tamanho),
      nome: Buffer.from(nome, "base64url").toString(),
    });
    if (!resultado.success) continue;
    const partes = partesModelo(resultado.data);
    if (
      partes[0].nome === objeto.name &&
      partes.every((p) => indice.get(p.nome) === p.tamanho)
    )
      modelos.push({ ...resultado.data, criado: objeto.created_at });
  }
  return modelos.sort((a, b) => b.criado.localeCompare(a.criado));
}

// Marcadores no diretorio privado da obra. Nenhuma parte do IFC e apagada.
export function catalogoModelos(
  objetos: (Objeto & { updated_at?: string | null })[],
) {
  const marcadores = new Map(
    objetos.map((o) => [o.name, o.updated_at ?? o.created_at]),
  );
  const lista = modelosCompletos(objetos);
  const ativos = lista.filter(
    (m) => !marcadores.has("desvinculado." + prefixoModelo(m)),
  );
  const preferidos = ativos
    .flatMap((m) => {
      const data = marcadores.get("padrao." + prefixoModelo(m));
      return data ? [{ m, data }] : [];
    })
    .sort((a, b) => b.data.localeCompare(a.data));
  const primeiro = preferidos[0]?.m;
  return {
    modelos: primeiro
      ? [primeiro, ...ativos.filter((m) => m !== primeiro)]
      : ativos,
    desvinculados: lista.filter((m) => !ativos.includes(m)),
  };
}
