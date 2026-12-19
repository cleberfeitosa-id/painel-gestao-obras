import { test, expect } from "@playwright/test";
import { medidasPainel } from "@/features/bim/medidas-painel";
import { medidas, chaveCampo, resumo } from "@/features/bim/execucao";
import type { Campo, Elemento } from "@/features/bim/quantitativos";
const comprimento: Campo = {
  nome: "Length",
  valor: 0,
  unidade: "m",
  conjunto: "Qto_Pipe",
};
const volume: Campo = {
  ...comprimento,
  nome: "Volume",
  valor: 12,
  unidade: "m³",
};
const dn: Campo = { ...comprimento, nome: "Diameter", valor: 0.05 };
function p(exp: number, ...campos: Campo[]): Elemento {
  return {
    exp,
    guid: String(exp),
    nome: "Peça " + exp,
    classe: "IfcPipeSegment",
    local: "1",
    tipo: "Tubo",
    campos,
    materiais: [],
    colide: false,
    caixas: [],
    faces: 0,
  };
}
const itens = [
  p(1, comprimento, volume, dn),
  p(2, comprimento, dn),
  p(3, volume, volume, dn),
];
test("Mostra contagem e prioriza medidas somáveis com cobertura real no recorte", () => {
  const lista = medidasPainel(itens, medidas(itens), "elemento", true);
  expect(lista.map((m) => [m.titulo, m.cobertura, m.somavel])).toEqual([
    ["Contar peças", 3, true],
    ["Comprimento", 2, true],
    ["Volume", 1, true],
    ["Diâmetro", 3, false],
  ]);
  for (const m of lista)
    expect(m.cobertura).toEqual(resumo(itens, m.id, new Map()).medidos);
});
test("Mantém a regra ao mudar o conjunto e distingue cobertura ausente de um comprimento zero", () => {
  const unicos = medidasPainel(
    [itens[1]],
    medidas(itens),
    chaveCampo(volume)!,
    true,
  );
  expect(unicos.find((m) => m.titulo === "Volume")?.cobertura).toBe(0);
  expect(unicos.find((m) => m.titulo === "Comprimento")?.cobertura).toBe(1);
  expect(unicos.some((m) => m.id === "caixa42")).toBe(false);
});
test("Não oferece dados de outras peças ou serviços de obra ao analisar só propriedades", () => {
  expect(
    medidasPainel([itens[1]], medidas(itens), "elemento", false).map(
      (m) => m.titulo,
    ),
  ).toEqual(["Comprimento", "Diâmetro"]);
  expect(medidasPainel([], medidas(itens), "elemento", false)).toEqual([]);
});
