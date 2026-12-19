import type { Campo, Elemento, MetadadosIfc } from "@/features/bim/quantitativos";

export type LeituraIfc = {
  dados: Uint8Array<ArrayBuffer>;
  itens: Elemento[];
  meta: MetadadosIfc;
};

export type EntradaIfc = {
  name: string;
  segredo?: string;
} & (
  | { original: File; hash?: string; bytes?: ArrayBuffer }
  | { derivado: LeituraIfc; hash: string }
);

export const LIMITE_PEQUENO = 40 * 1024 ** 2;
export const LIMITE_DERIVADO = 208 * 1024 ** 2;

// lerModelo reaproveita os campos de um mesmo tipo. Nao repetir as fichas
// de catalogo e os textos de fabricante para cada instancia no JSON.
function inventario(itens: Elemento[], meta: MetadadosIfc) {
  const indice = new Map<Campo, number>();
  const campos: Campo[] = [];
  function indexar(campo: Campo) {
    const existente = indice.get(campo);
    if (existente !== undefined) return existente;
    const id = campos.length;
    indice.set(campo, id);
    campos.push(campo);
    return id;
  }
  const lista = itens.map((e) => ({ ...e, campos: e.campos?.map(indexar) }));
  return JSON.stringify({ itens: lista, meta, campos });
}

// Serializar no worker antes de atribuir os IDs temporarios do renderizador.
// Formato: tamanho dos Fragments (uint32), Fragments, inventario em UTF-8.
export function empacotarIfc({ dados, itens, meta }: LeituraIfc) {
  if (!dados.length || dados.length >= LIMITE_DERIVADO) return;
  const texto = inventario(itens, meta);
  if (texto.length + dados.length + 4 > LIMITE_DERIVADO) return;
  const json = new TextEncoder().encode(texto);
  const tamanho = 4 + dados.length + json.length;
  if (tamanho > LIMITE_DERIVADO) return;
  const pacote = new Uint8Array(tamanho);
  new DataView(pacote.buffer).setUint32(0, dados.length);
  pacote.set(dados, 4);
  pacote.set(json, 4 + dados.length);
  return pacote.buffer;
}

export function desempacotarIfc(pacote: ArrayBuffer): LeituraIfc {
  if (pacote.byteLength > LIMITE_DERIVADO || pacote.byteLength <= 4)
    throw Error("Pacote IFC invalido");
  const tamanho = new DataView(pacote).getUint32(0);
  if (!tamanho || tamanho + 4 >= pacote.byteLength)
    throw Error("Fragments invalidos");
  const { itens, meta, campos } = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(
      new Uint8Array(pacote, 4 + tamanho),
    ),
  );
  if (
    !Array.isArray(itens) ||
    !Array.isArray(meta?.representados) ||
    !Array.isArray(campos)
  )
    throw Error("Inventario IFC invalido");
  for (const item of itens) {
    if (!item.campos) continue;
    item.campos = item.campos.map((id: number) => {
      if (!Number.isInteger(id) || !campos[id])
        throw Error("Campo IFC invalido");
      return campos[id];
    });
  }
  // O motor pode transferir o buffer. Nao desvincular a copia do cache.
  return { itens, meta, dados: new Uint8Array(pacote.slice(4, 4 + tamanho)) };
}
