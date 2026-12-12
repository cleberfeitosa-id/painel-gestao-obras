import { IfcImporter, SingleThreadedFragmentsModel } from "@thatopen/fragments";
import { Box3, Vector3 } from "three";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const [arquivo, destino, esperado] = process.argv.slice(2);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
if (destino) {
  const bytes = new Uint8Array(await readFile(arquivo));
  if (sha(bytes) !== esperado) throw Error("Checksum divergente");
  const importer = new IfcImporter();
  importer.wasm = {
    path: fileURLToPath(new URL("../../node_modules/web-ifc/", import.meta.url)),
    absolute: true,
  };
  await writeFile(destino, await importer.process({ bytes }), { flag: "wx" });
}

// A leitura usa exclusivamente o derivado, inclusive na primeira conversao.
const bytes = new Uint8Array(await readFile(destino ?? arquivo));
const modelo = new SingleThreadedFragmentsModel("offline", bytes);
try {
  await modelo.ready;
  const ids = modelo.getItemsIdsWithGeometry();
  const guids = modelo.getGuidsByLocalIds(ids);
  if (!ids.length || guids.some((g) => !g) || new Set(guids).size !== ids.length)
    throw Error("Identidade geometrica invalida");
  const total = new Box3();
  const limites = (box) => [box.min.toArray(), box.max.toArray()];
  const elementos = ids.map((id, i) => {
    const box = new Box3();
    const hash = createHash("sha256");
    const ponto = new Vector3();
    const centro = new Vector3();
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    const ab = new Vector3(), ac = new Vector3();
    let area = 0;
    for (const mesh of modelo.getItemsGeometry([id])[0]) {
      const { positions, indices, transform } = mesh;
      if (!positions?.length || positions.length % 3) throw Error("Malha invalida");
      hash.update(JSON.stringify([positions.length, transform.elements]));
      hash.update(positions);
      if (indices) hash.update(indices);
      for (let j = 0; j < positions.length; j += 3) {
        ponto.fromArray(positions, j).applyMatrix4(transform);
        if (!Number.isFinite(ponto.lengthSq())) throw Error("Coordenada invalida");
        box.expandByPoint(ponto);
      }
      const n = indices?.length ?? positions.length / 3;
      if (n % 3) throw Error("Triangulacao invalida");
      const ler = (v, j) =>
        v.fromArray(positions, 3 * (indices?.[j] ?? j)).applyMatrix4(transform);
      for (let j = 0; j < n; j += 3) {
        ler(a, j);
        ler(b, j + 1);
        ler(c, j + 2);
        const peso = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
        centro.addScaledVector(a.add(b).add(c), peso / 3);
        area += peso;
      }
    }
    if (box.isEmpty() || !Number.isFinite(area) || area <= 0) throw Error("Sem geometria");
    total.union(box);
    return {
      guid: guids[i], bounds: limites(box),
      centroideSuperficie: centro.divideScalar(area).toArray(),
      geometria: hash.digest("hex"),
    };
  });
  console.log(JSON.stringify({
    sha256: sha(bytes), bytes: bytes.length, unidade: "m", referencial: "Fragments",
    bounds: limites(total), quantidade: ids.length, elementos,
  }));
} finally {
  modelo.dispose();
}
