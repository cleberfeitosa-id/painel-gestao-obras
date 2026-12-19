import { test, expect } from "@playwright/test";
import {
  atributos,
  alternativas,
  buscarOpcoes,
  preFiltrar,
  refinar,
  type Linha,
} from "@/features/bim/filtros-explorador";
import { normalizar, type Elemento } from "@/features/bim/quantitativos";

function linha(
  exp: number,
  local: string,
  dn: number,
  sistema: string,
  classe = "IfcPipeSegment",
): Linha {
  const e: Elemento = {
    exp,
    guid: String(exp).padStart(22, "0"),
    local,
    nivel: local === "Térreo" ? "0 m" : "3 m",
    tipo: "Série R",
    classe,
    nome: "Tubo",
    materiais: ["PVC"],
    campos: [
      { nome: "DN", valor: dn, conjunto: "Referência" },
      { nome: "Sistema", valor: sistema, conjunto: "Rede" },
    ],
    caixas: [],
    faces: 0,
    colide: false,
  };
  return {
    e,
    texto: normalizar(`${local} ${sistema} #${exp}`),
    campos: atributos(e, "Hidráulica"),
  };
}
const dados = [
  linha(1, "Térreo", 25, "Água fria"),
  linha(2, "Térreo", 25, "Água quente"),
  linha(3, "Piso 1", 250, "Água quente"),
  linha(4, "Piso 1", 25, "Água quente"),
  linha(5, "Piso 1", 25, "Água quente", "IfcPipeFitting"),
];
const rotulo = (s: string) => s;
test("a busca inclui luvas com DN próprio, nunca DN 250; classe Tubulações continua restrita", () => {
  const base = preFiltrar(dados, "quente agua");
  expect(
    refinar(base, { dn: "DN 25", local: "Piso 1" }).map((l) => l.e.exp),
  ).toEqual([4, 5]);
  expect(
    refinar(base, {
      dn: "DN 25",
      local: "Piso 1",
      classe: "IfcPipeSegment",
    }).map((l) => l.e.exp),
  ).toEqual([4]);
  expect(refinar(dados, {})).toHaveLength(5);
});
test("a contagem de uma opção ignora apenas a própria escolha, mantendo os outros filtros", () => {
  const f = { dn: "DN 25", sistema: "Água quente", local: "Piso 1" };
  expect(
    alternativas(dados, f, "local", rotulo).map((o) => [o.nome, o.n]),
  ).toEqual([
    ["Piso 1", 2],
    ["Térreo", 1],
  ]);
  expect(alternativas(dados, f, "dn", rotulo).map((o) => o.nome)).toEqual([
    "DN 25",
    "DN 250",
  ]);
  expect(refinar(dados, f)).toHaveLength(2);
});
test("uma escolha incompatível permanece visível com zero para poder ser removida", () => {
  const f = { dn: "DN 250", sistema: "Água fria" };
  expect(refinar(dados, f)).toHaveLength(0);
  expect(alternativas(dados, f, "dn", rotulo)).toContainEqual({
    nome: "DN 250",
    id: "DN 250",
    n: 0,
  });
});
test("listas longas têm busca por id ou nome sem acentos e com ordenação natural", () => {
  const op = alternativas(dados, {}, "classe", (s) =>
    s === "IfcPipeFitting" ? "Conexões" : "Tubulações",
  );
  expect(buscarOpcoes(op, "tubulacoes")[0].n).toBe(4);
  expect(buscarOpcoes(op, "IfcPipeFitting")[0].n).toBe(1);
  expect(buscarOpcoes(op, "nao existe")).toEqual([]);
});

import { classeSalva, facetasRede } from "@/features/bim/filtros-explorador";
import { rede, consultaRede } from "@/features/bim/rede-elemento";
import {
  buscarResumo,
  exportarResumo,
  linhasResumo,
} from "@/features/bim/resumo-tabela";
const prop = (
  nome: string,
  valor: number | string,
  unidade?: string,
  conjunto = "Pset",
) => ({ nome, valor, unidade, conjunto });
function conexao(
  exp: number,
  campos: Elemento["campos"],
  classe = "IfcPipeFitting",
): Linha {
  const e = { ...dados[0].e, classe, exp, campos, nome: "Peça", tipo: "Teste" };
  return { e, texto: "", campos: atributos(e, "Hidráulica") };
}
const red = conexao(6, [
  prop("NominalDiameter1", 0.032, "m"),
  prop("Diâmetro Nominal 2", 25, "mm"),
  prop("DN3", 25),
  prop("SystemType", "Água quente / Esgoto"),
]);
const luva = conexao(7, [prop("DN", 25), prop("Sistema", "Água Quente")]);
const pecas = [red, luva];
test("ramais iguais não duplicam peças; a combinação considerada não depende da ordem", () => {
  expect(alternativas(pecas, {}, "dn", rotulo).map((o) => [o.id, o.n])).toEqual(
    [
      ["DN 25", 2],
      ["DN 32", 1],
    ],
  );
  expect(refinar(pecas, { dn: "DN 25", sistema: "Esgoto" })).toEqual([red]);
  expect(refinar(pecas, { dn: "DN 25", sistema: "Água Quente" })).toHaveLength(
    2,
  );
  expect(refinar(pecas, { dn: "DN 25", combinacao: "DN 25" })).toEqual([luva]);
  expect(consultaRede("DN 25 x 32 água").rotulo).toBe("DN 32 × 25");
  expect(rede(conexao(8, [prop("DN", "DN 25 x 32 mm")]).e).dn).toBe(
    "DN 32 × 25",
  );
  expect(
    facetasRede(
      pecas.map((l) => l.e),
      {},
    ),
  ).toContain("combinacao");
});
test("não inventa DN por diâmetro externo, descrição ou escala sem procedência; polegada fica em campo próprio", () => {
  const x = conexao(
    9,
    [
      prop("Diâmetro Externo", 25, "mm"),
      prop("Bitola", '3/4"'),
      prop("Descrição", "DN 50"),
      prop("DN", 25 / 304.8),
    ],
    "IfcValve",
  );
  expect(rede(x.e)).toMatchObject({ dn: "Sem DN", comercial: '3/4"' });
  expect(facetasRede([x.e], {})).toEqual(["comercial"]);
  expect(
    rede(conexao(10, [prop("DN", 25 / 304.8, undefined, "Revit_Parameters")]).e)
      .fonte,
  ).toContain("inferida");
  expect(facetasRede([conexao(11, [], "IfcWall").e], {})).toEqual([]);
  const conflito = conexao(12, [
    prop("DN", 40),
    prop("NominalDiameter", 50, "mm"),
  ]);
  expect(refinar([conflito], { dn: "DN 40" })).toHaveLength(0);
  expect(rede(conflito.e).dn).toBe("DN conflitante");
});
test("preserva consultas antigas de tubos e aceita novas consultas transversais", () => {
  const antes = { classe: "", busca: "DN 25" };
  expect(classeSalva(antes)).toBe("IfcPipeSegment");
  expect(classeSalva({ ...antes, redes: true })).toBe("");
  expect(
    classeSalva({ ...antes, busca: "", criterios: { sistema: "Água Quente" } }),
  ).toBe("IfcPipeSegment");
  expect(classeSalva({ ...antes, busca: "Lavatório" })).toBe("");
});
test("tabela e CSV não fundem especificações do mesmo tipo nem multiplicam peças", () => {
  const fonte = {
    pecas: pecas.map((x) => x.e),
    servico: "elemento" as const,
    regra: "Contar",
  };
  const result = buscarResumo(fonte, "DN25");
  const linhas = linhasResumo(result, "tipo");
  expect(linhas).toHaveLength(2);
  expect(linhasResumo(buscarResumo(fonte, "DN 25 × 32"), "peca")).toHaveLength(
    1,
  );
  for (const por of ["tipo", "peca"] as const) {
    const csv = exportarResumo(fonte, por, linhasResumo(result, por), "rev");
    expect(csv).toContain("32 × 25");
    expect(csv.split("\r\n")).toHaveLength(3);
  }
});
