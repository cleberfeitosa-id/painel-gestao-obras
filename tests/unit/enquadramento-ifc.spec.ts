import { expect, test } from "@playwright/test";
import { Box3, Vector3, PerspectiveCamera } from "three";
import {
  ajustarEnquadramento,
  nucleoDaObra,
} from "@/features/bim/enquadramento";
import { gruposPorRede, semEstilo } from "@/features/bim/cores-modelo";
import { orientacoes } from "@/features/bim/vista-modelo";

function peca(x: number, y: number, z: number) {
  return new Box3(new Vector3(x, y, z), new Vector3(x + 1, y + 1, z + 1));
}
const obra = Array.from({ length: 150 }, (_, i) =>
  peca(i % 20, i % 6, Math.floor(i / 20)),
);

test("uma peça distante não desloca o núcleo nem é removida da extensão total", () => {
  const distante = peca(2, 430, -15);
  const tudo = [...obra, distante];
  const perto = nucleoDaObra(tudo);
  expect(perto).toEqual(obra);
  expect(tudo).toHaveLength(151);
  expect(tudo).toContain(distante);
  expect(nucleoDaObra([distante, obra[0]])).toHaveLength(2);
  const duas = [
    ...obra,
    ...obra.map((c) => c.clone().translate(new Vector3(1000, 0, 0))),
  ];
  expect(nucleoDaObra(duas)).toHaveLength(duas.length);
});

test("encaixe preserva todos os cantos em paisagem, celular e nas sete orientações", () => {
  for (const caixas of [obra, [...obra, peca(2, 430, -15)], [peca(0, 0, 0)]])
    for (const proporcao of [0.43, 1.85])
      for (const e of [...Object.values(orientacoes), [0.52, 0.55, 1]]) {
        const cam = new PerspectiveCamera(45, proporcao, 0.05, 10000);
        const vista = ajustarEnquadramento(
          caixas,
          new Vector3(...e),
          cam.fov,
          cam.aspect,
        );
        cam.position.copy(vista.posicao);
        cam.lookAt(vista.alvo);
        cam.updateMatrixWorld();
        let extremo = 0;
        for (const b of caixas)
          for (const a of [b.min, b.max])
            for (const m of [b.min, b.max])
              for (const d of [b.min, b.max]) {
                const v = new Vector3(a.x, m.y, d.z).project(cam);
                extremo = Math.max(extremo, Math.abs(v.x), Math.abs(v.y));
              }
        expect(extremo).toBeGreaterThan(0.87);
        expect(extremo).toBeLessThan(0.901);
      }
});

test("paleta automática só para branco único e opaco; conexões inferidas não classificam outras peças", () => {
  const branco = { r: 255, g: 255, b: 255, a: 255 };
  expect(semEstilo(new Map([[1, branco]]))).toBe(true);
  expect(semEstilo(new Map([[1, { ...branco, b: 12 }]]))).toBe(false);
  expect(semEstilo(new Map([[1, { ...branco, a: 130 }]]))).toBe(false);
  expect(
    semEstilo(
      new Map([
        [1, branco],
        [2, branco],
      ]),
    ),
  ).toBe(false);
  const tubo = {
    id: 1,
    classe: "IfcPipeSegment",
    tipo: "AF_Tubo",
    nome: "Peça",
  };
  expect([
    ...gruposPorRede([
      tubo,
      { ...tubo, id: 2, tipo: "AN_PLUV_Tê", classe: "IfcPipeFitting" },
      { ...tubo, id: 3, tipo: "Tubo" },
      { ...tubo, id: 4, classe: "IfcWall" },
      { ...tubo, id: 5, tipo: "", nome: "Pipe Types:AQ_Tubo" },
    ]),
  ]).toEqual([
    ["AF", [1]],
    ["PLUV", [2]],
    ["AQ", [5]],
  ]);
});
