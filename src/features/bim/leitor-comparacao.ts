import { IfcAPI } from "web-ifc";
import { lerMalhas, juntarMalhas } from "@/features/bim/geometria-comparacao";

self.onmessage = async ({ data }: MessageEvent<File>) => {
  const api = new IfcAPI();
  try {
    api.SetWasmPath(self.location.origin + "/ifc-v1/", true);
    await api.Init();
    const malhas = lerMalhas(api, new Uint8Array(await data.arrayBuffer()));
    const dados = juntarMalhas(malhas);
    self.postMessage(dados, {
      transfer: [dados.posicoes.buffer, dados.indices.buffer],
    });
  } catch {
    self.postMessage(null);
  } finally {
    api.Dispose();
  }
};
