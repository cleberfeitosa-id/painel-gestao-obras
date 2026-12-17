import {
  hashIfc,
  LIMITE_IFC,
  PARTE_IFC,
  type ModeloIfc,
} from "@/features/bim/arquivo-ifc";

// O limite vale para a transferencia inteira, inclusive ao comparar disciplinas.
const CONCORRENCIA = 3;

export async function baixarModeloIfc(
  modelo: ModeloIfc,
  urls: string[],
  sinal: AbortSignal,
  progresso: (concluidas: number, total: number) => void,
  obter: typeof fetch = fetch,
) {
  sinal.throwIfAborted();
  if (
    modelo.tamanho <= 0 ||
    modelo.tamanho > LIMITE_IFC ||
    urls.length !== Math.ceil(modelo.tamanho / PARTE_IFC) ||
    urls.some((url) => !url)
  )
    throw Error("Partes IFC incompletas");

  const controle = new AbortController();
  const cancelar = () => controle.abort();
  sinal.addEventListener("abort", cancelar, { once: true });
  const { signal } = controle;
  const partes = new Array<Blob>(urls.length);
  let proxima = 0;
  let prontas = 0;
  async function baixarParte() {
    while (proxima < urls.length) {
      signal.throwIfAborted();
      const i = proxima++;
      const resposta = await obter(urls[i], {
        signal,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!resposta.ok) throw Error("Falha ao baixar parte IFC");
      const parte = await resposta.blob();
      signal.throwIfAborted();
      if (parte.size !== Math.min(PARTE_IFC, modelo.tamanho - i * PARTE_IFC))
        throw Error("Tamanho incorreto da parte IFC");
      partes[i] = parte;
      progresso(++prontas, urls.length);
    }
  }
  try {
    progresso(0, urls.length);
    await Promise.all(
      Array.from({ length: Math.min(CONCORRENCIA, urls.length) }, baixarParte),
    );
    signal.throwIfAborted();
    const original = new File(partes, modelo.nome);
    const bytes = await original.arrayBuffer();
    signal.throwIfAborted();
    const hash = await hashIfc(bytes);
    signal.throwIfAborted();
    if (hash !== modelo.hash) throw Error("Integridade do IFC");
    // O visualizador pode transferir este mesmo buffer ao worker.
    return { original, bytes, hash };
  } finally {
    cancelar();
    sinal.removeEventListener("abort", cancelar);
  }
}
