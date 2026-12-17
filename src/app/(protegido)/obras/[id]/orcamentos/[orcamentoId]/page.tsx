import { ServicosIntegrados } from "@/components/orcamento/servicos-integrados";
import { buscarTodasLinhas } from "@/lib/supabase/paginacao";
import { formatarMoeda } from "@/lib/utils";
import { calcularIndicadores } from "@/lib/orcamento/indicadores";
import { Box, Layers, ShoppingCart, ChartColumn } from "lucide-react";
import { AvancoOrcamento } from "@/features/bim/avanco-orcamento";
import Link from "next/link";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { EditorOrcamento } from "@/components/orcamento/editor-orcamento";
import {
  Cartao,
  CartaoCabecalho,
  CartaoConteudo,
  CartaoTitulo,
} from "@/components/ui";
import { formatarDataHora } from "@/lib/datas";
import type { OrcamentoRow } from "@/lib/supabase/database.types";
import type { ColunaOrcamento, LinhaOrcamento } from "@/lib/orcamento/tipos";

export default async function OrcamentoDetalhePage({
  params,
}: {
  params: Promise<{ id: string; orcamentoId: string }>;
}) {
  const { id, orcamentoId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase
    .from("orcamentos")
    .select("*")
    .eq("id", orcamentoId)
    .eq("obra_id", id)
    .single();
  if (!data) notFound();
  const orcamento = data as OrcamentoRow;

  const base = "/obras/" + id;
  const { data: perfil } = await supabase
    .from("perfis")
    .select("papel,ativo,pode_editar_financeiro")
    .eq("id", user.id)
    .maybeSingle();
  const financeiro =
    !!perfil?.ativo &&
    (perfil.papel === "admin" ||
      (perfil.papel === "gestor" && perfil.pode_editar_financeiro));
  const ifc = visualizadorAtivo(id);
  const [servicos, compras, saldos, composicoes, obra] = await Promise.all([
    buscarTodasLinhas(
      supabase
        .from("orcamento_itens")
        .select("id,codigo,item,descricao,quantidade,unidade,composicao_id")
        .eq("orcamento_id", orcamentoId)
        .eq("ativo", true)
        .eq("tipo", "item")
        .order("ordem")
        .order("id"),
    ),
    financeiro
      ? buscarTodasLinhas(
          supabase
            .from("compra_itens")
            .select(
              "id,orcamento_item_id,quantidade,valor_unitario,compras!inner(obra_id),orcamento_itens!inner(orcamento_id)",
            )
            .eq("compras.obra_id", id)
            .eq("orcamento_itens.orcamento_id", orcamentoId)
            .order("id"),
        )
      : { data: [], error: null },
    financeiro && ifc
      ? buscarTodasLinhas(
          supabase
            .from("ifc_saldo_insumos")
            .select("item_id,aprovado,saldo,categoria,componente_id")
            .eq("obra_id", id)
            .eq("orcamento_id", orcamentoId)
            .eq("versao", orcamento.versao)
            .order("item_id")
            .order("componente_id"),
        )
      : { data: [], error: null },
    buscarTodasLinhas(
      supabase
        .from("composicoes")
        .select("id,codigo,nome")
        .eq("obra_id", id)
        .order("id"),
    ),
    supabase.from("obras").select("nome").eq("id", id).single(),
  ]);
  const codigos = new Map(
    composicoes.data.map((c) => [c.id, c.codigo || c.nome]),
  );
  const gastos = new Map<string, number>();
  for (const c of compras.data)
    if (c.orcamento_item_id)
      gastos.set(
        c.orcamento_item_id,
        (gastos.get(c.orcamento_item_id) ?? 0) +
          c.quantidade * c.valor_unitario,
      );
  const aprovados = new Map<string, { qtd: number; falta: number }>();
  for (const r of saldos.data) {
    const servico = aprovados.get(r.item_id) ?? { qtd: r.aprovado, falta: 0 };
    if (r.categoria === "material" && r.saldo > 0) servico.falta++;
    aprovados.set(r.item_id, servico);
  }
  const lista = servicos.data.map((i) => ({
    id: i.id,
    codigo: i.item || i.codigo || "Sem código",
    referencia:
      (i.composicao_id && codigos.get(i.composicao_id)) ||
      i.codigo ||
      i.descricao ||
      "",
    descricao: i.descricao || "Sem descrição",
    quantidade: i.quantidade,
    unidade: i.unidade || "",
    composto: !!i.composicao_id,
    comprado: gastos.get(i.id) ?? null,
    aprovado: aprovados.get(i.id)?.qtd ?? null,
    falta: aprovados.get(i.id)?.falta ?? 0,
  }));
  const indicadores = calcularIndicadores(
    orcamento.linhas as unknown as LinhaOrcamento[],
    orcamento.colunas as unknown as ColunaOrcamento[],
  );
  const faltas = lista.filter((s) => s.falta).length;
  const cards = [
    {
      nome: "Total previsto",
      valor: formatarMoeda(indicadores.totalPrevisto),
      nota: "Conforme a planilha",
    },
    {
      nome: "Com composição",
      valor: lista.filter((s) => s.composto).length + " / " + lista.length,
      nota: "Serviços ativos",
    },
    ...(financeiro && ifc
      ? [
          {
            nome: "Aprovados no IFC",
            valor: String(aprovados.size),
            nota:
              faltas === 1
                ? "1 serviço com falta de material"
                : faltas + " serviços com falta de material",
          },
        ]
      : []),
    ...(financeiro
      ? [
          {
            nome: "Compras vinculadas",
            valor: formatarMoeda(
              lista.reduce((n, s) => n + (s.comprado ?? 0), 0),
            ),
            nota: "Serviços ativos deste orçamento",
          },
        ]
      : []),
  ];
  const { data: versoes } = await supabase
    .from("orcamento_versoes")
    .select("versao, criado_em, criado_por")
    .eq("orcamento_id", orcamentoId)
    .order("versao", { ascending: false })
    .limit(10);
  const autorIds = [
    ...new Set(
      (versoes ?? [])
        .map((versao) => versao.criado_por)
        .filter((valor): valor is string => valor != null),
    ),
  ];
  let nomesAutores = new Map<string, string>();
  if (autorIds.length) {
    const { data: perfis } = await supabase
      .from("perfis")
      .select("id, nome")
      .in("id", autorIds);
    nomesAutores = new Map(
      (perfis ?? []).map((perfil) => [perfil.id, perfil.nome]),
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <Link
          href={`/obras/${id}/orcamentos`}
          className="inline-flex items-center gap-1 text-sm text-azul-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para orçamentos
        </Link>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-superficie-500">
          {obra.data?.nome} · Versão {orcamento.versao}
        </p>
        <h1 className="mt-1 break-words text-2xl font-bold">
          {orcamento.nome}
        </h1>
        <nav
          aria-label="Integrações do orçamento"
          className="mt-4 flex flex-wrap gap-2"
        >
          {ifc && (
            <Link
              href={base + "/bim?orcamento=" + orcamentoId}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-azul-600 px-4 text-sm font-semibold text-white hover:bg-azul-700"
            >
              <Box aria-hidden className="size-4" />
              Conferir no IFC
            </Link>
          )}
          {[
            {
              url: "/orcamentos/composicoes",
              nome: "Composições",
              icone: Layers,
            },
            ...(financeiro
              ? [
                  { url: "/compras", nome: "Compras", icone: ShoppingCart },
                  {
                    url: "/orcamentos/painel",
                    nome: "Painel financeiro",
                    icone: ChartColumn,
                  },
                ]
              : []),
          ].map((a) => (
            <Link
              key={a.url}
              href={base + a.url}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borda bg-white px-3 text-sm font-medium hover:bg-superficie-50"
            >
              <a.icone className="size-4" aria-hidden />
              {a.nome}
            </Link>
          ))}
        </nav>
      </div>
      {servicos.error || compras.error || saldos.error || composicoes.error ? (
        <p role="alert" className="text-sm text-perigo">
          Não foi possível conferir todas as integrações. Recarregue antes de
          usar os valores.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((c) => (
              <div
                key={c.nome}
                className="rounded-xl border border-borda bg-white p-4 shadow-sm"
              >
                <p className="text-sm text-superficie-600">{c.nome}</p>
                <p className="my-1 break-words text-xl font-bold tabular-nums">
                  {c.valor}
                </p>
                <p className="text-xs text-superficie-500">{c.nota}</p>
              </div>
            ))}
          </div>
          <ServicosIntegrados
            linhas={lista}
            base={base}
            ifc={ifc && financeiro}
            financeiro={financeiro}
          />
        </>
      )}
      {visualizadorAtivo(id) && (
        <AvancoOrcamento obra={id} orcamento={orcamentoId} />
      )}
      {financeiro && (
        <EditorOrcamento
          obraId={id}
          orcamentoId={orcamentoId}
          nomeInicial={orcamento.nome}
          colunasIniciais={orcamento.colunas as unknown as ColunaOrcamento[]}
          linhasIniciais={orcamento.linhas as unknown as LinhaOrcamento[]}
          versaoInicial={orcamento.versao}
        />
      )}
      <Cartao>
        <CartaoCabecalho>
          <CartaoTitulo>Histórico de versões</CartaoTitulo>
        </CartaoCabecalho>
        <CartaoConteudo>
          {versoes && versoes.length > 0 ? (
            <ul className="space-y-1.5 text-sm">
              {versoes.map((versao) => (
                <li
                  key={versao.versao}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1"
                >
                  <span className="font-medium text-superficie-800">
                    v{versao.versao}
                  </span>
                  <span className="text-superficie-500">
                    {formatarDataHora(versao.criado_em)}
                  </span>
                  <span className="text-superficie-500">
                    {versao.criado_por
                      ? (nomesAutores.get(versao.criado_por) ?? "—")
                      : "—"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-superficie-500">
              Nenhuma versão registrada.
            </p>
          )}
        </CartaoConteudo>
      </Cartao>
    </div>
  );
}
