import { expect, test } from "@playwright/test";
import {
  planejarFrente,
  dimensionarRecursos,
  organizarConcretagem,
} from "@/features/bim/frente-servico";
import { chaveCampo } from "@/features/bim/execucao";
import {
  distribuicaoIfc,
  itensDistribuicao,
  aditiva,
} from "@/features/bim/estatisticas-ifc";
import type { Elemento } from "@/features/bim/quantitativos";
import type { VinculoIfc } from "@/features/bim/avanco-ifc";
import type { LinhaOrcamentoIfc } from "@/features/bim/memorial-orcamento";
import { idsParaIsolar, foraDaVista } from "@/features/bim/vista-modelo";

const data = "2026-12-01T12:00:00Z";
const volume = {
  conjunto: "Qto_FootingBaseQuantities",
  nome: "NetVolume",
  valor: 1.5,
  unidade: "m³",
};
const contexto = {
  obra: "obra",
  sha: "a".repeat(64),
  orcamento: "orc",
  versao: 2,
  servico: chaveCampo(volume)!,
  unidade: "m³",
  financeiro: true,
};
const linha: LinhaOrcamentoIfc = {
  id: "linha",
  item: "2.1",
  codigo: "S",
  descricao: "Sapata",
  unidade: "m3",
  composicao_id: "comp",
  composicao_versao: data,
  atualizacaoComposicao: data,
  unidadeComposicao: "m³",
  quantidade: 180,
  preco: 600,
  recursos: [
    { nome: "Concreto C30", unidade: "m³", quantidade: 1.04 },
    { nome: "Fôrma", unidade: "m²", quantidade: 2 },
    { nome: "CA-50 Ø12,5 mm", unidade: "kg", quantidade: 42 },
    { nome: "Bomba", unidade: "H", quantidade: 2, categoria: "equipamento" },
    {
      nome: "Servente",
      unidade: "H",
      quantidade: 0.6,
      categoria: "mao_de_obra",
    },
    {
      nome: "Carpinteiro",
      unidade: "h",
      quantidade: 0.4,
      categoria: "mao_de_obra",
    },
  ],
};
function sapata(i: number): Elemento {
  const n = (i % 3) + 1;
  return {
    id: i,
    exp: i + 20,
    guid: String(i).padStart(22, "0"),
    nome: "Sapata " + i,
    local: "Térreo",
    nivel: "Térreo",
    tipo: "Tipo " + n,
    classe: "IfcFooting",
    campos: [{ ...volume, valor: 1.5 * n }],
    faces: 0,
    colide: false,
    caixas: [],
    materiais: ["Concreto", "Concreto", "Aço"],
  };
}
const itens = Array.from({ length: 53 }, (_, i) => sapata(i));
const vinculo = (e: Elemento, extras: Partial<VinculoIfc> = {}): VinculoIfc =>
  ({
    obra_id: "obra",
    sha: contexto.sha,
    orcamento_id: "orc",
    versao: 2,
    servico: contexto.servico,
    decisao: "conferir",
    guid: e.guid,
    quantidade: e.campos[0].valor,
    unidade: "m3",
    vigente: true,
    duplicado: false,
    item_id: "linha",
    composicao_id: "comp",
    composicao_versao: data,
    tarefa_id: "t",
    status: "concluido",
    aprovacao: "aprovado",
    ...extras,
  }) as VinculoIfc;

test("troca o isolamento da distribuição sem reexibir ocultos, pavimento filtrado ou peças sem geometria", () => {
  const tipos = itensDistribuicao(itens, "tipo", "Tipo 1");
  expect(tipos).toHaveLength(18);
  const grupos = new Map(
    distribuicaoIfc(itens, "tipo", undefined, new Set(tipos)),
  );
  expect(grupos.get("Tipo 1")?.isoladas).toBe(18);
  expect(grupos.get("Tipo 2")?.isoladas).toBeUndefined();
  expect(itensDistribuicao(itens, "material", "Concreto")).toHaveLength(53);
  const porId = new Map(itens.map((e) => [e.id!, e]));
  porId.set(4, { ...itens[4], nivel: "Superior" });
  const geometria = new Set(porId.keys());
  geometria.delete(7);
  const recorte = { ocultos: new Set([1]), nivel: "Térreo" };
  const isolados = idsParaIsolar(tipos, geometria, porId, recorte);
  expect(isolados.size).toBe(18);
  const novos = idsParaIsolar(
    itensDistribuicao(itens, "tipo", "Tipo 2"),
    geometria,
    porId,
    { ...recorte, isolados },
  );
  expect(novos.size).toBe(15);
  expect(
    [...novos].some(
      (id) => id === 1 || id === 4 || id === 7 || isolados.has(id),
    ),
  ).toBe(false);
  expect(foraDaVista(geometria, porId, recorte)).toEqual(new Set([1, 4]));
});

test("a frente usa a soma exata das peças e separa custo do serviço dos recursos diretos", () => {
  expect(planejarFrente(itens, linha, contexto, [])).toMatchObject({
    total: 157.5,
    custo: 94500,
    executado: undefined,
  });
  const parte = planejarFrente([itens[0], itens[14]], linha, contexto, [
    vinculo(itens[0]),
  ])!;
  expect(parte).toMatchObject({
    total: 6,
    executado: 1.5,
    semAprovacao: 4.5,
    custo: 3600,
    medidas: 2,
    vinculadas: 1,
  });
  const r = dimensionarRecursos(parte.semAprovacao, linha);
  expect(r.recursos[0].necessidade).toBeCloseTo(4.68);
  expect(r.recursos[1].necessidade).toBe(9);
  expect(r.recursos[2].necessidade).toBe(189);
  expect(r.trabalho).toEqual({ coeficiente: 1, horas: 4.5, rendimento: 1 });
});

test("somente aprovação da mesma parcela vigente reduz o saldo; agrupa tarefas sem repetir peças", () => {
  const [a, b, c, d] = itens;
  const f = planejarFrente([a, b, c, d], linha, contexto, [
    vinculo(a),
    vinculo(b),
    vinculo(c, { aprovacao: null, tarefa_id: "t2" }),
    vinculo(d, { status: "em_execucao", tarefa_id: "t3" }),
  ])!;
  expect(f.aprovadas).toBe(2);
  expect(f.executado).toBe(4.5);
  expect(f.tarefas).toHaveLength(3);
  expect(f.tarefas[0]).toMatchObject({ pecas: 2, quantidade: 4.5 });
  for (const mudanca of [
    { obra_id: "x" },
    { orcamento_id: "x" },
    { versao: 3 },
    { sha: "outra" },
    { servico: "elemento" },
    { tarefa_id: null },
  ]) {
    expect(
      planejarFrente([a], linha, contexto, [vinculo(a, mudanca)])?.executado,
    ).toBeUndefined();
  }
});

test("retira exclusões, divergências, outras linhas e GUIDs repetidos sem substituir por zero", () => {
  const [a, b, c, d, e, f, g, h, i, j] = itens;
  const frente = planejarFrente(
    [a, b, c, d, e, f, g, h, i, j, j],
    linha,
    contexto,
    [
      vinculo(a, { duplicado: true }),
      vinculo(b, { vigente: false }),
      vinculo(c, { decisao: "excluir" }),
      vinculo(d, { item_id: "outro" }),
      vinculo(e, { composicao_versao: null }),
      vinculo(f, { quantidade: 100 }),
      vinculo(g),
      vinculo(g),
      vinculo(h, { unidade: "m²" }),
      vinculo(i, { composicao_id: "outro" }),
    ],
  )!;
  expect(frente.fora).toEqual({
    invalidas: 2,
    divergentes: 7,
    outras: 1,
    excluidas: 1,
  });
  expect(frente.medidas).toBe(0);
  expect(frente.custo).toBeUndefined();
  expect(frente.executado).toBeUndefined();
});

test("recusa unidade e composição incompatíveis e omite o preço sem acesso financeiro", () => {
  for (const alteracao of [
    { composicao_versao: null },
    { atualizacaoComposicao: "2026-12-03T00:00:00Z" },
    { unidadeComposicao: "m²" },
    { unidade: "UN" },
  ]) {
    expect(
      planejarFrente(itens, { ...linha, ...alteracao }, contexto, []),
    ).toBeUndefined();
  }
  expect(
    planejarFrente(itens, linha, { ...contexto, financeiro: false }, []),
  ).toMatchObject({ total: 157.5, preco: undefined, custo: undefined });
  expect(
    planejarFrente(itens, { ...linha, preco: null }, contexto, [])?.custo,
  ).toBeUndefined();
});

test("sem coeficiente de mão de obra válido não presume produtividade", () => {
  expect(
    dimensionarRecursos(3, { ...linha, recursos: [] }).trabalho,
  ).toBeUndefined();
  const r = dimensionarRecursos(3, {
    ...linha,
    recursos: [
      ...linha.recursos!,
      {
        nome: "auxiliar",
        unidade: "dia",
        quantidade: 1,
        categoria: "mao_de_obra",
      },
      { nome: "areia", unidade: "m3", quantidade: -1 },
    ],
  });
  expect(r.invalidos).toBe(1);
  expect(r.trabalho).toBeUndefined();
});

test("arredonda viagens por concretagem sem inventar capacidade ou duplicar um resto decimal", () => {
  expect(organizarConcretagem(162.24, 8, 20)).toMatchObject({
    etapas: 9,
    viagens: 25,
    finais: 1,
  });
  expect(organizarConcretagem(20, 8, 10)?.viagens).toBe(4);
  expect(organizarConcretagem(20, 8)?.viagens).toBe(3);
  expect(organizarConcretagem(0.1 + 0.2, 0.1, 0.1)?.viagens).toBe(3);
  for (const n of [0, -1, NaN, Infinity])
    expect(organizarConcretagem(10, n)).toBeUndefined();
});

test("massa de aço por bitola usa somente pesos da propriedade escolhida e não deduz peso do comprimento", () => {
  const kg = {
    conjunto: "Qto_ReinforcingElementBaseQuantities",
    nome: "NetWeight",
    valor: 12,
    unidade: "kg",
  };
  const barras = itens.slice(0, 3).map((e, i) => ({
    ...e,
    tipo: "CA-50",
    classe: "IfcReinforcingBar",
    campos: [
      {
        ...kg,
        nome: "NominalDiameter",
        valor: i === 1 ? 16 : 12.5,
        unidade: "mm",
      },
      ...(i === 2 ? [] : [kg]),
    ],
  }));
  expect(aditiva(kg)).toBe(true);
  expect(distribuicaoIfc(barras, "bitola", chaveCampo(kg))).toEqual([
    ["Ø 12,5 mm · CA-50", { quantidade: 2, medidos: 1, soma: 12 }],
    ["Ø 16 mm · CA-50", { quantidade: 1, medidos: 1, soma: 12 }],
  ]);
});
