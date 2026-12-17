"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  esquemaLeituraIfc,
  esquemaPublicacaoIfc,
  montarPublicacao,
} from "@/features/bim/publicacao-ifc";
import type { ColaboracaoIfc } from "@/features/bim/avanco-ifc";
import { z } from "zod";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import type {
  CatalogoIfc,
  LinhaOrcamentoIfc,
} from "@/features/bim/memorial-orcamento";
import { buscarTodasLinhas } from "@/lib/supabase/paginacao";
import { createClient } from "@/lib/supabase/server";

const esquemaConsulta = z.object({
  obra: z.string().uuid(),
  orcamento: z.string().uuid().optional(),
});

// Busca sob a sessao humana, somente ao abrir a ferramenta. O modelo nunca
// trafega pela action. O hash tambem distingue mudancas nas composicoes.
export async function consultarOrcamentoIfc(
  obra: string,
  orcamento?: string,
): Promise<CatalogoIfc | { erro: string }> {
  const negado = { erro: "Orçamento indisponível para este acesso." };
  if (
    !esquemaConsulta.safeParse({ obra, orcamento }).success ||
    !visualizadorAtivo(obra)
  )
    return negado;
  try {
    const cliente = await createClient();
    const {
      data: { user },
    } = await cliente.auth.getUser();
    if (!user) return negado;
    const [{ data: perfil }, { data: permitida }] = await Promise.all([
      cliente
        .from("perfis")
        .select("nome,ativo,papel,pode_editar_financeiro")
        .eq("id", user.id)
        .single(),
      cliente.from("obras").select("id").eq("id", obra).single(),
    ]);
    if (
      permitida?.id !== obra ||
      !perfil?.ativo ||
      !["admin", "gestor"].includes(perfil.papel)
    )
      return negado;
    const financeiro =
      perfil.papel === "admin" || perfil.pode_editar_financeiro === true;
    const { data: lista, error } = await buscarTodasLinhas(
      cliente
        .from("orcamentos")
        .select("id,nome,versao,atualizado_em")
        .eq("obra_id", obra)
        .order("atualizado_em", { ascending: false })
        .order("id"),
    );
    if (error) throw error;
    const atual = orcamento ? lista.find((o) => o.id === orcamento) : lista[0];
    if (!atual)
      return {
        erro: orcamento
          ? "Esse orçamento não está disponível na obra."
          : "Nenhum orçamento cadastrado nesta obra.",
      };
    const { data, error: falha } = await buscarTodasLinhas(
      cliente
        .from("orcamento_itens")
        .select(
          "id,item,codigo,descricao,unidade,grupo,quantidade,valor_unitario,composicao_versao,composicoes(id,obra_id,nome,unidade,atualizado_em,composicao_componentes!composicao_componentes_composicao_id_fkey(nome,quantidade,unidade))",
        )
        .eq("orcamento_id", atual.id)
        .eq("ativo", true)
        .eq("tipo", "item")
        .eq("composicoes.obra_id", obra)
        .order("ordem")
        .order("id"),
      500,
    );
    if (falha) throw falha;
    const linhas: LinhaOrcamentoIfc[] = data.map(
      ({ composicoes, valor_unitario, ...linha }) => {
        const comp = composicoes?.obra_id === obra ? composicoes : null;
        return {
          ...linha,
          composicao_id: comp?.id ?? null,
          composicao: comp?.nome,
          unidadeComposicao: comp?.unidade,
          atualizacaoComposicao: comp?.atualizado_em,
          componentes: comp?.composicao_componentes.map((c) => c.nome).sort(),
          coeficientes: comp?.composicao_componentes
            .map((c) => c.quantidade + " " + c.unidade + " · " + c.nome)
            .sort(),
          preco: financeiro ? valor_unitario : null,
        };
      },
    );
    const { data: confere } = await cliente
      .from("orcamentos")
      .select("versao,atualizado_em")
      .eq("obra_id", obra)
      .eq("id", atual.id)
      .single();
    if (
      confere?.versao !== atual.versao ||
      confere.atualizado_em !== atual.atualizado_em
    )
      return {
        erro: "O orçamento mudou durante a leitura. Atualize para conferir a nova versão.",
      };
    return {
      usuario: user.id,
      responsavel: perfil.nome,
      lista,
      atual,
      linhas,
      revisao: createHash("sha256")
        .update(JSON.stringify([atual, linhas]))
        .digest("hex"),
    };
  } catch {
    return {
      erro: "Não foi possível consultar o orçamento completo. Tente novamente.",
    };
  }
}

export async function consultarVinculosIfc(
  entrada: unknown,
): Promise<ColaboracaoIfc | { erro: string; local?: boolean }> {
  const validado = esquemaLeituraIfc.safeParse(entrada);
  const negado = { erro: "Associações IFC indisponíveis para este acesso." };
  if (!validado.success || !visualizadorAtivo(validado.data.obra))
    return negado;
  const { obra, orcamento, sha, servico, tarefa, versao } = validado.data;
  const cliente = await createClient();
  const {
    data: { user },
  } = await cliente.auth.getUser();
  if (!user) return negado;
  const [{ data: perfil }, { data: permitida }] = await Promise.all([
    cliente
      .from("perfis")
      .select("ativo,papel,pode_editar_financeiro")
      .eq("id", user.id)
      .single(),
    cliente.from("obras").select("id").eq("id", obra).single(),
  ]);
  if (
    !perfil?.ativo ||
    !["admin", "gestor"].includes(perfil.papel) ||
    permitida?.id !== obra
  )
    return negado;
  const consulta = cliente
    .from("ifc_associacoes_atuais")
    .select("*")
    .eq("obra_id", obra)
    .order("orcamento_id")
    .order("sha")
    .order("servico")
    .order("guid");
  if (orcamento) consulta.eq("orcamento_id", orcamento);
  if (sha) consulta.eq("sha", sha);
  if (servico) consulta.eq("servico", servico);
  if (tarefa) consulta.eq("tarefa_id", tarefa);
  if (versao !== undefined) consulta.eq("versao", versao);
  const [lotes, tarefas] = await Promise.all([
    buscarTodasLinhas(consulta, 500),
    sha
      ? buscarTodasLinhas(
          cliente
            .from("tarefas")
            .select("id,titulo,status,aprovacao")
            .eq("obra_id", obra)
            .order("titulo")
            .order("id"),
        )
      : { data: [], error: null },
  ]);
  if (lotes.error && ["PGRST205", "42P01"].includes(lotes.error.code))
    return { erro: "Compartilhamento ainda não instalado.", local: true };
  if (lotes.error || tarefas.error)
    return { erro: "Não foi possível carregar os vínculos compartilhados." };
  if (sha && orcamento) {
    const { data: atual } = await cliente
      .from("orcamentos")
      .select("versao")
      .eq("id", orcamento)
      .eq("obra_id", obra)
      .single();
    if (atual?.versao !== versao)
      return { erro: "Orçamento alterado. Atualize antes de conferir." };
  }
  const financeiro =
    perfil.papel === "admin" || perfil.pode_editar_financeiro === true;
  return {
    usuario: user.id,
    financeiro,
    registros: lotes.data.map((v) => ({
      ...v,
      preco: financeiro ? v.preco : null,
    })),
    tarefas: tarefas.data,
  };
}

export async function publicarVinculosIfc(
  entrada: unknown,
): Promise<{ erro: string } | { salvos: number }> {
  const validado = esquemaPublicacaoIfc.safeParse(entrada);
  if (!validado.success)
    return {
      erro: "Dados da peça ou da revisão inválidos. Confira a seleção.",
    };
  const p = validado.data;
  const catalogo = await consultarOrcamentoIfc(p.obra, p.orcamento);
  if ("erro" in catalogo) return catalogo;
  let linhas;
  try {
    linhas = montarPublicacao(p, catalogo);
  } catch {
    return {
      erro: "Revisão divergente ou peça incompatível. Atualize o orçamento e confira o lote.",
    };
  }
  const cliente = await createClient();
  const {
    data: { user },
  } = await cliente.auth.getUser();
  if (!user || user.id !== p.usuario)
    return { erro: "Sessão alterada. Reabra a obra." };
  // A politica, o gatilho de escopo e a chave composta validam tambem
  // as alteracoes concorrentes entre a leitura e o INSERT atomico.
  const { error } = await cliente.from("ifc_associacoes").insert(linhas);
  if (error)
    return {
      erro:
        error.code === "23505"
          ? "Outra revisão foi salva. Atualize o orçamento antes de tentar novamente."
          : "Não foi possível gravar o lote. Confira o acesso, a tarefa e a versão do orçamento.",
    };
  revalidatePath("/obras/" + p.obra + "/orcamentos/" + p.orcamento);
  revalidatePath("/obras/" + p.obra + "/orcamentos/painel");
  return { salvos: linhas.length };
}
