import { z } from "zod";
import {
  ambienteIfc,
  projetado,
  rotuloAmbiente,
  type VinculoIfc,
} from "@/features/bim/avanco-ifc";
import { composicaoDesatualizada } from "@/lib/orcamento/vinculo";
import {
  identificarElemento,
  sugerirVinculos,
  unidadeOrcamento,
  type ItemOrcamentoIfc,
  type SugestaoIfc,
} from "@/features/bim/correspondencia-orcamento";
import { chaveCampo, previsto, type Servico } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";

export type LinhaOrcamentoIfc = ItemOrcamentoIfc & {
  fontePlanilha?: string;
  preco: number | null;
  composicao_versao: string | null;
  atualizacaoComposicao?: string;
  coeficientes?: string[];
  recursos?: {
    nome: string;
    unidade: string;
    quantidade: number;
    categoria?: string;
    auxiliar?: boolean;
  }[];
};
type Orcamento = {
  id: string;
  nome: string;
  versao: number;
  atualizado_em: string;
};
export type CatalogoIfc = {
  usuario: string;
  responsavel?: string;
  lista: Orcamento[];
  atual: Orcamento;
  linhas: LinhaOrcamentoIfc[];
  revisao: string;
};
export type FonteMemorial = {
  obra: { id: string; nome: string };
  modelo: string;
  sha: string;
  servico: Servico;
  recorte: string;
};

export const VERSAO_REGRA = "ifc-1";
export const numero = (valor: number) =>
  valor.toLocaleString("pt-BR", { maximumFractionDigits: 12 });
export const moeda = (valor: number) =>
  valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function referenciaLinha(item: ItemOrcamentoIfc) {
  return (
    [item.item, item.codigo, item.grupo].filter(Boolean).join(" · ") ||
    "Linha sem código"
  );
}

export function chaveRascunho(
  fonte: Omit<FonteMemorial, "recorte">,
  cat: CatalogoIfc,
) {
  return [
    VERSAO_REGRA,
    cat.usuario,
    fonte.obra.id,
    fonte.sha,
    cat.atual.id,
    cat.revisao,
    fonte.servico,
  ].join(":");
}

// So identificadores. O cliente jamais fornece precos, quantidades ou regras.
const escolhas = z
  .array(
    z.tuple([
      z.string().regex(/^[0-3][a-zA-Z0-9_$]{21}$/),
      z.string().uuid().nullable(),
    ]),
  )
  .max(100000);
export type Escolhas = Map<string, string | null>;
export function lerRascunho(valor: string | null): Escolhas {
  if (!valor) return new Map();
  const pares = escolhas.parse(JSON.parse(valor));
  const revisao = new Map(pares);
  if (revisao.size !== pares.length) throw Error("Duplicidade no rascunho");
  return revisao;
}

export function medidaParcela(e: Elemento, servico: Servico) {
  const q = previsto(e, servico);
  if (q === undefined || !Number.isFinite(q) || q <= 0) return;
  if (servico === "elemento")
    return { quantidade: 1, unidade: "UN", formula: "1 peça × 1 UN = 1 UN" };
  if (servico === "reboco") {
    if (e.area === undefined || e.faces <= 0) return;
    return {
      quantidade: q,
      unidade: "m²",
      formula:
        (e.fonte || "Área de parede") +
        " · " +
        numero(e.area) +
        " m² × " +
        e.faces +
        " camada(s) = " +
        numero(q) +
        " m²",
    };
  }
  if (servico === "caixa42") {
    if (
      e.caixas.some(
        (c) => !Number.isSafeInteger(c.valor) || Number(c.valor) < 0,
      )
    )
      return;
    return {
      quantidade: q,
      unidade: "UN",
      formula:
        "Caixas 4×2 · (" +
        e.caixas.map((c) => c.valor).join(" + ") +
        ") UN = " +
        numero(q) +
        " UN",
    };
  }
  const campo = e.campos.find((c) => chaveCampo(c) === servico);
  const unidade = unidadeOrcamento(campo?.unidade);
  if (!campo || !unidade || (unidade === "UN" && !Number.isSafeInteger(q)))
    return;
  return {
    quantidade: q,
    unidade,
    formula:
      campo.conjunto +
      "." +
      campo.nome +
      (campo.conjunto === "IfcPile · extrusão circular" &&
      campo.nome === "Comprimento modelado"
        ? " (Depth, não perfuração)"
        : "") +
      " · " +
      numero(q) +
      " " +
      campo.unidade +
      " = " +
      numero(q) +
      " " +
      unidade,
  };
}

export function prepararParcelas(
  itens: Elemento[],
  servico: Servico,
  catalogo: CatalogoIfc,
) {
  return sugerirVinculos(itens, catalogo.linhas).map((s) => {
    const identidade = identificarElemento(s.elemento);
    const manual = medidaParcela(s.elemento, servico);
    // Uma consulta de area, caixas ou Qto nao herda a regra de contagem da peca.
    const base: SugestaoIfc =
      servico === "elemento" || s.bloqueado
        ? s
        : {
            elemento: s.elemento,
            bloqueado: false,
            regra: "manual",
            item: null,
            quantidade: null,
            unidade: null,
            motivo: manual
              ? "Escolha a linha correspondente à medida selecionada."
              : "Medida ausente, inválida ou repetida.",
          };
    const calculo =
      base.item && base.quantidade && base.unidade && base.formula
        ? {
            quantidade: base.quantidade,
            unidade: base.unidade,
            formula: base.formula,
          }
        : manual;
    return {
      ...base,
      identidade,
      calculo: base.bloqueado ? undefined : calculo,
    };
  });
}

type Base = ReturnType<typeof prepararParcelas>[number];
export function compativel(linha: LinhaOrcamentoIfc, unidade: string) {
  return (
    !!linha.composicao_id &&
    !composicaoDesatualizada(
      linha.composicao_versao,
      linha.atualizacaoComposicao,
    ) &&
    unidadeOrcamento(linha.unidade) === unidade &&
    unidadeOrcamento(linha.unidadeComposicao) === unidade
  );
}
export type Situacao = "Sugerido" | "Conferido" | "Revisar" | "Excluído";
export type Parcela = Base & {
  ambiente: string;
  pavimento: string;
  vinculo?: VinculoIfc;
  avanco: number;
  linha?: LinhaOrcamentoIfc;
  situacao: Situacao;
  justificativa: string;
  parcela: number;
};

export function aplicarRevisao(
  bases: Base[],
  catalogo: CatalogoIfc,
  rascunho: Escolhas,
  compartilhados: VinculoIfc[] = [],
): Parcela[] {
  const linhas = new Map(catalogo.linhas.map((l) => [l.id, l]));
  const atuais = new Map(compartilhados.map((v) => [v.guid, v]));
  return bases.map((b) => {
    const vinculo = b.bloqueado ? undefined : atuais.get(b.elemento.guid);
    const decisao = b.bloqueado
      ? undefined
      : !vinculo
        ? rascunho.get(b.elemento.guid)
        : vinculo.decisao === "restaurar"
          ? undefined
          : vinculo.item_id;
    const id = decisao ?? b.item?.id;
    const alvo = id ? linhas.get(id) : undefined;
    const conflito =
      vinculo?.decisao === "conferir" &&
      (!vinculo.vigente ||
        vinculo.duplicado ||
        vinculo.quantidade !== b.calculo?.quantidade ||
        vinculo.composicao_id !== alvo?.composicao_id);
    const linha =
      !conflito && alvo && b.calculo && compativel(alvo, b.calculo.unidade)
        ? alvo
        : undefined;
    const situacao =
      decisao === null
        ? "Excluído"
        : !linha
          ? "Revisar"
          : decisao
            ? "Conferido"
            : "Sugerido";
    const justificativa = conflito
      ? vinculo.duplicado
        ? "Vínculo duplicado em outro serviço ou modelo. Revise a origem."
        : "Tarefa, composição ou quantidade mudou. Confira novamente."
      : decisao === null
        ? "Retirado da prévia. " + b.motivo
        : id && !linha
          ? alvo &&
            composicaoDesatualizada(
              alvo.composicao_versao,
              alvo.atualizacaoComposicao,
            )
            ? "Composição desatualizada ou sem versão. Confira o vínculo no orçamento."
            : "Linha ou unidade incompatível. Revise o vínculo."
          : decisao && decisao !== b.item?.id
            ? "Escolha manual. " + b.motivo
            : b.motivo;
    return {
      ...b,
      ambiente: vinculo?.ambiente || ambienteIfc(b.elemento),
      pavimento:
        vinculo?.pavimento ||
        b.elemento.local ||
        b.elemento.nivel ||
        "Sem pavimento",
      vinculo,
      avanco: vinculo && linha ? projetado(vinculo) : 0,
      linha,
      situacao,
      justificativa,
      parcela: linha && decisao !== null ? b.calculo!.quantidade : 0,
    };
  });
}

export type GrupoMemorial = {
  local: string;
  totalServico: number;
  avanco: number;
  chave: string;
  linha?: LinhaOrcamentoIfc;
  parcelas: Parcela[];
  total: number;
  conferido: number;
};

// Um recorte pode mudar durante a edicao ao receber decisoes de outra aba.
export function revisaoParcelas(parcelas: Parcela[]) {
  return JSON.stringify(
    parcelas.map((p) => [p.elemento.guid, p.vinculo?.sequencia ?? 0]),
  );
}

export function agruparMemorial(parcelas: Parcela[], porAmbiente = true) {
  const grupos = new Map<string, GrupoMemorial>();
  const porServico = new Map<string, number>();
  for (const p of parcelas) {
    const local = porAmbiente ? rotuloAmbiente(p.pavimento, p.ambiente) : "";
    const chave = JSON.stringify([
      porAmbiente ? [p.pavimento, p.ambiente] : null,
      p.linha?.id ?? p.justificativa,
    ]);
    let grupo = grupos.get(chave);
    if (!grupo) {
      grupo = {
        chave,
        local,
        totalServico: 0,
        avanco: 0,
        linha: p.linha,
        parcelas: [],
        total: 0,
        conferido: 0,
      };
      grupos.set(chave, grupo);
    }
    grupo.parcelas.push(p);
    grupo.total += p.parcela;
    if (p.linha)
      porServico.set(p.linha.id, (porServico.get(p.linha.id) ?? 0) + p.parcela);
    grupo.avanco += p.avanco;
    if (p.situacao === "Conferido") grupo.conferido += p.parcela;
  }
  for (const grupo of grupos.values())
    if (grupo.linha) grupo.totalServico = porServico.get(grupo.linha.id) ?? 0;
  return Array.from(grupos.values()).sort(
    (a, b) =>
      a.local.localeCompare(b.local, "pt-BR", { numeric: true }) ||
      Number(!!b.linha) - Number(!!a.linha) ||
      b.parcelas.length - a.parcelas.length,
  );
}

export function equacao(g: GrupoMemorial) {
  if (!g.linha) return "Fora da soma";
  const u = unidadeOrcamento(g.linha.unidade);
  const termos = new Map<number, number>();
  for (const p of g.parcelas)
    if (p.parcela) termos.set(p.parcela, (termos.get(p.parcela) ?? 0) + 1);
  const expressao =
    termos.size > 6
      ? "Soma de " + g.parcelas.filter((p) => p.parcela).length + " parcelas"
      : Array.from(termos, ([q, n]) => n + " × " + numero(q) + " " + u).join(
          " + ",
        );
  return (
    (expressao || "Sem parcelas incluídas") + " = " + numero(g.total) + " " + u
  );
}
