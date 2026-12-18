import { unidadeOrcamento as un } from "@/features/bim/correspondencia-orcamento";
import { valido, type VinculoIfc } from "@/features/bim/avanco-ifc";
import type { ConferenciaDetalhada } from "@/features/bim/evidencias-memorial";
import type { Servico } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";
import type {
  MemorialPdf,
  ServicoPdf,
} from "@/features/bim/memorial-projetista";
import {
  aplicarRevisao,
  numero,
  compativel,
  prepararParcelas,
  type CatalogoIfc,
  type FonteMemorial,
  type LinhaOrcamentoIfc,
  type Parcela,
} from "@/features/bim/memorial-orcamento";

function agrupar<T>(lista: T[], chave: (v: T) => string) {
  const mapa = new Map<string, T[]>();
  for (const valor of lista) {
    const k = chave(valor);
    const grupo = mapa.get(k);
    if (grupo) grupo.push(valor);
    else mapa.set(k, [valor]);
  }
  return mapa;
}

// Recalcular somente os pares peca/regra vinculados. Processar o inventario
// completo para cada propriedade Qto seria caro e geraria falsas sugestoes.
export function consolidarModelo(
  fonte: FonteMemorial,
  cat: CatalogoIfc,
  modelo: Elemento[],
  registros: VinculoIfc[],
) {
  const elementos = agrupar(modelo, (e) => e.guid);
  const regras = agrupar(
    registros.filter(
      (v) =>
        v.obra_id === fonte.obra.id &&
        v.sha === fonte.sha &&
        v.orcamento_id === cat.atual.id &&
        v.versao === cat.atual.versao &&
        v.decisao === "conferir",
    ),
    (v) => v.servico,
  );
  const parcelas: Parcela[] = [];
  let semOrigem = 0;
  for (const [regra, lote] of regras) {
    if (
      !["elemento", "reboco", "caixa42"].includes(regra) &&
      !regra.startsWith("campo:")
    ) {
      semOrigem += lote.length;
      continue;
    }
    const pecas: Elemento[] = [];
    for (const v of lote) {
      const achadas = elementos.get(v.guid);
      if (achadas?.length === 1) pecas.push(achadas[0]);
      else semOrigem++;
    }
    const bases = prepararParcelas(pecas, regra as Servico, cat);
    parcelas.push(...aplicarRevisao(bases, cat, new Map(), lote));
  }
  return { parcelas, semOrigem };
}

export function podeSimular(p: Parcela) {
  return (
    !!p.calculo &&
    !p.bloqueado &&
    p.situacao === "Revisar" &&
    !p.item &&
    (!p.vinculo || p.vinculo.decisao === "restaurar")
  );
}

// A previa manual nao publica vinculos nem depende de uma composicao ja
// cadastrada. Se houver composicao, manter as verificacoes de vigencia.
export function aceitaSimulacao(l: LinhaOrcamentoIfc, unidade: string) {
  return (
    !!unidade &&
    unidade !== "%" &&
    un(l.unidade) === unidade &&
    (!l.composicao_id || compativel(l, unidade))
  );
}

const normal = (s?: string | null) => s?.trim().toUpperCase() || "";
function conferirPdf(
  l: LinhaOrcamentoIfc,
  mesmoNumero: ServicoPdf[],
  unico: boolean,
) {
  if (!normal(l.item) || !unico || mesmoNumero.length > 1)
    return { alerta: "Numeração ausente ou repetida" };
  const p = mesmoNumero[0];
  if (!p) return { alerta: "Não localizado no PDF" };
  if (!normal(l.codigo) || normal(l.codigo) !== normal(p.codigo))
    return { alerta: "Código diferente ou ausente" };
  if (l.fontePlanilha && normal(l.fontePlanilha) !== normal(p.fonte))
    return { alerta: "Fonte diferente" };
  if (!un(l.unidade) || un(l.unidade) !== un(p.unidade))
    return { alerta: "Unidade diferente" };
  if (p.quantidade === null)
    return { alerta: "Percentual · conferir escala", percentual: p };
  const texto = (v: string | null) => normal(v).replace(/\s+/g, " ");
  return {
    pdf: p,
    alerta:
      texto(l.descricao) !== texto(p.descricao)
        ? "Descrições diferentes · conferir escopo"
        : undefined,
  };
}

function delta(a?: number | null, b?: number | null) {
  if (a == null || b == null) return;
  const d = a - b;
  return Math.abs(d) < 1e-9 ? 0 : Number(d.toPrecision(15));
}

type Origem = "Equipe" | "Rascunho" | "Sugestão" | "Simulação";
type ParcelaIncluida = { p: Parcela; origem: Origem; quantidade: number };
export type LinhaCalculo = {
  bloco: string;
  pavimento: string;
  ambiente: string;
  tipo: string;
  dimensoes: string;
  formula: string;
  origem: Origem;
  quantidade: number;
  total: number;
  pecas: Parcela[];
};
// Cotas sao evidencias para conferencia. Nao reconstruir o volume liquido
// multiplicando tres dimensoes: podem existir recortes ou vazios.
const cotas: Record<string, string> = {
  length: "Comp.",
  comprimento: "Comp.",
  width: "Larg.",
  largura: "Larg.",
  height: "Alt.",
  altura: "Alt.",
  depth: "Prof.",
  profundidade: "Prof.",
  thickness: "Esp.",
  espessura: "Esp.",
  diameter: "Ø",
  nominaldiameter: "Ø nominal",
  diâmetro: "Ø",
  barlength: "Comp. da barra",
};
function cotasIfc(e: Elemento) {
  const medidas = new Map<string, string | undefined>();
  for (const c of e.campos) {
    const nome = cotas[c.nome.trim().toLowerCase()];
    if (
      typeof nome !== "string" ||
      !/^(?:m|cm|mm)$/.test(c.unidade ?? "") ||
      typeof c.valor !== "number" ||
      !Number.isFinite(c.valor) ||
      c.valor <= 0
    )
      continue;
    const valor = `${numero(c.valor)} ${c.unidade}`;
    medidas.set(
      nome,
      medidas.has(nome) && medidas.get(nome) !== valor ? undefined : valor,
    );
  }
  return [...medidas]
    .sort()
    .flatMap(([nome, v]) => (v ? [`${nome} ${v}`] : []))
    .join(" · ");
}
// Somar os produtos por grupo, nao acumular centenas de vezes o mesmo decimal.
function soma(valores: number[]) {
  return Number(valores.reduce((s, v) => s + v, 0).toPrecision(15));
}
function memoria(parcelas: ParcelaIncluida[]) {
  const contas = new Map<string, LinhaCalculo>();
  const aprovadas: number[] = [];
  for (const { p, origem, quantidade } of parcelas) {
    const bloco = p.elemento.origem || "Origem não identificada";
    const pavimento = p.pavimento,
      ambiente = p.ambiente;
    const tipo = p.elemento.tipo || p.identidade.titulo;
    const formula = p.calculo!.formula;
    const dimensoes = cotasIfc(p.elemento);
    const chave = JSON.stringify([
      bloco,
      pavimento,
      ambiente,
      tipo,
      dimensoes,
      origem,
      formula,
      quantidade,
    ]);
    let conta = contas.get(chave);
    if (!conta) {
      conta = {
        bloco,
        pavimento,
        ambiente,
        tipo,
        dimensoes,
        formula,
        origem,
        quantidade,
        total: 0,
        pecas: [],
      };
      contas.set(chave, conta);
    }
    conta.pecas.push(p);
    conta.total = conta.pecas.length * quantidade;
    if (origem === "Equipe") {
      const v = p.vinculo!;
      if (v.tarefa_id && v.status === "concluido" && v.aprovacao === "aprovado")
        aprovadas.push(quantidade);
    }
  }
  const linhas = [...contas.values()];
  const locais = agrupar(linhas, (c) =>
    [c.bloco, c.pavimento, c.ambiente].join(" · "),
  );
  return {
    total: soma(linhas.map((c) => c.total)),
    equipe: soma(
      linhas.filter((c) => c.origem === "Equipe").map((c) => c.total),
    ),
    aprovado: aprovadas.length ? soma(aprovadas) : undefined,
    pecas: parcelas.length,
    locais: Array.from(locais, ([local, contas]) => ({
      local,
      contas,
      subtotal: soma(contas.map((c) => c.total)),
    })).sort((a, b) =>
      a.local.localeCompare(b.local, "pt-BR", { numeric: true }),
    ),
  };
}

export function compararMemorial(
  f: FonteMemorial,
  cat: CatalogoIfc,
  parcelas: Parcela[],
  ref?: MemorialPdf,
  simular?: string,
) {
  const linhas = new Map(cat.linhas.map((l) => [l.id, l]));
  const alvo = simular && linhas.get(simular);
  const fora = new Map<string, Parcela[]>();
  const candidatos: { linha: LinhaOrcamentoIfc; parcela: ParcelaIncluida }[] =
    [];
  function rejeitar(p: Parcela, motivo: string) {
    const lista = fora.get(motivo);
    if (lista) lista.push(p);
    else fora.set(motivo, [p]);
  }
  for (const p of parcelas) {
    const v = p.vinculo;
    const calc = p.calculo;
    const sim = alvo && podeSimular(p) && aceitaSimulacao(alvo, calc!.unidade);
    const l = sim ? alvo : p.linha && linhas.get(p.linha.id);
    if (
      !l ||
      !calc ||
      p.bloqueado ||
      p.situacao === "Excluído" ||
      (!sim && (p.situacao === "Revisar" || p.parcela !== calc.quantidade)) ||
      (!sim && !compativel(l, calc.unidade))
    ) {
      rejeitar(p, p.justificativa);
      continue;
    }
    if (
      v &&
      v.decisao !== "restaurar" &&
      (!valido(v) ||
        v.guid !== p.elemento.guid ||
        v.obra_id !== f.obra.id ||
        v.orcamento_id !== cat.atual.id ||
        v.versao !== cat.atual.versao ||
        v.sha !== f.sha ||
        v.item_id !== l.id ||
        v.composicao_id !== l.composicao_id ||
        v.composicao_versao !== l.atualizacaoComposicao ||
        v.quantidade !== calc.quantidade ||
        un(v.unidade) !== calc.unidade)
    ) {
      rejeitar(p, "Vínculo, composição ou medida divergente");
      continue;
    }
    const origem: Origem = sim
      ? "Simulação"
      : p.situacao === "Sugerido"
        ? "Sugestão"
        : v?.decisao === "conferir"
          ? "Equipe"
          : "Rascunho";
    candidatos.push({
      linha: l,
      parcela: { p, origem, quantidade: calc.quantidade },
    });
  }
  // Uma mesma peca pode atender a servicos diferentes, nunca duas vezes ao mesmo item.
  const porId = agrupar(candidatos, (c) => c.linha.id);
  const porItem = agrupar(cat.linhas, (l) => normal(l.item));
  const refs = agrupar(ref?.servicos ?? [], (r) => normal(r.item));
  const usados = new Set<ServicoPdf>();
  const itens = cat.linhas.map((linha) => {
    const validas: ParcelaIncluida[] = [];
    for (const grupo of agrupar(
      porId.get(linha.id) ?? [],
      (c) => c.parcela.p.elemento.guid,
    ).values()) {
      if (grupo.length === 1) validas.push(grupo[0].parcela);
      else
        for (const c of grupo)
          rejeitar(c.parcela.p, "Peça repetida no mesmo item");
    }
    const conta = validas.length ? memoria(validas) : undefined;
    const num = normal(linha.item);
    const { alerta, pdf, percentual } = ref
      ? conferirPdf(linha, refs.get(num) ?? [], porItem.get(num)?.length === 1)
      : {};
    if (pdf) usados.add(pdf);
    const orcado =
      Number.isFinite(linha.quantidade) && un(linha.unidade) !== "%"
        ? linha.quantidade
        : undefined;
    return {
      linha,
      evidencia: undefined as ConferenciaDetalhada | undefined,
      conta,
      orcado,
      pdf,
      percentual,
      alerta,
      deltaOrcado: delta(conta?.total, orcado),
      deltaPdf: delta(conta?.total, pdf?.quantidade),
      deltaProjeto: delta(pdf?.quantidade, orcado),
    };
  });
  return {
    itens,
    fora,
    comparados: usados.size,
    semPar: ref?.servicos.filter((s) => !usados.has(s)) ?? [],
  };
}
export type Comparativo = ReturnType<typeof compararMemorial>;
export type ItemComparado = Comparativo["itens"][number];
