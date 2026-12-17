import { test, expect } from "@playwright/test";
import {
  agruparDanfe,
  conferirDanfe,
  destinoEntrega,
  dimensoesCompativeis,
  obraDaEntrega,
  type TextoDanfe,
} from "@/components/compras/danfe";
import { alertaLuminaria } from "@/components/compras/integracao-ifc";

// Leiaute sintético sem dados fiscais da obra.
function exemplo() {
  const base = "2326120000000000000055001000000042111111111";
  const r =
    Array.from(base)
      .reverse()
      .reduce((s, c, j) => s + Number(c) * (2 + (j % 8)), 0) % 11;
  const chave = base + (r < 2 ? 0 : 11 - r);
  const linhas: TextoDanfe[] = [];
  function campo(x: number, y: number, str: string) {
    linhas.push({ x, y, str });
  }
  campo(293, 759, "DANFE");
  campo(366, 701, chave);
  campo(396, 599, "00.000.000/0000-00");
  campo(391, 619, "123456789012345");
  campo(303, 670, "42");
  campo(315, 657, "1");
  campo(286, 684, "FL 1 / 1");
  campo(525, 565, "17-12-2026");
  campo(8, 808, "VALOR TOTAL: R$ 31,00");
  campo(7, 508, "INFORMAÇÕES DO LOCAL DE ENTREGA");
  campo(8, 447, "CRATO");
  campo(537, 421, "PRODUTOS");
  campo(538, 401, "NOTA");
  campo(555, 409, "31,00");
  campo(554, 389, "31,00");
  campo(7, 268, "123456");
  campo(55, 270, "CX LUZ");
  campo(55, 261.8, "4X2 AM");
  campo(212, 268, "39174090");
  campo(276, 268, "5405");
  [
    "UN",
    "2,00",
    "15,50",
    "31,00",
    "31,00",
    "6,20",
    "0,00",
    "20.00",
    "0,00",
  ].forEach((s, k) => campo(300 + k * 31, 268, s));
  return linhas;
}

test("a linha impressa mantém o complemento e não inventa nItem", () => {
  const n = conferirDanfe([exemplo()]);
  expect(n.centavos).toBe(3100);
  expect(n.produtos[0]).toMatchObject({
    descricao: "CX LUZ 4X2 AM",
    total: 31,
    pagina: 1,
  });
  expect(n.produtos[0]).not.toHaveProperty("n");
  expect(n.municipio).toBe("CRATO");
});

test("falha com chave, série, total, protocolo ou sequência de páginas divergentes", () => {
  for (const y of [701, 657, 409, 389, 619, 684, 565]) {
    const p = exemplo();
    const c = p.find((t) => t.y === y)!;
    c.str =
      y === 701 ? c.str.slice(0, -1) + (c.str.endsWith("1") ? "2" : "1") : "0";
    expect(() => conferirDanfe([p])).toThrow();
  }
  expect(() => conferirDanfe([exemplo(), exemplo()])).toThrow();
});

test("uma chave repetida soma uma vez e o conflito exclui ambas as versões", () => {
  const nota = conferirDanfe([exemplo()]);
  expect(agruparDanfe([nota, nota])).toEqual({
    unicas: [nota],
    repetidas: 1,
    conflitos: 0,
  });
  expect(agruparDanfe([nota, { ...nota, municipio: null }])).toEqual({
    unicas: [],
    repetidas: 0,
    conflitos: 2,
  });
});

test("entrega ausente não usa o endereço cadastral e a obra precisa conferir", () => {
  const p = exemplo().filter((t) => t.y !== 508);
  expect(conferirDanfe([p]).municipio).toBeNull();
  expect(destinoEntrega(null)).toBeNull();
  expect(destinoEntrega("TERESINA")).toBeNull();
  expect(obraDaEntrega("Bloco O", "Juazeiro do Norte")).toBe("Bloco O");
  expect(obraDaEntrega("HUV Crato", "Crato")).toBe("HUV");
  expect(obraDaEntrega("Outra obra", "Crato")).toBeNull();
  expect(obraDaEntrega("Bloco O", "Crato")).toBeNull();
});

test("caixa retangular, octogonal e dimensões não se confundem", () => {
  const p = "CX LUZ 4X2 AM";
  expect(
    dimensoesCompativeis(p, 'CAIXA DE PASSAGEM, EM PVC, DE 4" X 2"'),
  ).toBeTruthy();
  expect(
    dimensoesCompativeis(p, "CAIXA DE PASSAGEM 15 X 15 X 10 CM"),
  ).toBeFalsy();
  expect(
    dimensoesCompativeis("CX LUZ OCTOG 4X4", "CAIXA QUADRADA 4 X 4"),
  ).toBeFalsy();
  expect(
    dimensoesCompativeis("CX LUZ OCTOG 3X3", "CAIXA OCTOGONAL 4 X 4"),
  ).toBeFalsy();
});

test("a especificação divergente do corpo fica visível mesmo com a unidade compatível", () => {
  expect(
    alertaLuminaria("Duas lâmpadas LED", "Luminária fluorescente 2 x 20 W"),
  ).toContain("soquetes");
  expect(alertaLuminaria("Duas lâmpadas LED", "Lâmpada LED 9 W")).toBeNull();
});
