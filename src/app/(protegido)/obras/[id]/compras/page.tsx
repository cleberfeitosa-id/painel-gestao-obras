import { perfilJornada } from "@/lib/perfil-jornada";
import { retornoModulo } from "@/lib/navegacao";
import { comRetorno } from "@/lib/jornada-obras";
import { FalhaConsulta, VoltarModulo } from "@/components/obras/jornada";
import { formatarData } from "@/lib/datas";
import { saldosOrcados } from "@/lib/orcamento/saldo-insumo";
import { SaldoOrcadoCompra } from "@/components/compras/saldo-orcado";
import { buscarTodasLinhas } from "@/lib/supabase/paginacao";
import { consultarSaldoIfc } from "@/app/(protegido)/obras/[id]/compras/acoes";
import { ReferenciaNfe } from "@/components/compras/saldo-servico";
import type { Candidata, ReferenciaFiscal } from "@/components/compras/integracao-ifc";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatarMoeda } from "@/lib/utils";
import {
  Botao,
  Campo,
  Cartao,
  CartaoCabecalho,
  CartaoConteudo,
  Celula,
  CelulaCabecalho,
  Corpo,
  EstadoVazio,
  Linha,
  LinhaCabecalho,
  Tabela,
} from "@/components/ui";
import { NovaCompra } from "@/components/compras/nova-compra";
import { EditarCompraModal } from "@/components/compras/editar-compra-modal";
import { ExcluirCompra } from "@/components/compras/excluir-compra";

export default async function ComprasPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    voltar?: string;
    busca?: string;
    servico?: string;
    insumo?: string;
    historico?: string;
  }>;
}) {
  const { id } = await params;
  const { busca, servico, insumo, historico, voltar } = await searchParams;
  const origem = retornoModulo(voltar, "compras", id).href;
  const semFiltros = comRetorno(`/obras/${id}/compras`, origem);
  const supabase = await createClient();
  const termo = typeof busca === "string" ? busca.trim() : "";
  const [
    { financeiro },
    { data: obra, error: erroObra },
    { data: compras, error: erroCompras },
    { data: itens, error: erroServicos },
    { data: composicoes, error: erroComposicoes },
  ] = await Promise.all([
    perfilJornada(),
    supabase.from("obras").select("id, nome, cidade").eq("id", id).single(),
    buscarTodasLinhas(
      supabase
        .from("compras")
        .select("id, fornecedor, documento, data_compra, observacao")
        .eq("obra_id", id)
        .order("data_compra", { ascending: false })
        .order("id"),
    ),
    buscarTodasLinhas(
      supabase
        .from("orcamento_itens")
        .select("id, item, codigo, descricao, quantidade, composicao_id, orcamentos!inner(obra_id)")
        .eq("orcamentos.obra_id", id)
        .eq("ativo", true)
        .eq("tipo", "item")
        .order("ordem")
        .order("id"),
    ),
    buscarTodasLinhas(
      supabase
        .from("composicoes")
        .select("id, codigo, nome")
        .eq("obra_id", id)
        .order("codigo")
        .order("id"),
    ),
  ]);
  const volta = <VoltarModulo modulo="compras" obra={id} />;
  if (!obra)
    return (
      <div className="space-y-4">
        {volta}
        <h1 className="text-2xl font-bold">Compras</h1>
        {erroObra && erroObra.code !== "PGRST116" ? (
          <FalhaConsulta>Não foi possível consultar a obra.</FalhaConsulta>
        ) : (
          <p role="alert">Obra indisponível ou sem acesso. Confira o link com a gestão.</p>
        )}
      </div>
    );
  const cabecalho = (
    <div>
      {volta}
      <h1 className="mt-2 text-2xl font-bold text-superficie-900">Compras</h1>
      <p className="mt-1 text-sm text-superficie-600">
        {obra.nome} · Aquisições de materiais. A compra não confirma entrega nem medição.
      </p>
    </div>
  );

  const [
    { data: precificados, error: erroItens },
    { data: consulta, error: erroConsulta },
    { data: notas, error: erroNotas },
    saldo,
  ] = await Promise.all([
    financeiro
      ? buscarTodasLinhas(
          supabase
            .from("compra_itens")
            .select(
              "id,compra_id, quantidade, valor_unitario, descricao, unidade, orcamento_item_id, composicao_id, composicao_componente_id, codigo_insumo, categoria, coeficiente, material:composicao_componentes(id, composicao_id, unidade, quantidade, custo_unitario), compras!inner(obra_id)",
            )
            .eq("compras.obra_id", id)
            .order("id"),
        )
      : { data: [], error: null },
    financeiro
      ? { data: [], error: null }
      : buscarTodasLinhas(
          supabase
            .from("compra_itens")
            .select(
              "id,compra_id, quantidade, descricao, unidade, orcamento_item_id, composicao_id, compras!inner(obra_id)",
            )
            .eq("compras.obra_id", id)
            .order("id"),
        ),
    financeiro
      ? buscarTodasLinhas(
          supabase
            .from("compra_nfe_linhas")
            .select("compra_item_id,chave,linha,hash_xml,produto")
            .eq("obra_id", id)
            .order("compra_item_id"),
        )
      : { data: [], error: null },
    financeiro ? consultarSaldoIfc(id) : null,
  ]);
  if (erroCompras || erroItens || erroConsulta || erroNotas || erroServicos || erroComposicoes) {
    return (
      <div className="space-y-6">
        {cabecalho}
        <FalhaConsulta>
          Não foi possível conferir o histórico completo. Tente novamente antes de lançar uma compra.
        </FalhaConsulta>
      </div>
    );
  }
  const servicos = new Map(itens.map((i) => [i.id, i]));
  type ItemFinanceiro = (typeof precificados)[number];
  type ItemCompra = ItemFinanceiro | (typeof consulta)[number];
  const temPreco = (item: ItemCompra): item is ItemFinanceiro => "valor_unitario" in item;
  const itensCompras: ItemCompra[] = financeiro ? precificados : consulta;
  const saldoDoItem = saldosOrcados(
    precificados,
    itens,
    precificados.flatMap((i) => (i.material ? [i.material] : [])),
  );
  const fiscais = new Map<string, ReferenciaFiscal>();
  for (const n of notas) {
    const produto = n.produto as { codigo: string; descricao: string };
    fiscais.set(n.compra_item_id, {
      item: n.compra_item_id,
      hash: n.hash_xml,
      rotulo: `NF-e ${Number(n.chave.slice(25, 34))}/${Number(n.chave.slice(22, 25))} · …${n.chave.slice(-6)} · linha ${n.linha} · ${produto.codigo} — ${produto.descricao}`,
    });
  }
  const anteriores: Candidata[] = [];
  const cabecalhos = new Map(compras.map((c) => [c.id, c]));
  for (const i of precificados) {
    const c = cabecalhos.get(i.compra_id);
    if (c && i.orcamento_item_id && i.composicao_componente_id && !fiscais.has(i.id)) {
      anteriores.push({
        id: i.id,
        servico: i.orcamento_item_id,
        componente: i.composicao_componente_id,
        unidade: i.unidade,
        quantidade: i.quantidade,
        preco: i.valor_unitario,
        fornecedor: c.fornecedor,
        data: c.data_compra,
        documento: c.documento,
      });
    }
  }
  const itensPorCompra = new Map<string, ItemCompra[]>();
  for (const item of itensCompras)
    itensPorCompra.set(item.compra_id, [...(itensPorCompra.get(item.compra_id) ?? []), item]);

  const itensOrcamento = (itens ?? []).map((item) => ({
    id: item.id,
    rotulo: `${item.codigo ?? "Sem código"} — ${item.descricao ?? "Sem descrição"}`,
  }));
  const opcoesComposicoes = (composicoes ?? []).map((item) => ({
    id: item.id,
    rotulo: `${item.codigo ?? "Sem código"} — ${item.nome}`,
  }));
  const rotulosOrcamento = new Map(itensOrcamento.map((item) => [item.id, item.rotulo]));
  const rotulosComposicoes = new Map(opcoesComposicoes.map((item) => [item.id, item.rotulo]));
  const filtroHistorico = historico && servicos.get(historico);
  if (historico && !filtroHistorico) {
    return (
      <div className="space-y-4">
        {cabecalho}
        <p role="alert">
          O serviço não está disponível no orçamento desta obra. Confira a versão antes de continuar.
        </p>
        <Link href={semFiltros} className="inline-flex min-h-11 items-center text-azul-700 underline">
          Ver todas as compras da obra
        </Link>
      </div>
    );
  }
  const linhas = (compras ?? [])
    .map((compra) => ({
      ...compra,
      compra_itens: itensPorCompra.get(compra.id) ?? [],
    }))
    .filter(
      (c) => !filtroHistorico || c.compra_itens.some((i) => i.orcamento_item_id === filtroHistorico.id),
    )
    .filter(
      (compra) =>
        !termo ||
        [
          compra.fornecedor,
          compra.documento,
          ...compra.compra_itens.flatMap((item) => [
            item.descricao,
            item.orcamento_item_id ? rotulosOrcamento.get(item.orcamento_item_id) : null,
            item.composicao_id ? rotulosComposicoes.get(item.composicao_id) : null,
          ]),
        ].some((valor) => valor?.toLocaleLowerCase().includes(termo.toLocaleLowerCase())),
    );
  function valorPedido(itens: ItemCompra[]) {
    if (!financeiro || !itens.length || !itens.every(temPreco)) return null;
    return itens.reduce((soma, item) => soma + item.quantidade * item.valor_unitario, 0);
  }
  const total = linhas.every((c) => c.compra_itens.length > 0)
    ? valorPedido(linhas.flatMap((compra) => compra.compra_itens))
    : null;

  return (
    <div className="space-y-6">
      {cabecalho}
      {!saldo ? (
        <p className="rounded-lg bg-info-fundo p-4 text-sm">
          Somente consulta. Para ver valores ou alterar compras, solicite acesso financeiro à gestão.
        </p>
      ) : (
        <NovaCompra
          key={servico + "-" + insumo}
          obraId={id}
          nomeObra={obra.nome}
          cidade={obra.cidade}
          anteriores={anteriores}
          saldos={saldo.saldos ?? []}
          erroSaldo={saldo.erro}
          servico={servico}
          insumo={insumo}
        />
      )}
      <Cartao className="shadow-none">
        <CartaoCabecalho className="px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="historico" className="scroll-mt-24 text-lg font-semibold">
                Compras cadastradas
              </h2>
              {filtroHistorico && (
                <p className="text-sm">
                  Pedidos com o serviço {filtroHistorico.item || filtroHistorico.codigo} ·{" "}
                  <Link className="text-azul-700 underline" href={`${semFiltros}#historico`}>
                    Ver todos
                  </Link>
                </p>
              )}
              {total !== null && linhas.length > 0 && (
                <p className="text-sm text-superficie-600">
                  {filtroHistorico || termo ? "Total dos pedidos filtrados" : "Total comprado"} · {formatarMoeda(total)}
                </p>
              )}
            </div>
            <form
              action="#historico"
              aria-label="Filtrar histórico"
              className="flex min-w-0 flex-wrap items-end gap-2"
            >
              <input type="hidden" name="voltar" value={origem} />
              {filtroHistorico && <input type="hidden" name="historico" value={filtroHistorico.id} />}
              <Campo
                key={termo}
                rotulo="Buscar no histórico"
                name="busca"
                defaultValue={termo}
                placeholder="Fornecedor ou item"
              />
              <Botao type="submit" variante="contorno">
                Buscar
              </Botao>
              {termo && (
                <Link
                  href={`${semFiltros}${filtroHistorico ? `&historico=${filtroHistorico.id}` : ""}#historico`}
                  className="inline-flex min-h-11 items-center px-2 text-sm text-azul-700 underline"
                >
                  Limpar busca
                </Link>
              )}
            </form>
          </div>
        </CartaoCabecalho>
        <CartaoConteudo className="p-0">
          {linhas.length === 0 ? (
            <div className="p-6">
              <EstadoVazio
                icone={<ShoppingCart className="h-8 w-8" />}
                titulo="Nenhuma compra encontrada"
                descricao={
                  termo || filtroHistorico
                    ? "Ajuste os filtros para conferir outras compras."
                    : financeiro
                      ? "Cadastre a primeira compra da obra."
                      : "Não há compras registradas nesta obra."
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Tabela className="max-md:block">
                <thead className="max-md:sr-only">
                  <LinhaCabecalho>
                    <CelulaCabecalho>Data</CelulaCabecalho>
                    <CelulaCabecalho>Fornecedor</CelulaCabecalho>
                    <CelulaCabecalho>Documento</CelulaCabecalho>
                    <CelulaCabecalho>{financeiro ? "Insumo e saldo orçado" : "Insumo"}</CelulaCabecalho>
                    {financeiro && (
                      <>
                        <CelulaCabecalho className="text-right">Total</CelulaCabecalho>
                        <CelulaCabecalho>Ações</CelulaCabecalho>
                      </>
                    )}
                  </LinhaCabecalho>
                </thead>
                <Corpo className="max-md:block">
                  {linhas.map((compra) => {
                    const protegida = compra.compra_itens.some((i) => fiscais.has(i.id));
                    const valor = valorPedido(compra.compra_itens);
                    return (
                      <Linha
                        className="scroll-mt-24 max-md:grid max-md:gap-2 max-md:p-4 max-md:[&>td]:block max-md:[&>td]:min-w-0 max-md:[&>td]:p-0"
                        key={compra.id}
                        id={`compra-${compra.id}`}
                      >
                        <Celula className="whitespace-nowrap">{formatarData(compra.data_compra)}</Celula>
                        <Celula className="break-words max-md:font-semibold">
                          {compra.fornecedor ?? "—"}
                        </Celula>
                        <Celula className={compra.documento ? "break-words" : "max-md:sr-only"}>
                          <span className="md:hidden">Documento · </span>
                          {compra.documento ?? "—"}
                        </Celula>
                        <Celula>
                          <div className="divide-y divide-borda break-words [&>div]:space-y-1 [&>div]:py-2">
                            {compra.compra_itens.map((item, indice) => (
                              <div key={`${compra.id}-${indice}`}>
                                <p className="max-w-md text-sm font-medium normal-case">
                                  {item.descricao}
                                </p>
                                <ReferenciaNfe obra={id} nota={fiscais.get(item.id)} />
                                {item.orcamento_item_id && servicos.has(item.orcamento_item_id) ? (
                                  <p
                                    className="text-xs text-superficie-500"
                                    title={rotulosOrcamento.get(item.orcamento_item_id)}
                                  >
                                    Serviço{" "}
                                    {servicos.get(item.orcamento_item_id)?.item ||
                                      servicos.get(item.orcamento_item_id)?.codigo ||
                                      "sem código"}{" "}
                                    · {item.quantidade.toLocaleString("pt-BR")} {item.unidade} nesta
                                    compra
                                  </p>
                                ) : (
                                  <p className="text-xs text-superficie-500">
                                    {item.quantidade.toLocaleString("pt-BR")} {item.unidade} nesta compra
                                  </p>
                                )}
                                {financeiro && temPreco(item) && (
                                  <SaldoOrcadoCompra saldo={saldoDoItem(item)} />
                                )}
                              </div>
                            ))}
                          </div>
                        </Celula>
                        {financeiro && valor === null && (
                          <Celula colSpan={2}>Itens indisponíveis. Confira o pedido.</Celula>
                        )}
                        {valor !== null && (
                          <>
                            <Celula className="text-right font-medium max-md:text-left">
                              <span className="md:hidden">Total · </span>
                              {formatarMoeda(valor)}
                            </Celula>
                            <Celula>
                              <div className="flex flex-wrap gap-1">
                                {protegida ? (
                                  <small>NF-e vinculada</small>
                                ) : (
                                  <>
                                    <EditarCompraModal
                                      obraId={id}
                                      compraId={compra.id}
                                      fornecedor={compra.fornecedor}
                                      documento={compra.documento}
                                      dataCompra={compra.data_compra}
                                      observacao={compra.observacao}
                                      itens={compra.compra_itens.filter(temPreco)}
                                    />
                                    <ExcluirCompra
                                      obraId={id}
                                      compraId={compra.id}
                                      fornecedor={compra.fornecedor}
                                    />
                                  </>
                                )}
                              </div>
                            </Celula>
                          </>
                        )}
                      </Linha>
                    );
                  })}
                </Corpo>
              </Tabela>
            </div>
          )}
        </CartaoConteudo>
      </Cartao>
    </div>
  );
}
