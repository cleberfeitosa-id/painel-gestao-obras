export const LIMITE_IFC = 500 * 1024 ** 2;
export const PARTE_IFC = 16 * 1024 ** 2;

export async function erroArquivoIfc(arquivo: File) {
  if (!/\.ifc$/i.test(arquivo.name) || arquivo.size > LIMITE_IFC)
    return "Escolha um arquivo .ifc de até 500 MiB.";
  const cabecalho = await arquivo.slice(0, 13).text();
  const fim = await arquivo.slice(-1024).text();
  if (
    cabecalho !== "ISO-10303-21;" ||
    !fim.trimEnd().endsWith("END-ISO-10303-21;")
  )
    return "Arquivo IFC incompleto ou inválido.";
}

export async function hashIfc(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export type ModeloIfc = { nome: string; tamanho: number; hash: string };
