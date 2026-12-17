// node tests/integration/conversao-ifc.mjs [arquivo.ifc ...]
// Isola a conversao em Fragments. Nao inclui rede, inventario ou renderizacao.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { IfcImporter } from "@thatopen/fragments";

const arquivos = process.argv.slice(2);
if (!arquivos.length)
  arquivos.push(
    "tests/fixtures/bim/paredes.ifc",
    "public/ifc-v1/exemplo-quadro.ifc",
  );

for (const arquivo of arquivos) {
  const bytes = new Uint8Array(await readFile(arquivo));
  let referencia;
  for (const parseOnce of [false, true]) {
    const conversor = new IfcImporter();
    conversor.parseOnce = parseOnce;
    conversor.wasm = {
      path: fileURLToPath(
        new URL("../../node_modules/web-ifc/", import.meta.url),
      ),
      absolute: true,
    };
    const inicio = performance.now();
    // O id do modelo e aleatorio quando omitido. Fixa-lo permite comparar byte a byte.
    const dados = await conversor.process({ bytes, id: "comparacao-local" });
    const ms = Math.round(performance.now() - inicio);
    if (referencia)
      assert.ok(Buffer.from(dados).equals(referencia), "Fragments divergentes");
    else referencia = Buffer.from(dados);
    console.log({
      parseOnce,
      origem: bytes.length,
      fragments: dados.length,
      ms,
    });
  }
}
