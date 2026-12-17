import { test, expect } from "@playwright/test";
import {
  identificarElemento,
  sugerirVinculos,
  unidadeOrcamento,
  type ItemOrcamentoIfc,
} from "@/features/bim/correspondencia-orcamento";
import type { Campo, Elemento } from "@/features/bim/quantitativos";

const pset = "AltoQi_Builder-Ponto1";
const tomada: Elemento = {
  exp: 123,
  guid: "1".repeat(22),
  nome: "2P+T 10 A - média",
  classe: "IfcJunctionBox",
  tipo: "Pontos de força",
  origem: "Elétrica",
  local: "Térreo",
  cota: 0,
  materiais: [],
  caixas: [],
  faces: 0,
  colide: false,
  campos: [
    { conjunto: pset, nome: "Tipo de ponto", valor: "Tomada 2P+T" },
    { conjunto: pset, nome: "Quantidade", valor: 2 },
    {
      conjunto: "Identificação_Elemento",
      nome: "Descrição",
      valor: "2 Tomadas hexagonais - 2P+T 10 A a 1,20m do piso",
    },
    {
      conjunto: "AltoQi_QiBuilder-Itens_Associados",
      nome: "Dispositivo embutido - Tomada 2P+T 10A",
      valor: 1,
      unidade: "un.",
    },
  ],
};
const prefixo = "TOMADA MÉDIA DE EMBUTIR (2 MÓDULOS), 2P+T 10 A, ";
const linha: ItemOrcamentoIfc = {
  id: "linha",
  item: "2.1",
  grupo: "Elétrica",
  codigo: "01234",
  descricao: prefixo + "INCLUINDO SUPORTE E PLACA",
  unidade: "UN",
  quantidade: 8,
  composicao_id: "conjunto",
  unidadeComposicao: "un.",
  componentes: [
    "SUPORTE PARAFUSADO COM PLACA",
    prefixo + "SEM SUPORTE E SEM PLACA",
  ],
};

test("conta uma UN por conjunto com dois módulos e mantém referências para revisão", () => {
  const [s] = sugerirVinculos([tomada], [linha]);
  expect(s.elemento).toBe(tomada);
  expect(s.item).toBe(linha);
  expect(s).toMatchObject({
    regra: "tomada",
    bloqueado: false,
    quantidade: 1,
    unidade: "UN",
  });
  expect(s.motivo).toContain("10 A");
  expect(s.formula).toContain("2 módulos × 1 UN = 1 UN");
});

test("não sugere por semelhança quando corrente, altura, ponto ou multiplicidade divergem", () => {
  const [tipo, quantidade, descricao, componente] = tomada.campos;
  for (const campos of [
    [
      tipo,
      quantidade,
      descricao,
      { ...componente, nome: "Dispositivo embutido - Tomada 2P+T 20A" },
    ],
    [
      tipo,
      quantidade,
      descricao,
      { ...componente, nome: "Tomada 2P+T 10A de sobrepor" },
    ],
    [
      tipo,
      quantidade,
      { ...descricao, valor: "2 Tomadas - 2P+T 10 A no piso" },
      componente,
    ],
    [tipo, { ...quantidade, valor: 1 }, descricao, componente],
    [...tomada.campos, { ...tipo, conjunto: "AltoQi_Builder-Ponto2" }],
    [
      ...tomada.campos,
      { conjunto: "Orçamento", nome: "Código", valor: "OUTRO" },
    ],
  ]) {
    expect(sugerirVinculos([{ ...tomada, campos }], [linha])[0]).toMatchObject({
      regra: "tomada",
      item: null,
      quantidade: null,
    });
  }
});

test("diferencia linha ausente, composição incompleta e duplicidade sem escolher a primeira opção", () => {
  const [ausente] = sugerirVinculos(
    [tomada],
    [
      { ...linha, unidade: "m" },
      { ...linha, descricao: prefixo + "SEM SUPORTE E SEM PLACA" },
      { ...linha, descricao: linha.descricao!.replace("MÉDIA", "ALTA") },
    ],
  );
  expect(ausente.item).toBeNull();
  expect(ausente.opcoes).toBeUndefined();
  const semComposicao = { ...linha, composicao_id: null };
  const [manual] = sugerirVinculos([tomada], [semComposicao]);
  expect(manual).toMatchObject({
    item: null,
    quantidade: null,
    opcoes: [semComposicao],
    bloqueado: false,
  });
  expect(manual.motivo).toContain("composição");
  const repetida = { ...linha, id: "outra", grupo: "Anexo" };
  const [ambigua] = sugerirVinculos([tomada], [linha, repetida]);
  expect(ambigua).toMatchObject({ item: null, opcoes: [linha, repetida] });
  for (const item of [
    { ...linha, componentes: [] },
    {
      ...linha,
      componentes: linha.componentes?.map((s) =>
        s.replace("COM PLACA", "SEM PLACA"),
      ),
    },
    { ...linha, composicao: prefixo + "SEM SUPORTE E SEM PLACA" },
    {
      ...linha,
      componentes: linha.componentes?.map((s) => s.replace("10 A", "20 A")),
    },
    { ...linha, unidadeComposicao: "m²" },
    { ...linha, composicao: linha.descricao!.replace("2 MÓDULOS", "1 MÓDULO") },
  ])
    expect(sugerirVinculos([tomada], [item])[0].item).toBeNull();
});

test("bloqueia todas as ocorrências duplicadas, inválidas ou sinalizadas na leitura", () => {
  const itens = [
    tomada,
    { ...tomada, exp: 124 },
    { ...tomada, guid: "" },
    { ...tomada, guid: "4".repeat(22) },
    { ...tomada, guid: "2".repeat(22), colide: true },
  ];
  for (const s of sugerirVinculos(itens, [linha])) {
    expect(s).toMatchObject({ bloqueado: true, item: null, quantidade: null });
    expect(s.motivo).toContain("GUID");
  }
});

const codigo: Campo = {
  conjunto: "Pset_Orçamento",
  nome: "Código",
  valor: "CX-04",
};
const servico: ItemOrcamentoIfc = {
  id: "servico",
  item: "3.1",
  codigo: "cx-04",
  descricao: "Serviço por quantidade",
  unidade: "m²",
  quantidade: 50,
  composicao_id: "servico",
};
function porCodigo(campos: Campo[], itens = [servico]) {
  return sugerirVinculos(
    [{ ...tomada, classe: "IfcWall", nome: "Alvenaria", campos }],
    itens,
  )[0];
}

test("registra a propriedade e a conversão para comprimento, área e volume no memorial", () => {
  expect(unidadeOrcamento("Metro linear")).toBe("m");
  const medidas = [
    { origem: "cm", destino: "m", valor: 235, quantidade: 2.35 },
    { origem: "cm²", destino: "M2", valor: 23400, quantidade: 2.34 },
    { origem: "mm^3", destino: "m³", valor: 1250000000, quantidade: 1.25 },
  ];
  for (const { origem, destino, valor, quantidade } of medidas) {
    const s = porCodigo(
      [
        codigo,
        {
          conjunto: codigo.conjunto,
          nome: "Quantidade",
          valor,
          unidade: origem,
        },
      ],
      [{ ...servico, unidade: destino }],
    );
    expect(s).toMatchObject({
      regra: "codigo",
      quantidade,
      unidade: unidadeOrcamento(destino),
    });
    expect(s.motivo).toContain("Pset_Orçamento.Código");
    expect(s.formula).toContain("Pset_Orçamento.Quantidade");
    expect(s.formula).toContain("÷");
  }
});

test("aceita uma única medida IFC compatível ou uma contagem declarada, com código inequívoco", () => {
  const fonte = {
    conjunto: "Qto_WallBaseQuantities",
    nome: "NetSideArea",
    valor: 10.4,
    unidade: "m²",
  };
  const s = porCodigo([
    { ...codigo, nome: "Código SINAPI", conjunto: "Dados" },
    fonte,
  ]);
  expect(s.quantidade).toBe(10.4);
  expect(s.formula).toContain("Qto_WallBaseQuantities.NetSideArea");
  const unidade = {
    conjunto: codigo.conjunto,
    nome: "Unidade",
    valor: "unid.",
  };
  const un = { ...servico, unidade: "UN" };
  expect(porCodigo([codigo, unidade], [un]).quantidade).toBe(1);
  expect(porCodigo([codigo], [un]).item).toBeNull();
  expect(
    porCodigo(
      [
        codigo,
        unidade,
        { conjunto: codigo.conjunto, nome: "Quantidade", valor: 1.5 },
      ],
      [un],
    ).item,
  ).toBeNull();
});

test("deixa código, unidade, origem ou quantidade inconclusivos para revisão manual", () => {
  const medida = {
    conjunto: codigo.conjunto,
    nome: "Quantidade",
    valor: 6,
    unidade: "m²",
  };
  expect(porCodigo([{ ...codigo, conjunto: "Produto" }, medida]).regra).toBe(
    "manual",
  );
  for (const campos of [
    [codigo],
    [codigo, codigo, medida],
    [codigo, medida, medida],
    [
      codigo,
      medida,
      { conjunto: codigo.conjunto, nome: "Unidade", valor: "m" },
    ],
    [codigo, { ...medida, unidade: "m³" }],
    [codigo, { ...medida, valor: 0 }],
    [codigo, { ...medida, valor: -1 }],
    [codigo, { ...medida, valor: Infinity }],
  ])
    expect(porCodigo(campos).item).toBeNull();
  const semComposicao = { ...servico, composicao_id: null };
  expect(porCodigo([codigo, medida], [semComposicao])).toMatchObject({
    item: null,
    opcoes: [semComposicao],
  });
  expect(
    porCodigo([codigo, medida], [servico, { ...servico, id: "outro" }]).item,
  ).toBeNull();
});

test("código explícito com IFC e orçamento em m² exige composição na mesma unidade", () => {
  const medida = {
    conjunto: codigo.conjunto,
    nome: "Quantidade",
    valor: 6,
    unidade: "m²",
  };
  const valido = porCodigo(
    [codigo, medida],
    [{ ...servico, unidadeComposicao: "M2" }],
  );
  expect(valido).toMatchObject({
    regra: "codigo",
    quantidade: 6,
    unidade: "m²",
  });
  const divergente = porCodigo(
    [codigo, medida],
    [{ ...servico, unidadeComposicao: "UN" }],
  );
  expect(divergente).toMatchObject({
    regra: "codigo",
    item: null,
    quantidade: null,
  });
  expect(divergente.motivo).toContain("unidade da composição");
});

test("identifica peças por localização, quadro e circuito e deixa o GUID fora dos rótulos", () => {
  const rotulo = identificarElemento({
    ...tomada,
    campos: [
      ...tomada.campos,
      { conjunto: "Local", nome: "Ambiente", valor: "Copa" },
      { conjunto: "Local", nome: "Eixos", valor: "A/3" },
      { conjunto: "Circuito", nome: "Quadro_1", valor: "Q01" },
      { conjunto: "Circuito", nome: "Circuito_1", valor: "7" },
      { conjunto: "Circuito", nome: "Circuito_2", valor: "8" },
      { conjunto: "Circuito", nome: "Quadro_2", valor: "Q02" },
      { conjunto: "Identificação", nome: "Etiqueta", valor: "T-1" },
    ],
  });
  expect(rotulo.titulo).toContain("Tomada · 2P+T");
  expect(rotulo.local).toBe("Elétrica · Térreo · Copa · Eixo A/3 · cota 0 m");
  expect(rotulo.detalhe).toContain("Q01 · Circuito 7 · Q02 · Circuito 8");
  expect(rotulo.referencia).toBe("Etiqueta T-1 · Peça #123");
  expect(Object.values(rotulo).join(" ")).not.toContain(tomada.guid);
});

test("usa nome do tipo e nível disponíveis quando a instância tem apenas um identificador", () => {
  const rotulo = identificarElemento({
    ...tomada,
    classe: "IfcBeam",
    nome: tomada.guid,
    tipo: "V-02",
    local: "Sem pavimento",
    nivel: "Cobertura",
    origem: "Estrutura",
    cota: 3.2,
    campos: [],
  });
  expect(rotulo.titulo).toBe("Viga · V-02");
  expect(rotulo.local).toBe("Estrutura · Cobertura · cota 3,2 m");
  expect(rotulo.referencia).toBe("Peça #123");
});
