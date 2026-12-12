import { IfcAPI } from "web-ifc";
import { IfcImporter } from "@thatopen/fragments";
import { lerModelo, type MetadadosIfc } from "@/features/bim/quantitativos";

self.onmessage = async ({
  data: bytes,
}: MessageEvent<Uint8Array<ArrayBuffer>>) => {
  try {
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
    const conversor = new IfcImporter();
    conversor.wasm = {
      path: self.location.origin + "/ifc-v1/",
      absolute: true,
    };
    const dados = new Uint8Array(await conversor.process({ bytes }));
    self.postMessage({ itens, dados, meta }, { transfer: [dados.buffer] });
  } catch {
    self.postMessage({ erro: true });
  }
};
