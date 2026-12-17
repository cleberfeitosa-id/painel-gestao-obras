import { test, expect } from "@playwright/test";
import { apresentarPlantas, tituloPlanta } from "@/lib/painel/titulos-plantas";
import { saldosOrcados } from "@/lib/orcamento/saldo-insumo";
import { situacaoDaTarefa } from "@/lib/domain/rotulos";

test("padroniza titulos, preserva as referencias e prioriza as pastas manuais", () => {
  const p = {
    id: "123456",
    obra_id: "h",
    nome: "CR24_HVU_PE_INC_SDAI_assinado",
    disciplina: null,
  };
  const q = {
    ...p,
    id: "abcdef",
    nome: "JN24_BLOCO O_PE_ELE_ILEX_ESTACIONAMENTO",
    obra_id: "b",
  };
  const [a, b, c] = apresentarPlantas([
    p,
    q,
    { ...q, id: "manual", disciplina: "Pátio" },
  ]);
  expect(a.disciplina).toBe("Incêndio");
  expect(a.nome).toBe("Detecção e alarme de incêndio");
  expect(a.nomeOriginal).toBe(p.nome);
  expect(b.disciplina).toBe("Elétrica");
  expect(b.nome).toBe("Iluminação externa · Estacionamento");
  expect(c.disciplina).toBe("Pátio");
  expect(
    tituloPlanta("Infraestrutura elétrica - CR24_HVU_PE_ELE_ALIM_02_assinado"),
  ).toContain("Alimentação · 02");
});
test("mantem a revisao sem repetir o assunto da prancha ou separar conectivos", () => {
  expect(
    tituloPlanta(
      "Infraestrutura elétrica - ILEX - JN24_BLOCO_O_PE_ELE_ILEX_R1-F1",
    ),
  ).toBe("Infraestrutura elétrica · Iluminação externa · R1-F1");
  expect(tituloPlanta("ILEX Atualizada - JN24_BLOCO_O_PE_ELE_ILEX_R2-F1")).toBe(
    "Iluminação externa atualizada · R2-F1",
  );
  expect(
    tituloPlanta(
      "Infraestrutura Hidráulica - CR24_HVU_PE_CIV_HID_01-03_assinado",
    ),
  ).toBe("Infraestrutura hidráulica · 01-03");
  expect(tituloPlanta("Compatibilizacao_Dados_e_Forca")).toBe(
    "Compatibilização · Dados e Força",
  );
});
test("duas rampas ficam distintas sem inventar uma disciplina ou alterar outra obra", () => {
  const p = { id: "a11111", obra_id: "b", nome: "Rampa", disciplina: null };
  const [a, b, c] = apresentarPlantas([
    p,
    { ...p, id: "b11111" },
    { ...p, obra_id: "c" },
  ]);
  expect(a.nome).not.toBe(b.nome);
  expect(a.disciplina).toBe("A classificar");
  expect(c.nome).toBe("Rampa");
});

const servico = { id: "s", composicao_id: "c", quantidade: 127.3 };
const material = {
  id: "m",
  composicao_id: "c",
  unidade: "M",
  quantidade: 0.7407,
  custo_unitario: 2.46,
};
const linha = {
  orcamento_item_id: "s",
  composicao_id: "c",
  composicao_componente_id: "m",
  unidade: "m",
  quantidade: 90,
  valor_unitario: 4.45,
};

test("saldo de quantidade positivo e saldo financeiro negativo podem coexistir", () => {
  const obter = saldosOrcados([linha], [servico], [material]);
  expect(obter(linha)).toMatchObject({
    quantidade: 4.2911,
    valor: -168.54,
    gasto: 400.5,
    orcado: 231.96,
  });
});
test("soma compras parciais por servico e insumo antes de aplicar a busca", () => {
  const outra = { ...linha, orcamento_item_id: "t" };
  const obter = saldosOrcados(
    [linha, { ...linha, quantidade: 10 }, outra],
    [servico, { ...servico, id: "t" }],
    [material],
  );
  expect(obter(linha)?.quantidade).toBe(-5.7089);
  expect(obter(outra)?.comprado).toBe(90);
  expect(obter({ ...linha, orcamento_item_id: null })).toBeUndefined();
});
test("unidades ou composicoes incompatíveis nao geram um saldo enganoso", () => {
  for (const invalido of [
    { ...linha, unidade: "kg" },
    { ...linha, composicao_id: "outra" },
  ]) {
    const obter = saldosOrcados([invalido, linha], [servico], [material]);
    expect(obter(linha)).toBeNull();
  }
});
test("a aprovacao tem precedencia sobre a conclusao", () => {
  for (const aprovacao of ["aprovado", "reprovado", "pendente"] as const) {
    expect(situacaoDaTarefa({ status: "concluido", aprovacao })).toBe(
      aprovacao === "pendente" ? "concluido" : aprovacao,
    );
  }
});
