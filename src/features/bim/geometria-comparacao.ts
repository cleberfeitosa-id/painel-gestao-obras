import { IfcAPI } from "web-ifc";

export type MalhaIfc = {
  vertices: Float32Array;
  indices: Uint32Array;
  instancias: number[][];
};

// O web-ifc aplica a unidade do projeto e converte Z vertical para Y do Three.
export function lerMalhas(api: IfcAPI, bytes: Uint8Array) {
  const id = api.OpenModel(bytes, { COORDINATE_TO_ORIGIN: false });
  if (id < 0) throw Error("IFC invalido");
  const malhas = new Map<number, MalhaIfc>();
  try {
    api.StreamAllMeshes(
      id,
      ({ geometries }) => {
        for (let i = 0; i < geometries.size(); i++) {
          const { geometryExpressID: chave, flatTransformation } =
            geometries.get(i);
          let malha = malhas.get(chave);
          if (!malha) {
            const g = api.GetGeometry(id, chave);
            try {
              const vertices = api
                .GetVertexArray(g.GetVertexData(), g.GetVertexDataSize())
                .slice();
              const indices = api
                .GetIndexArray(g.GetIndexData(), g.GetIndexDataSize())
                .slice();
              if (!indices.length) continue;
              malha = { vertices, indices, instancias: [] };
              malhas.set(chave, malha);
            } finally {
              g.delete();
            }
          }
          malha.instancias.push(flatTransformation);
        }
      },
      true,
    );
    if (!malhas.size) throw Error("Modelo vazio");
    return [...malhas.values()];
  } finally {
    api.CloseModel(id);
  }
}

// Uma geometria por disciplina para evitar milhares de chamadas de desenho.
export function juntarMalhas(malhas: MalhaIfc[]) {
  let pontos = 0,
    faces = 0;
  for (const m of malhas) {
    pontos += (m.vertices.length / 6) * m.instancias.length;
    faces += m.indices.length * m.instancias.length;
  }
  const posicoes = new Float32Array(pontos * 3);
  const indices = new Uint32Array(faces);
  let p = 0,
    i = 0;
  for (const m of malhas) {
    for (const a of m.instancias) {
      const inicio = p / 3;
      for (let j = 0; j < m.vertices.length; j += 6) {
        const x = m.vertices[j],
          y = m.vertices[j + 1],
          z = m.vertices[j + 2];
        for (let k = 0; k < 3; k++)
          posicoes[p++] = a[k] * x + a[k + 4] * y + a[k + 8] * z + a[k + 12];
      }
      for (const indice of m.indices) indices[i++] = inicio + indice;
    }
  }
  return { posicoes, indices };
}
