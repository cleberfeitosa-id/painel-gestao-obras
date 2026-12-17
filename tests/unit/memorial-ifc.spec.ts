import {
  ancoraIfc,
  montarAncora,
  recuperarSelecao,
  unirSelecao,
  pedidoTarefaIfc,
} from "@/features/bim/selecao-integrada";
import {
  indexarAprovacoes,
  paraAprovar,
} from "@/features/bim/aprovacao-quantitativo";
import { test, expect } from "@playwright/test";
import type { Elemento } from "@/features/bim/quantitativos";
import {
  ambienteIfc,
  projetado,
  resumoAvanco,
  SEM_AMBIENTE,
  situacaoVinculo,
  type VinculoIfc,
} from "@/features/bim/avanco-ifc";
import {
  montarPublicacao,
  esquemaPublicacaoIfc,
} from "@/features/bim/publicacao-ifc";
import { chaveCampo } from "@/features/bim/execucao";
import {
  agruparMemorial,
  aplicarRevisao,
  chaveRascunho,
  equacao,
  lerRascunho,
  prepararParcelas,
  revisaoParcelas,
  type CatalogoIfc,
  type FonteMemorial,
  type LinhaOrcamentoIfc,
} from "@/features/bim/memorial-orcamento";
import {
  comparacao,
  csvMemorial,
  valorReferencia,
} from "@/features/bim/exportar-memorial";

const data = "2026-12-10T12:00:00Z";
const linha: LinhaOrcamentoIfc = {
  id: "10000000-0000-4000-8000-000000000001",
  item: "1.2",
  codigo: "A1",
  grupo: "Instalações",
  descricao: "Eletroduto",
  unidade: "m",
  quantidade: 4,
  composicao_id: "comp",
  composicao: "Trecho",
  composicao_versao: data,
  atualizacaoComposicao: data,
  unidadeComposicao: "m",
  preco: 10,
};
const parede: LinhaOrcamentoIfc = {
  ...linha,
  id: "10000000-0000-4000-8000-000000000002",
  descricao: "Reboco",
  codigo: "B",
  unidade: "M2",
  unidadeComposicao: "m²",
};
const alternativa: LinhaOrcamentoIfc = {
  ...linha,
  id: "10000000-0000-4000-8000-000000000003",
  codigo: "A2",
};
const atual = { id: "o", nome: "Teste", versao: 4, atualizado_em: data };
const catalogo: CatalogoIfc = {
  atual,
  lista: [atual],
  usuario: "u",
  linhas: [linha, parede, alternativa],
  revisao: "r",
};
const fonte: FonteMemorial = {
  obra: { id: "obra", nome: "Obra" },
  sha: "a".repeat(64),
  modelo: "modelo.ifc",
  servico: "elemento",
  recorte: "Grupo",
};

function peca(exp: number, cm: number): Elemento {
  return {
    exp,
    guid: "1".repeat(20) + String(exp).padStart(2, "0"),
    nome: "EMT",
    local: "Piso 1",
    origem: "Elétrica",
    tipo: "Tubo",
    classe: "IfcCableCarrierSegment",
    materiais: [],
    colide: false,
    caixas: [],
    faces: 0,
    campos: [
      { conjunto: "Orçamento", nome: "Código", valor: "A1" },
      { conjunto: "Orçamento", nome: "Quantidade", valor: cm, unidade: "cm" },
    ],
  };
}
const a = peca(1, 350),
  b = peca(2, 120);
const bases = prepararParcelas([a, b], "elemento", catalogo);

test("memorial converte cada comprimento antes da soma e separa conferido, sugerido e orçamento", () => {
  const [g] = agruparMemorial(
    aplicarRevisao(bases, catalogo, new Map([[a.guid, linha.id]])),
  );
  expect(g.total).toBeCloseTo(4.7);
  expect(g.conferido).toBe(3.5);
  expect(equacao(g)).toBe("1 × 3,5 m + 1 × 1,2 m = 4,7 m");
  expect(comparacao(g)).toContain("Excede em 0,7 m");
  expect(valorReferencia(g)).toContain("47,00");
  const csv = csvMemorial(fonte, catalogo, [g]);
  expect(csv.split("\r\n")).toHaveLength(3);
  expect(csv).toContain("350 cm ÷ 100 = 3,5 m");
  expect(csv.split(equacao(g))).toHaveLength(2);
  expect(csv).toContain("Peça #1");
  expect(csv).toContain("Piso 1");
  expect(csv).toContain("Conferido");
  expect(csv).toContain("Sugerido");
  expect(csv).toContain(fonte.sha);
});

test("corrigir move a parcela sem duplicá-la e excluir zera a contribuição", () => {
  const decisoes = lerRascunho(
    JSON.stringify([
      [a.guid, alternativa.id],
      [b.guid, null],
    ]),
  );
  const itens = aplicarRevisao(bases, catalogo, decisoes);
  expect(itens[0].linha?.id).toBe(alternativa.id);
  expect(itens[1].situacao).toBe("Excluído");
  expect(itens[1].parcela).toBe(0);
  expect(agruparMemorial(itens).reduce((ac, g) => ac + g.total, 0)).toBe(3.5);
  expect(
    aplicarRevisao(bases, catalogo, new Map()).map((p) => p.situacao),
  ).toEqual(["Sugerido", "Sugerido"]);
});

test("não soma rascunho com linha ausente, unidade incompatível ou composição desatualizada", () => {
  for (const item of [parede.id, "inexistente"]) {
    const [p] = aplicarRevisao(bases, catalogo, new Map([[a.guid, item]]));
    expect([p.situacao, p.parcela]).toEqual(["Revisar", 0]);
  }
  for (const versao of [null, "inválida", "2026-10-10T12:00:00Z"]) {
    const c = {
      ...catalogo,
      linhas: [{ ...linha, composicao_versao: versao }],
    };
    const [p] = aplicarRevisao(bases, c, new Map());
    expect(p.parcela).toBe(0);
    expect(p.justificativa).toContain("desatualizada");
  }
});

test("um GUID ambíguo não aceita associação, mesmo com decisão no rascunho", () => {
  const colisoes = prepararParcelas(
    [a, { ...b, guid: a.guid }],
    "elemento",
    catalogo,
  );
  const itens = aplicarRevisao(
    colisoes,
    catalogo,
    new Map([[a.guid, linha.id]]),
  );
  expect(itens.every((p) => p.bloqueado && !p.linha && p.parcela === 0)).toBe(
    true,
  );
});

test("a consulta de serviço preserva área e camadas e não reaproveita a contagem", () => {
  const e = { ...a, area: 13, faces: 2 };
  const itens = prepararParcelas([e], "reboco", catalogo);
  expect(itens[0].item).toBeNull();
  const [p] = aplicarRevisao(itens, catalogo, new Map([[a.guid, parede.id]]));
  expect(p.calculo?.formula).toContain("13 m² × 2 camada(s) = 26 m²");
  expect(p.parcela).toBe(26);
  const campo = chaveCampo(a.campos[1])!;
  const repetido = { ...e, campos: [...e.campos, e.campos[1]] };
  for (const servico of [campo, "caixa42"] as const)
    expect(
      prepararParcelas([repetido], servico, catalogo)[0].calculo,
    ).toBeUndefined();
});

test("chave isola obra, usuário, modelo, serviço e conteúdo do orçamento. Rascunho rejeita duplicata", () => {
  const k = chaveRascunho(fonte, catalogo);
  for (const c of [
    { ...catalogo, usuario: "outra" },
    { ...catalogo, revisao: "r2" },
  ])
    expect(chaveRascunho(fonte, c)).not.toBe(k);
  for (const f of [
    { ...fonte, sha: "outro" },
    { ...fonte, servico: "reboco" as const },
    { ...fonte, obra: { id: "2", nome: "Obra" } },
  ])
    expect(chaveRascunho(f, catalogo)).not.toBe(k);
  expect(() =>
    lerRascunho(
      JSON.stringify([
        [a.guid, null],
        [a.guid, linha.id],
      ]),
    ),
  ).toThrow();
  expect(() => lerRascunho(JSON.stringify([[a.guid, "aprovado"]]))).toThrow();
});

test("CSV sem preço para acesso restrito e neutralização de fórmulas de planilha", () => {
  const c = { ...catalogo, linhas: [{ ...linha, preco: null }] };
  const [g] = agruparMemorial(aplicarRevisao(bases, c, new Map()));
  const csv = csvMemorial({ ...fonte, modelo: '\t=1+1;"x".ifc' }, c, [g]);
  expect(csv).toContain('"\u0027=1+1;""x"".ifc"');
  expect(csv).not.toContain("Preço unitário");
  expect(valorReferencia(g)).toBe("");
});

const id = (n: number) =>
  "90000000-0000-4000-8000-" + String(n).padStart(12, "0");
const cat = {
  ...catalogo,
  atual: { ...atual, id: id(1) },
  usuario: id(2),
  revisao: "f".repeat(64),
};
const envio = {
  obra: id(3),
  orcamento: cat.atual.id,
  versao: cat.atual.versao,
  sha: fonte.sha,
  modelo: fonte.modelo,
  servico: fonte.servico,
  usuario: cat.usuario,
  revisao: cat.revisao,
  pecas: [
    {
      elemento: { ...a, colide: false as const },
      sequencia: 0,
      item: linha.id,
      tarefa: id(4),
      ambiente: "Sala 2",
    },
  ],
};

function evento(parcial: Partial<VinculoIfc> = {}): VinculoIfc {
  return {
    ...montarPublicacao(envio, cat)[0],
    autor_id: cat.usuario,
    autor: "Ana",
    criado_em: data,
    tarefa: "Instalar eletroduto",
    status: "concluido",
    aprovacao: "pendente",
    orcamento: cat.atual.nome,
    item: linha.item ?? null,
    codigo: linha.codigo ?? null,
    descricao: linha.descricao ?? null,
    orcado: linha.quantidade,
    vigente: true,
    duplicado: false,
    preco: linha.preco,
    ...parcial,
  };
}

test("a publicação recompõe a unidade, a fórmula e a parcela e limita o escopo da revisão", () => {
  const adulterado = {
    ...envio,
    pecas: [{ ...envio.pecas[0], quantidade: 100, preco: 1000 }],
  };
  const [registro] = montarPublicacao(
    esquemaPublicacaoIfc.parse(adulterado),
    cat,
  );
  expect(registro).toMatchObject({
    sequencia: 1,
    quantidade: 3.5,
    unidade: "m",
    memoria: { formula: "Orçamento.Quantidade · 350 cm ÷ 100 = 3,5 m" },
  });
  expect(registro).not.toHaveProperty("preco");
  expect(registro).not.toHaveProperty("autor_id");
  for (const mudanca of [
    { usuario: id(8) },
    { revisao: "x" },
    { versao: 9 },
    { orcamento: id(5) },
    { servico: "fora" },
    { pecas: [...envio.pecas, ...envio.pecas] },
    { pecas: [{ ...envio.pecas[0], item: parede.id }] },
    { pecas: [{ ...envio.pecas[0], item: null }] },
  ])
    expect(() => montarPublicacao({ ...envio, ...mudanca }, cat)).toThrow();
});

test("o avanço acompanha o estado atual, sem acumular ciclos ou aprovações", () => {
  for (const [status, aprovacao, previsto, aprovado] of [
    ["pendente", "pendente", 0, 0],
    ["em_execucao", "pendente", 0, 0],
    ["concluido", "pendente", 3.5, 0],
    ["concluido", "aprovado", 3.5, 3.5],
    ["concluido", "reprovado", 0, 0],
    ["pendente", "pendente", 0, 0],
    ["concluido", "pendente", 3.5, 0],
  ] as const) {
    const v = evento({ status, aprovacao });
    const [r] = resumoAvanco([v]);
    expect(r).toMatchObject({
      vinculado: 3.5,
      concluido: previsto,
      aprovado,
      andamento: status === "em_execucao" ? 3.5 : 0,
    });
    if (status === "em_execucao")
      expect(situacaoVinculo(v)).toContain("a informar");
    expect(aplicarRevisao(bases, cat, new Map(), [v])[0].avanco).toBe(previsto);
  }
  expect(projetado(evento({ tarefa_id: null }))).toBe(0);
});

test("decisão compartilhada prevalece sobre rascunho e vínculos inválidos ficam fora das somas", () => {
  const local = new Map([[a.guid, alternativa.id]]);
  for (const v of [evento({ vigente: false }), evento({ duplicado: true })]) {
    const [r] = resumoAvanco([v]);
    expect(r).toMatchObject({ pendencias: 1, concluido: 0, vinculado: 0 });
    const [p] = aplicarRevisao(bases, cat, local, [v]);
    expect(p).toMatchObject({ situacao: "Revisar", parcela: 0, avanco: 0 });
  }
  for (const decisao of ["restaurar", "excluir"] as const) {
    const v = evento({
      decisao,
      item_id: null,
      tarefa_id: null,
      quantidade: 0,
    });
    const [p] = aplicarRevisao(bases, cat, local, [v]);
    expect(p.linha?.id).toBe(linha.id);
    expect(p.situacao).toBe(decisao === "excluir" ? "Excluído" : "Sugerido");
    expect(p.avanco).toBe(0);
    expect(resumoAvanco([v])).toEqual([]);
  }
});

test("ambiente prioriza IfcSpace e propriedade inequívoca, sem deduzir a sala pelo circuito", () => {
  const campo = (nome: string, valor: string) => ({
    nome,
    conjunto: "Geral",
    valor,
  });
  const e = { ...a, campos: [campo("Circuito", "Sala 3")] };
  expect(ambienteIfc(e)).toBe(SEM_AMBIENTE);
  e.campos.push(
    campo("Room Name", "  Sala    4 "),
    campo("Ambiente", "sala 4"),
  );
  expect(ambienteIfc(e)).toBe("Sala 4");
  e.campos.push(campo("Sala", "5"));
  expect(ambienteIfc(e)).toBe(SEM_AMBIENTE);
  expect(ambienteIfc({ ...e, ambiente: "Copa" })).toBe("Copa");
});

test("memorial separa salas homônimas em pisos distintos e lança a quantidade orçada só uma vez", () => {
  const vinculos = [
    evento(),
    evento({
      guid: b.guid,
      quantidade: 1.2,
      pavimento: "Piso 2",
      status: "pendente",
    }),
  ];
  const parcelas = aplicarRevisao(
    bases,
    cat,
    new Map([[a.guid, null]]),
    vinculos,
  );
  const grupos = agruparMemorial(parcelas);
  expect(grupos.map((g) => [g.local, g.avanco])).toEqual([
    ["Piso 1 · Sala 2", 3.5],
    ["Piso 2 · Sala 2", 0],
  ]);
  expect(
    grupos.every((g) => comparacao(g).includes("Excede em 0,7 m")),
  ).toBeTruthy();
  expect(agruparMemorial(parcelas, false)).toHaveLength(1);
  const [cabecalho, ...linhas] = csvMemorial(fonte, cat, grupos)
    .split("\r\n")
    .map((l) => l.split(";").map((c) => c.slice(1, -1)));
  const coluna = (nome: string) =>
    linhas.map((l) => l[cabecalho.indexOf(nome)]);
  expect(coluna("Quantidade orçada")).toEqual(["4", ""]);
  expect(coluna("Avanço projetado")).toEqual(["3,5", "0"]);
  expect(coluna("Valor projetado da parcela")).toEqual(["35", "0"]);
  expect(coluna("Tarefa")).toEqual([
    "Instalar eletroduto",
    "Instalar eletroduto",
  ]);
});

test("edição em andamento detecta outra decisão ou mudança no grupo, sem bloquear atualização de status", () => {
  const chave = (v: VinculoIfc) =>
    revisaoParcelas(aplicarRevisao(bases, cat, new Map(), [v]));
  const inicial = chave(evento());
  expect(chave(evento({ status: "em_execucao" }))).toBe(inicial);
  expect(chave(evento({ sequencia: 2 }))).not.toBe(inicial);
  expect(
    revisaoParcelas(
      aplicarRevisao(bases.slice(0, 1), cat, new Map(), [evento()]),
    ),
  ).not.toBe(inicial);
});
const primeira = { ...a, id: 1 },
  segunda = { ...b, id: 2 };
const pdf = {
  hash: "2".repeat(64),
  pagina: 2,
  x: 37.6,
  y: 144,
  origem: "projecao" as const,
};
test("a mesma peça entra uma vez e conserva o ponto no PDF ao voltar pelo IFC", () => {
  const grupo = unirSelecao(
    [{ item: primeira }],
    [{ item: primeira, pdf }, { item: segunda }, { item: primeira }],
  );
  expect(grupo).toHaveLength(2);
  const origem = montarAncora(fonte.sha, fonte.modelo, grupo);
  expect(origem.pecas[0]).toMatchObject({
    guid: primeira.guid,
    pdf,
    pavimento: "Piso 1",
  });
  expect(recuperarSelecao(origem, fonte.sha, [segunda, primeira])).toEqual(
    grupo,
  );
  expect(() =>
    recuperarSelecao(origem, "b".repeat(64), [primeira, segunda]),
  ).toThrow(/retomar/);
  expect(() => recuperarSelecao(origem, fonte.sha, [primeira])).toThrow(
    /ausente/,
  );
  expect(() =>
    recuperarSelecao(origem, fonte.sha, [primeira, { ...primeira }, segunda]),
  ).toThrow(/ambígua/);
});
test("seleção e tarefa rejeitam colisão, página inválida, repetição e quantidade acima de 500", () => {
  for (const item of [
    a,
    { ...primeira, colide: true },
    { ...primeira, guid: "invalido" },
  ])
    expect(() => unirSelecao([], [{ item }])).toThrow();
  const lote = Array.from({ length: 501 }, (_, id) => ({
    item: { ...primeira, id, guid: String(id).padStart(22, "0") },
  }));
  expect(() => unirSelecao([], lote)).toThrow(/500/);
  const origem = montarAncora(fonte.sha, fonte.modelo, lote.slice(1));
  expect(origem.pecas).toHaveLength(500);
  const p = origem.pecas[0];
  for (const pecas of [[], [p, p], [{ ...p, pdf: { ...pdf, pagina: 0 } }]])
    expect(ancoraIfc.safeParse({ ...origem, pecas }).success).toBe(false);
  const pedido = {
    id: id(12),
    obra: id(1),
    usuario: id(2),
    titulo: " Parede ",
    descricao: "",
    responsavel: null,
    prazo: "2026-02-29",
    prioridade: "media",
    ancora: origem,
  };
  expect(pedidoTarefaIfc.safeParse(pedido).success).toBe(false);
  expect(pedidoTarefaIfc.parse({ ...pedido, prazo: null }).titulo).toBe(
    "Parede",
  );
});
test("apenas revisões exatas e vigentes recebem o selo do lote", () => {
  const v = evento();
  const aprovada = indexarAprovacoes([
    { ...v, id: id(12), item_id: linha.id, origens: { [a.guid]: 1 } },
  ]);
  expect(aprovada(v)?.id).toBe(id(12));
  for (const diferente of [
    { sequencia: 2 },
    { item_id: id(5) },
    { versao: 98 },
    { sha: "f".repeat(64) },
    { servico: "outro" },
    { vigente: false },
    { duplicado: true },
    { guid: b.guid },
  ]) {
    expect(aprovada({ ...v, ...diferente })).toBeUndefined();
  }
});
test("a prévia separa quantidades já aprovadas e recusa pendências, repetição e rascunho", () => {
  const l = {
    ...linha,
    recursos: [{ nome: "Fita", unidade: "m", quantidade: 0.25 }],
  };
  const v = evento();
  const [p, q] = aplicarRevisao(bases, { ...cat, linhas: [l] }, new Map(), [
    v,
    evento({ guid: b.guid, quantidade: 1.2 }),
  ]);
  expect(paraAprovar([p, q])).toMatchObject({
    quantidade: 4.7,
    n: 2,
    origens: { [a.guid]: 1, [b.guid]: 1 },
  });
  expect(paraAprovar([p, p])).toBeUndefined();
  for (const rejeitada of [
    { ...p, parcela: 99 },
    { ...p, vinculo: undefined },
    { ...p, linha },
    { ...p, vinculo: evento({ duplicado: true }) },
    { ...p, vinculo: evento({ vigente: false }) },
  ]) {
    expect(paraAprovar([rejeitada, q])).toBeUndefined();
  }
  const parcial = {
    ...p,
    vinculo: { ...v, quantitativo: { id: id(9), data } },
  };
  expect(paraAprovar([parcial])).toBeUndefined();
  expect(paraAprovar([parcial, q])).toMatchObject({
    quantidade: 1.2,
    n: 1,
    origens: { [b.guid]: 1 },
  });
});
