import { empacotarIfc } from "@/features/bim/derivado-ifc";
import { IfcAPI } from "web-ifc";
import { IfcImporter } from "@thatopen/fragments";
import { lerModelo, type MetadadosIfc } from "@/features/bim/quantitativos";

self.onmessage = async ({
  data: bytes,
}: MessageEvent<Uint8Array<ArrayBuffer>>) => {
  try {
    self.postMessage({ etapa: "Lendo elementos e quantitativos…" });
    const api = new IfcAPI();
    api.SetWasmPath(self.location.origin + "/ifc-v1/", true);
    await api.Init();
    const modelo = api.OpenModel(bytes);
    let meta: MetadadosIfc | undefined;
    const itens = lerModelo(api, modelo, (v) => {
      meta = v;
    });
    api.CloseModel(modelo);
    api.Dispose();
    if (!meta) throw Error("Inventario indisponivel");
    self.postMessage({ etapa: "Convertendo geometria…" });
    const conversor = new IfcImporter();
    // Reutiliza o modelo web-ifc da geometria ao ler as propriedades.
    conversor.parseOnce = true;
    conversor.wasm = {
      path: self.location.origin + "/ifc-v1/",
      absolute: true,
    };
    // Fragments usa zlib. Evitar a compressao JS de centenas de MB no worker.
    const nativo = typeof CompressionStream !== "undefined";
    const bruto = await conversor.process({ bytes, raw: nativo });
    const dados = nativo
      ? new Uint8Array(
          await new Response(
            new Response(bruto as Uint8Array<ArrayBuffer>).body!.pipeThrough(
              new CompressionStream("deflate"),
            ),
          ).arrayBuffer(),
        )
      : new Uint8Array(bruto);
    let pacote: ArrayBuffer | undefined;
    try {
      pacote = empacotarIfc({ dados, itens, meta });
    } catch {
      // O cache e opcional para modelos muito grandes.
    }
    if (pacote) self.postMessage({ pacote }, { transfer: [pacote] });
    else self.postMessage({ itens, dados, meta }, { transfer: [dados.buffer] });
  } catch {
    self.postMessage({ erro: true });
  }
};
