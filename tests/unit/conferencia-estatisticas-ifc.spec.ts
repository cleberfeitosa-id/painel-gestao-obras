import { expect, test } from "@playwright/test";
import { conferirAlinhamento } from "@/features/bim/alinhamento";
import {
  aditiva,
  distribuicaoIfc,
  etiquetaPeca,
  medidasOrdenadas,
} from "@/features/bim/estatisticas-ifc";
import { chaveCampo, somasDaSelecao } from "@/features/bim/execucao";
import type { Campo, Elemento } from "@/features/bim/quantitativos";

const par = (x: number, y: number) => ({
  pdf: { x: x * 20, y: y * 20 },
  ifc: { x, y, z: 0 },
});
const ajuste = [par(0, 0), par(12, 0), par(0, 12)];

test("explica o bloqueio do quarto par e aceita corrigir so o IFC sem mudar o ajuste", () => {
  const controle = par(12, 12);
  const erro = conferirAlinhamento([
    ...ajuste,
    { ...controle, ifc: par(15.5, 12).ifc },
  ]);
  expect(erro.controle).toBeCloseTo(3.5);
  expect(erro.valido).toBe(false);
  expect(erro.bloqueios).toEqual([expect.stringContaining("par 4")]);
  const certo = conferirAlinhamento([...ajuste, controle]);
  expect(certo.valido).toBe(true);
  expect(certo.bloqueios).toEqual([]);
  expect(certo.pdfParaIfc).toEqual(erro.pdfParaIfc);
});

test("distingue controle ausente, ajuste em linha, pontos proximos e duplicidade em cada vista", () => {
  expect(conferirAlinhamento(ajuste).bloqueios.join()).toContain(
    "Falta o par de controle",
  );
  const linha = conferirAlinhamento([
    par(0, 0),
    par(1, 0),
    par(1.4, 0),
    par(0, 6),
  ]);
  expect(linha.bloqueios.join()).toContain("em linha");
  expect(linha.bloqueios.join()).toContain("2 m");
  expect(linha.valido).toBe(false);
  expect(() =>
    conferirAlinhamento([...ajuste, { ...par(12, 12), pdf: ajuste[1].pdf }]),
  ).toThrow(/2 e 4 coincidem no PDF/);
  expect(() =>
    conferirAlinhamento([...ajuste, { ...par(12, 12), ifc: ajuste[0].ifc }]),
  ).toThrow(/1 e 4 coincidem no IFC/);
});

const volume: Campo = {
  conjunto: "Qto_FootingBaseQuantities",
  nome: "NetVolume",
  valor: 1.5,
  unidade: "m³",
};
const largura: Campo = { ...volume, nome: "Width", valor: 1, unidade: "m" };
function sapata(i: number): Elemento {
  const n = (i % 3) + 1;
  return {
    exp: i + 1,
    guid: String(i).padStart(22, "0"),
    nome: `Sapata ${i + 1}`,
    classe: "IfcFooting",
    tipo: `Tipo ${n}`,
    local: "Térreo",
    campos: [
      { ...volume, nome: "GrossVolume", valor: 2 * n },
      { ...volume, valor: 1.5 * n },
      { ...largura, valor: n },
    ],
    caixas: [],
    materiais: ["C30", "C30"],
    faces: 0,
    colide: false,
  };
}

test("53 fundacoes e sua selecao usam valores reais sem misturar volume bruto, liquido ou larguras", () => {
  const todas = Array.from({ length: 53 }, (_, i) => sapata(i));
  const [[id, v]] = medidasOrdenadas(todas);
  expect(id).toBe(chaveCampo(volume));
  expect(v).toMatchObject({
    medidos: 53,
    total: 157.5,
    minimo: 1.5,
    maximo: 4.5,
  });
  const grupo = [todas[0], todas[14]];
  const soma = somasDaSelecao(grupo);
  expect(soma.get(id)).toMatchObject({
    medidos: 2,
    total: 6,
    minimo: 1.5,
    maximo: 4.5,
  });
  expect(soma.get(chaveCampo(largura)!)).toMatchObject({
    medidos: 2,
    minimo: 1,
    maximo: 3,
  });
  expect(aditiva(volume)).toBe(true);
  expect(aditiva(largura)).toBe(false);
  expect(distribuicaoIfc(todas, "tipo", id)).toEqual([
    ["Tipo 1", { quantidade: 18, medidos: 18, soma: 27 }],
    ["Tipo 2", { quantidade: 18, medidos: 18, soma: 54 }],
    ["Tipo 3", { quantidade: 17, medidos: 17, soma: 76.5 }],
  ]);
  expect(distribuicaoIfc(grupo, "material", id)).toEqual([
    ["C30", { quantidade: 2, medidos: 0, soma: 0 }],
  ]);
  expect(medidasOrdenadas([])).toEqual([]);
});

test("nao troca ausencias por zero nem agrega propriedades repetidas ou de unidade ou origem diferente", () => {
  const [a, b, c, d] = [0, 1, 2, 3].map(sapata);
  b.campos = [volume, volume];
  c.campos = [
    { ...volume, conjunto: "Outro" },
    { ...volume, unidade: "L" },
    { ...volume, valor: NaN },
  ];
  d.campos = [{ ...volume, valor: 0 }];
  const id = chaveCampo(volume)!;
  const soma = somasDaSelecao([a, b, c, d]).get(id)!;
  expect(soma).toMatchObject({
    medidos: 2,
    repetidos: 1,
    total: 1.5,
    minimo: 0,
    maximo: 1.5,
  });
  expect(etiquetaPeca(a, id)).toContain("Volume líquido: 1,5 m³");
  expect(etiquetaPeca(b, id)).toContain("Medida repetida");
  expect(etiquetaPeca(c, id)).toContain("Medida ausente");
  expect(etiquetaPeca(d, id)).toContain("Volume líquido: 0 m³");
});

test("preserva a medida escolhida sem inventar volume no subconjunto que so tem largura", () => {
  const id = chaveCampo(volume)!;
  const medidas = medidasOrdenadas(
    [{ ...sapata(0), campos: [largura] }],
    id,
    new Map([[id, volume]]),
  );
  expect(new Map(medidas).get(id)).toMatchObject({
    medidos: 0,
    repetidos: 0,
    campo: volume,
  });
  expect(medidasOrdenadas([], id, new Map([[id, volume]]))).toEqual([]);
});
