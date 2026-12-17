"use server";

import { buscarTodasLinhas } from "@/lib/supabase/paginacao";
import { unidade } from "@/components/compras/nota-fiscal";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import type { SaldoInsumoIfc } from "@/lib/supabase/database.types";
import {
  cabecalhoNfe,
  hashXml,
  produtoNfe,
} from "@/components/compras/integracao-ifc";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

type Resultado = { erro?: string };

async function verificarFinanceiro(): Promise<Resultado | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };
  const { data: perfil } = await supabase
    .from("perfis")
    .select("papel, pode_editar_financeiro, ativo")
    .eq("id", user.id)
    .single();
  if (
    !perfil?.ativo ||
    (perfil.papel !== "admin" && perfil.papel !== "gestor") ||
    (perfil.papel === "gestor" && perfil.pode_editar_financeiro !== true)
  ) {
    return { erro: "Voce nao tem permissao para gerenciar compras." };
  }
  return null;
}

// --- Schemas ---

const itemSchema = z.object({
  orcamentoItemId: z.string().uuid().nullable().optional(),
  composicaoId: z.string().uuid().nullable().optional(),
  composicaoComponenteId: z.string().uuid().nullable().optional(),
  codigoInsumo: z.string().trim().max(80).nullable().optional(),
  descricao: z.string().trim().min(1).max(300),
  unidade: z.string().trim().min(1).max(20),
  quantidade: z.number().positive().max(1_000_000_000),
  valorUnitario: z.number().min(0).max(1_000_000_000),
  categoria: z
    .enum(["mao_de_obra", "material", "equipamento", "outro"])
    .nullable()
    .optional(),
  coeficiente: z.number().min(0).max(1_000_000_000).nullable().optional(),
});

const compraSchema = z.object({
  obraId: z.string().uuid(),
  fornecedor: z.string().trim().max(200).nullable().optional(),
  documento: z.string().trim().max(100).nullable().optional(),
  dataCompra: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  observacao: z.string().trim().max(1000).nullable().optional(),
  itens: z.array(itemSchema).min(1).max(500),
});

const atualizarCompraSchema = compraSchema.extend({
  compraId: z.string().uuid(),
});

// --- Actions ---

export type InsumoCompra = {
  componenteId: string;
  orcamentoItemId: string;
  orcamentoCodigo: string | null;
  orcamentoDescricao: string | null;
  quantidadeComposicao: number;
  quantidadePrevista: number;
  valorPrevisto: number;
  codigo: string | null;
  nome: string;
  unidade: string;
  coeficiente: number;
  custoUnitario: number;
  composicaoId: string;
  composicaoCodigo: string | null;
  composicaoNome: string;
  categoria: "mao_de_obra" | "material" | "equipamento" | "outro";
  quantidadeReal: number;
  valorUnitarioReal: number;
  quantidadeComprada: number;
  valorComprado: number;
  comprasAnteriores: CompraAnterior[];
};

export type CompraAnterior = {
  id: string;
  dataCompra: string;
  fornecedor: string | null;
  documento: string | null;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
};

export async function buscarInsumosCompra(
  obraId: string,
  termo: string,
): Promise<Resultado & { insumos?: InsumoCompra[] }> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  const obraValidada = z.string().uuid().safeParse(obraId);
  if (!obraValidada.success) return { erro: "Obra invalida." };
  const termoValidado = z.string().trim().max(100).safeParse(termo);
  if (!termoValidado.success) return { erro: "Termo de busca muito longo." };
  if (!termoValidado.data) return { insumos: [] };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "buscar_insumos_compra_hierarquicos",
    { p_obra_id: obraValidada.data, p_termo: termoValidado.data },
  );
  if (error) return { erro: "Erro ao buscar insumos." };
  return {
    insumos: (data ?? []).map((item: Record<string, unknown>) => ({
      componenteId: item.componente_id as string,
      orcamentoItemId: item.orcamento_item_id as string,
      orcamentoCodigo: item.orcamento_codigo as string | null,
      orcamentoDescricao: item.orcamento_descricao as string | null,
      quantidadeComposicao: item.quantidade_composicao as number,
      quantidadePrevista: item.quantidade_prevista as number,
      valorPrevisto: item.valor_previsto as number,
      codigo: item.codigo as string | null,
      nome: item.nome as string,
      unidade: item.unidade as string,
      coeficiente: item.coeficiente as number,
      custoUnitario: item.custo_unitario as number,
      composicaoId: item.composicao_id as string,
      composicaoCodigo: item.composicao_codigo as string | null,
      composicaoNome: item.composicao_nome as string,
      categoria: item.categoria as InsumoCompra["categoria"],
      quantidadeReal: 0,
      valorUnitarioReal: 0,
      quantidadeComprada: Number(item.quantidade_comprada ?? 0),
      valorComprado: Number(item.valor_comprado ?? 0),
      comprasAnteriores: Array.isArray(item.compras_anteriores)
        ? (item.compras_anteriores as CompraAnterior[])
        : [],
    })),
  };
}

export type ComparacaoDanfe = Pick<
  InsumoCompra,
  | "componenteId"
  | "orcamentoItemId"
  | "nome"
  | "codigo"
  | "unidade"
  | "quantidadePrevista"
  | "custoUnitario"
  | "orcamentoCodigo"
  | "orcamentoDescricao"
> & { item: string | null };

export async function compararMateriaisDanfe(
  obraId: string,
  termo: string,
): Promise<Resultado & { insumos?: ComparacaoDanfe[]; limitado?: boolean }> {
  // A busca compartilhada confere a sessão, o acesso financeiro, a obra e o termo.
  const busca = await buscarInsumosCompra(obraId, termo);
  if (!busca.insumos) return { erro: busca.erro ?? "Consulta indisponível." };
  const materiais = busca.insumos.filter((i) => i.categoria === "material");
  const ids = [...new Set(materiais.map((i) => i.orcamentoItemId))];
  const sb = await createClient();
  const referencias = new Map<string, string | null>();
  for (let inicio = 0; inicio < ids.length; inicio += 80) {
    const { data, error } = await sb
      .from("orcamento_itens")
      .select("id,item,orcamentos!inner(obra_id)")
      .eq("orcamentos.obra_id", obraId)
      .eq("ativo", true)
      .eq("tipo", "item")
      .in("id", ids.slice(inicio, inicio + 80));
    if (error)
      return { erro: "Não foi possível conferir as linhas do orçamento." };
    for (const linha of data) referencias.set(linha.id, linha.item);
  }
  const insumos = materiais
    .filter((i) => referencias.has(i.orcamentoItemId))
    .map((i) => ({
      componenteId: i.componenteId,
      orcamentoItemId: i.orcamentoItemId,
      item: referencias.get(i.orcamentoItemId) ?? null,
      nome: i.nome,
      codigo: i.codigo,
      unidade: i.unidade,
      quantidadePrevista: i.quantidadePrevista,
      custoUnitario: i.custoUnitario,
      orcamentoCodigo: i.orcamentoCodigo,
      orcamentoDescricao: i.orcamentoDescricao,
    }))
    .sort((a, b) =>
      (a.item ?? "").localeCompare(b.item ?? "", "pt-BR", { numeric: true }),
    );
  return { insumos, limitado: busca.insumos.length === 500 };
}

export async function buscarComponentesComposicao(
  composicaoId: string,
): Promise<
  Resultado & {
    componentes?: Array<{
      componenteId: string;
      codigo: string | null;
      nome: string;
      categoria: string;
      unidade: string;
      quantidade: number;
      custoUnitario: number;
      custoTotal: number;
    }>;
  }
> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "componentes_composicao_para_compra",
    { p_composicao_id: composicaoId },
  );
  if (error) return { erro: "Erro ao buscar componentes." };
  return {
    componentes: (data ?? []).map((c: Record<string, unknown>) => ({
      componenteId: c.componente_id as string,
      codigo: c.codigo as string | null,
      nome: c.nome as string,
      categoria: c.categoria as string,
      unidade: c.unidade as string,
      quantidade: c.quantidade as number,
      custoUnitario: c.custo_unitario as number,
      custoTotal: c.custo_total as number,
    })),
  };
}

export async function consultarSaldoIfc(
  obraId: string,
  itemId?: string,
): Promise<Resultado & { saldos?: SaldoInsumoIfc[] }> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  if (
    !z.uuid().safeParse(obraId).success ||
    !z.uuid().optional().safeParse(itemId).success
  )
    return { erro: "Destino inválido." };
  if (!visualizadorAtivo(obraId)) return { saldos: [] };
  const sb = await createClient();
  const consulta = sb
    .from("ifc_saldo_insumos")
    .select("*")
    .eq("obra_id", obraId)
    .order("item_id")
    .order("componente_id");
  const { data, error } = await buscarTodasLinhas(
    itemId ? consulta.eq("item_id", itemId) : consulta,
  );
  return error
    ? { erro: "Não foi possível consultar o saldo do IFC." }
    : { saldos: data };
}

function atualizarPaineis(id: string) {
  revalidatePath(`/obras/${id}/compras`);
  revalidatePath(`/obras/${id}/orcamentos/painel`);
}

const novaCompra = compraSchema.extend({
  tentativa: z.uuid(),
  fornecedor: z.string().trim().min(1).max(200),
  dataCompra: z.iso.date(),
  nota: cabecalhoNfe.optional(),
  itens: z
    .array(itemSchema.extend({ produto: produtoNfe.optional() }))
    .min(1)
    .max(500),
});
const duplicada =
  "Compra ou linha de NF-e já registrada. Confira o histórico antes de repetir.";

export async function criarCompra(dados: unknown): Promise<Resultado> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  const entrada = novaCompra.safeParse(dados);
  if (!entrada.success)
    return {
      erro: "Confira a data, o fornecedor, a nota e os itens da compra.",
    };
  const { obraId, nota, itens, ...compra } = entrada.data;
  if (nota) {
    if (
      nota.fornecedor !== compra.fornecedor ||
      new Set(itens.map((i) => i.produto?.n)).size !== itens.length
    )
      return { erro: "Confira o emitente e as linhas repetidas." };
    compra.documento = `NF-e ${nota.numeroNota}/${nota.serie} · …${nota.chave.slice(-6)}`;
  }
  for (const i of itens) {
    if (
      Boolean(nota) !== Boolean(i.produto) ||
      (i.produto &&
        (i.categoria !== "material" ||
          i.quantidade !== i.produto.quantidade ||
          i.valorUnitario !== i.produto.unitario))
    )
      return { erro: "Confira se todas as linhas correspondem à nota." };
  }
  const sb = await createClient();
  const { error } = await sb.rpc("registrar_compra_integrada", {
    p_obra: obraId,
    p_dados: { ...compra, nota, itens },
  });
  if (error)
    return {
      erro:
        error.code === "23505"
          ? duplicada
          : "Compra não registrada. Confira os vínculos, unidades e valores.",
    };
  atualizarPaineis(obraId);
  return {};
}

export async function vincularNfeExistente(dados: unknown): Promise<Resultado> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  const entrada = z
    .object({
      obraId: z.uuid(),
      item: z.uuid(),
      servico: z.uuid(),
      componente: z.uuid(),
      nota: cabecalhoNfe,
      produto: produtoNfe,
    })
    .safeParse(dados);
  if (!entrada.success) return { erro: "Confira a nota e a compra." };
  const { obraId, item, servico, componente, nota, produto } = entrada.data;
  const sb = await createClient();
  const { data } = await sb
    .from("compra_itens")
    .select("id, compras!inner(obra_id)")
    .eq("id", item)
    .eq("compras.obra_id", obraId)
    .eq("orcamento_item_id", servico)
    .eq("composicao_componente_id", componente)
    .maybeSingle();
  if (!data) return { erro: "Compra não localizada para esse destino." };
  const { error } = await sb.from("compra_nfe_linhas").insert({
    obra_id: obraId,
    compra_item_id: item,
    hash_xml: nota.hash,
    chave: nota.chave,
    linha: produto.n,
    produto,
    emitente: nota.fornecedor,
    emissao: nota.data,
  });
  if (error)
    return {
      erro:
        error.code === "23505"
          ? duplicada
          : "Vínculo recusado. Confira a unidade, a quantidade e o preço da compra.",
    };
  atualizarPaineis(obraId);
  return {};
}

export async function desvincularNfe(
  obraId: string,
  item: string,
  hash: string,
): Promise<Resultado> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  if (
    !z
      .object({ obraId: z.uuid(), item: z.uuid(), hash: hashXml })
      .safeParse({ obraId, item, hash }).success
  )
    return { erro: "Referência inválida." };
  const sb = await createClient();
  const { data, error } = await sb
    .from("compra_nfe_linhas")
    .delete()
    .eq("obra_id", obraId)
    .eq("compra_item_id", item)
    .eq("hash_xml", hash)
    .select("linha")
    .maybeSingle();
  if (error || !data)
    return { erro: "Vínculo não removido. Atualize a página." };
  atualizarPaineis(obraId);
  return {};
}

export async function atualizarCompra(dados: unknown): Promise<Resultado> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  const entrada = atualizarCompraSchema.safeParse(dados);
  if (!entrada.success)
    return { erro: entrada.error.issues[0]?.message ?? "Dados invalidos." };

  const supabase = await createClient();
  const { data: compra } = await supabase
    .from("compras")
    .select("id")
    .eq("id", entrada.data.compraId)
    .eq("obra_id", entrada.data.obraId)
    .single();
  if (!compra) return { erro: "Compra nao encontrada nesta obra." };

  for (const item of entrada.data.itens) {
    if (item.orcamentoItemId) {
      const { data: oi } = await supabase
        .from("orcamento_itens")
        .select("id, composicao_id, orcamentos!inner(obra_id)")
        .eq("id", item.orcamentoItemId)
        .single();
      if (
        !oi ||
        (item.composicaoId && item.composicaoId !== oi.composicao_id) ||
        oi.orcamentos?.obra_id !== entrada.data.obraId
      )
        return { erro: "Um item do orcamento nao pertence a esta obra." };
    }
    if (item.composicaoId) {
      const { data: co } = await supabase
        .from("composicoes")
        .select("id")
        .eq("id", item.composicaoId)
        .eq("obra_id", entrada.data.obraId)
        .single();
      if (!co) return { erro: "Uma composicao nao pertence a esta obra." };
    }
    if (item.composicaoComponenteId) {
      const { data: componente } = await supabase
        .from("composicao_componentes")
        .select(
          "id, unidade, composicao_id, composicoes!composicao_componentes_composicao_id_fkey!inner(obra_id)",
        )
        .eq("id", item.composicaoComponenteId)
        .single();
      if (
        !componente ||
        componente.composicoes?.obra_id !== entrada.data.obraId ||
        !item.orcamentoItemId ||
        componente.composicao_id !== item.composicaoId ||
        unidade(componente.unidade) !== unidade(item.unidade)
      )
        return {
          erro: "Confira o componente, a unidade e o serviço desta obra.",
        };
    }
  }

  const { error } = await supabase.rpc("atualizar_compra_com_itens", {
    p_compra_id: entrada.data.compraId,
    p_obra_id: entrada.data.obraId,
    p_fornecedor: entrada.data.fornecedor ?? null,
    p_documento: entrada.data.documento ?? null,
    p_data_compra: entrada.data.dataCompra,
    p_observacao: entrada.data.observacao ?? null,
    p_itens: entrada.data.itens,
  });
  if (error) return { erro: "Nao foi possivel atualizar a compra." };
  revalidatePath(`/obras/${entrada.data.obraId}/compras`);
  revalidatePath(`/obras/${entrada.data.obraId}/orcamentos/painel`);
  return {};
}

export async function excluirCompra(
  compraId: string,
  obraId: string,
): Promise<Resultado> {
  const negado = await verificarFinanceiro();
  if (negado) return negado;
  const entrada = z
    .object({ compraId: z.string().uuid(), obraId: z.string().uuid() })
    .safeParse({ compraId, obraId });
  if (!entrada.success) return { erro: "Compra invalida." };
  const supabase = await createClient();
  const { data: excluida, error } = await supabase
    .from("compras")
    .delete()
    .eq("id", compraId)
    .eq("obra_id", obraId)
    .select("id")
    .maybeSingle();
  if (error) return { erro: "Nao foi possivel excluir a compra." };
  if (!excluida) return { erro: "Compra nao encontrada nesta obra." };
  revalidatePath(`/obras/${obraId}/compras`);
  revalidatePath(`/obras/${obraId}/orcamentos/painel`);
  return {};
}
