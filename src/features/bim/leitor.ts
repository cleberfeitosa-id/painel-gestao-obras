import { IfcAPI } from "web-ifc";
import { IfcImporter } from "@thatopen/fragments";
import { lerModelo } from "@/features/bim/quantitativos";

self.onmessage = async ({
  data: bytes,
}: MessageEvent<Uint8Array<ArrayBuffer>>) => {
  try {
    const api = new IfcAPI();
    api.SetWasmPath(self.location.origin + "/ifc-v1/", true);
    await api.Init();
    const modelo = api.OpenModel(bytes);
    const itens = lerModelo(api, modelo);
    api.CloseModel(modelo);
    api.Dispose();
    const conversor = new IfcImporter();
    conversor.wasm = { path: self.location.origin + "/ifc-v1/", absolute: true };
    const dados = new Uint8Array(await conversor.process({ bytes }));
    self.postMessage({ itens, dados }, { transfer: [dados.buffer] });
  } catch {
    self.postMessage({ erro: true });
  }
};
