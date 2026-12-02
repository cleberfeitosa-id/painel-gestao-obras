import { expect, test } from "@playwright/test";
import { calcularIndicadores } from "../../src/lib/orcamento/indicadores";
import { converterMatriz, numeroBrasileiro } from "../../src/lib/orcamento/planilha";
import type { ColunaOrcamento } from "../../src/lib/orcamento/tipos";

test.describe("importacao de planilhas", () => {
  test("normaliza BOM, números brasileiros e identifica códigos repetidos", () => {
    expect(numeroBrasileiro("\uFEFF R$ 1.234,56 ")).toBe(1234.56);

    const resultado = converterMatriz(
      ["Código", "Descrição", "Quantidade", "Valor total", "BDI"],
      [
        ["A-1", "Cabo", "2,5", "1.250,00", "10%"],
        ["A-1", "Cabo extra", "1", "500,00", "10%"],
      ],
    );

    expect(resultado.linhas).toHaveLength(2);
    expect(resultado.linhas[0]).toMatchObject({ coluna_2: 2.5, coluna_3: 1250, coluna_4: 10 });
    expect(resultado.duplicadas).toEqual(["A-1"]);
    expect(resultado.avisos).toHaveLength(1);
  });
});

test.describe("indicadores de orcamento", () => {
  test("calcula valores e quantidades sem somar linhas de grupo", () => {
    const colunas: ColunaOrcamento[] = [
      { id: "total", nome: "Total", tipo: "moeda", selecionada: true, funcao: "valor_total" },
      { id: "real", nome: "Custo real", tipo: "moeda", selecionada: true, funcao: "custo_real" },
      { id: "qtd", nome: "Quantidade", tipo: "numero", selecionada: true, funcao: "quantidade" },
      { id: "medida", nome: "Quantidade executada", tipo: "numero", selecionada: true, funcao: "quantidade_executada" },
      { id: "bdi", nome: "BDI", tipo: "numero", selecionada: true, funcao: "bdi" },
      { id: "codigo", nome: "Código", tipo: "texto", selecionada: true, funcao: "codigo" },
    ];
    const indicadores = calcularIndicadores([
      { total: "1.000,00", real: "1.100,00", qtd: 10, medida: 4, bdi: 10, codigo: "123" },
      { total: 500, real: 450, qtd: 5, medida: 2, bdi: 0, codigo: "456" },
      { total: 5000, real: 5000, qtd: 1, medida: 1, bdi: 0, codigo: "", __tipo: "grupo" },
    ], colunas);

    expect(indicadores).toMatchObject({
      totalPrevisto: 1500,
      totalComBdi: 1600,
      totalReal: 1550,
      variacao: 50,
      quantidadePrevista: 15,
      quantidadeExecutada: 6,
      quantidadeLinhas: 2,
      itensSemComposicao: 0,
    });
  });
});
