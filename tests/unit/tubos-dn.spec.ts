import { test, expect } from "@playwright/test";
import type { Campo, Elemento } from "@/features/bim/quantitativos";
import {
  tubo,
  tubos,
  consultaDn,
  agruparTubos,
  linhasTubos,
  somarTubos,
  csvTubos,
} from "@/features/bim/tubos-dn";
const campo = (
  nome: string,
  valor: Campo["valor"],
  unidade?: string,
  conjunto = "Pset_PipeSegmentTypeCommon",
): Campo => ({ nome, valor, unidade, conjunto });
const elemento = (
  campos: Campo[],
  dados: Partial<Elemento> = {},
): Elemento => ({
  guid: "1".repeat(22),
  exp: 1,
  nome: "Tubo",
  classe: "IfcPipeSegment",
  tipo: "Série R",
  local: "Térreo",
  campos,
  materiais: ["PVC"],
  caixas: [],
  faces: 0,
  colide: false,
  ...dados,
});
const projeto = campo(
  "Diâmetro de projeto RVT (conferir DN)",
  0.08,
  "m",
  "RVT_LeituraExperimental",
);
const externo = campo(
  "Diâmetro externo RVT interpretado",
  0.098,
  "m",
  "RVT_LeituraExperimental",
);
const comprimento = campo(
  "Comprimento entre conectores",
  1.235,
  "m",
  "UFCA_MedidasGeometricas",
);
const nominal = campo("NominalDiameter", 0.025, "m");

test("DN do segmento não se confunde com o externo nem com o da luva", () => {
  const lista = tubos([
    elemento([projeto, externo]),
    elemento([externo]),
    elemento([nominal], { classe: "IfcPipeFitting" }),
  ]);
  expect(lista).toHaveLength(2);
  expect(lista[0]).toMatchObject({
    dn: 80,
    externo: 98,
    fonte: "Projeto RVT · conferir DN",
  });
  expect(lista[1].dn).toBeUndefined();
});
test("distingue declarações em mm e m, campo sem unidade e conflitos entre fontes", () => {
  expect(tubo(elemento([nominal, campo("DN", "DN 25")]))).toMatchObject({
    dn: 25,
    fonte: "DN declarado no IFC",
  });
  expect(tubo(elemento([projeto, nominal]))).toMatchObject({
    dn: undefined,
    fonte: "DN conflitante",
  });
  expect(tubo(elemento([campo("NominalDiameter", 0.025)]))?.dn).toBeUndefined();
  expect(tubo(elemento([campo("Diâmetro nominal", "2,5 cm")]))?.dn).toBe(25);
  expect(tubo(elemento([campo("DN", 0)]))?.dn).toBeUndefined();
});
test("busca DN exato e mantém os outros termos", () => {
  expect(consultaDn("DN25 PVC").dn).toBe(25);
  expect(consultaDn("DN 250").dn).toBe(250);
  const q = consultaDn("Aquatherm DN 25 mm");
  expect(q.dn).toBe(25);
  expect(q.resto.trim()).toBe("Aquatherm");
  expect(consultaDn("LuvaDN25x22").dn).toBeUndefined();
});
test("faz lista por especificação e pavimento sem duplicar comprimento nem perder peças sem medida", () => {
  const a = elemento([nominal, comprimento]);
  const b = elemento([nominal, comprimento], { local: "P2" });
  const c = elemento([nominal, comprimento], { materiais: ["CPVC"] });
  const d = elemento([nominal]);
  const lista = tubos([a, b, c, d]);
  expect(agruparTubos(lista, false)).toHaveLength(3);
  expect(agruparTubos(lista, true)).toHaveLength(4);
  expect(somarTubos(lista)).toEqual({
    medidos: 3,
    metros: 3.705,
    pendentes: 1,
  });
  expect(linhasTubos(lista, "trecho", "abc")[4][14]).toBe("");
  const qto = campo("Length", 1.22, "m", "Qto_PipeSegmentBaseQuantities");
  expect(tubo(elemento([nominal, comprimento, qto]))?.comprimento).toBe(1.22);
  expect(
    tubo(elemento([nominal, comprimento, qto, qto]))?.comprimento,
  ).toBeUndefined();
});
test("uma bitola ausente no texto da família vira pendência, não é substituída pelo valor mais próximo", () => {
  const t = tubo(
    elemento(
      [
        campo("DarivaBIM:Informações", "Diâmetros: 22, 28, 35;"),
        nominal,
        comprimento,
      ],
      { nome: "=0+1" },
    ),
  )!;
  expect(t.dn).toBe(25);
  expect(t.revisar).toContain("fora da lista");
  expect(csvTubos([t], "trecho", "abc")).toContain('"\'=0+1"');
});
