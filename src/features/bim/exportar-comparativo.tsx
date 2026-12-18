import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Fragment } from "react";
import { nomeMedida } from "@/features/bim/estatisticas-ifc";
import { csvLinhas } from "@/features/bim/exportar-memorial";
import {
  numero,
  moeda,
  type CatalogoIfc,
  type FonteMemorial,
} from "@/features/bim/memorial-orcamento";
import type { MemorialPdf } from "@/features/bim/memorial-projetista";
import type {
  ItemComparado,
  LinhaCalculo,
} from "@/features/bim/memorial-comparativo";
import { unidadeOrcamento as un } from "@/features/bim/correspondencia-orcamento";

export type RelatorioIfc = {
  fonte: FonteMemorial;
  catalogo: CatalogoIfc;
  refPdf?: MemorialPdf;
  itens: ItemComparado[];
  filtro: string;
  pendencias: number;
  excluidas: number;
  financeiro: boolean;
};
export const itensTexto = (n: number) => (n === 1 ? "1 item" : `${n} itens`);
export function regraMemorial(servico: FonteMemorial["servico"]) {
  if (servico === "elemento") return "Contagem e regras por peça";
  if (servico === "caixa42") return "Caixas 4×2";
  if (servico === "reboco") return "Área de reboco";
  try {
    const [conjunto, nome, unidade] = JSON.parse(servico.slice(6));
    return `${nomeMedida({ conjunto, nome, unidade, valor: 0 })} (${unidade}) · ${conjunto}`;
  } catch {
    return "Propriedade IFC";
  }
}
export function qtd(q?: number | null) {
  return q == null ? "—" : numero(q);
}
export function diferenca(q?: number) {
  return q !== undefined && q > 0 ? "+" + numero(q) : qtd(q);
}
export function expressao(c: LinhaCalculo) {
  return `${c.pecas.length} × ${numero(c.quantidade)}`;
}
export function csvComparativo(r: RelatorioIfc) {
  const { fonte: f, catalogo: cat, refPdf } = r;
  const colunas = [
    "Obra",
    "Orçamento",
    "Versão",
    "Catálogo",
    "Modelo",
    "SHA-256",
    "Recorte",
    "Filtro",
    "Grupo",
    "Item",
    "Código",
    "Serviço",
    "Composição",
    "UN",
    "Orçado",
    "PDF",
    "Página",
    "Fonte PDF",
    "Descrição PDF",
    "Projeto",
    "IFC",
    "Equipe",
    "Execução aprovada",
    "IFC − orçado",
    "IFC − projeto",
    "Projeto − orçado",
    "Conferência PDF",
    "Origem",
    "Pavimento",
    "Ambiente",
    "Tipo",
    "Cotas IFC",
    "Base",
    "Peça",
    "STEP",
    "GUID",
    "Fórmula",
    "Parcela IFC",
    "Tarefa",
    "ID do item",
    "Registro",
    "Página do detalhe",
    "Seção PDF",
    "Bloco / local PDF",
    "Comentário PDF",
    "Colunas do quadro",
    "Planta indicada",
    "ID planta",
    "Plantas sugeridas (não validadas)",
    "Origem do indício",
    "Indício IFC (fora da soma)",
    "Δ linha (indício)",
    "GUIDs do indício",
    "Alerta de cobertura / especificação",
    "SHA-256 PDF",
  ];
  if (r.financeiro) colunas.push("Unitário orçado", "Referência IFC");
  const linhas: (string | number | undefined | null)[][] = [colunas];
  for (const i of r.itens) {
    const { linha: l, conta: c, pdf } = i;
    // Repetir a identificacao mas nunca o total do item ao abrir as parcelas.
    let primeira = true;
    type Evidencia = NonNullable<ItemComparado["evidencia"]>;
    function linha(
      calculo?: LinhaCalculo,
      n?: number,
      detalhe?: Evidencia["detalhes"][number],
      grupo?: NonNullable<Evidencia["extracao"]>["grupos"][number],
    ) {
      const p = n === undefined ? undefined : calculo?.pecas[n];
      const a = [
        f.obra.nome,
        cat.atual.nome,
        cat.atual.versao,
        cat.revisao,
        f.modelo,
        f.sha,
        f.recorte,
        r.filtro,
        l.grupo,
        l.item,
        l.codigo,
        l.descricao,
        l.composicao,
        un(l.unidade),
        primeira ? i.orcado : null,
        refPdf?.arquivo,
        (pdf ?? i.percentual)?.pagina,
        (pdf ?? i.percentual)?.fonte,
        (pdf ?? i.percentual)?.descricao,
        primeira ? pdf?.quantidade : null,
        primeira ? c?.total : null,
        primeira ? c?.equipe : null,
        primeira ? c?.aprovado : null,
        primeira ? i.deltaOrcado : null,
        primeira ? i.deltaPdf : null,
        primeira ? i.deltaProjeto : null,
        i.alerta,
        calculo?.bloco,
        calculo?.pavimento,
        calculo?.ambiente,
        calculo?.tipo,
        calculo?.dimensoes,
        calculo?.origem,
        p?.identidade.titulo,
        p?.elemento.exp,
        p?.elemento.guid,
        calculo?.formula,
        calculo?.quantidade,
        p?.vinculo?.tarefa,
        l.id,
        grupo
          ? "Grupo do modelo"
          : (detalhe?.d.tipo ?? (calculo ? "Parcela do recorte" : "Item")),
        detalhe?.d.pagina,
        detalhe?.d.secao,
        detalhe?.d.local,
        detalhe?.d.texto,
        detalhe?.d.fatores.join(" · "),
        detalhe?.planta?.nome,
        detalhe?.planta?.id,
        detalhe?.sugestoes.map((p) => p.nome).join(" | "),
        grupo?.nome ?? detalhe?.base,
        grupo?.valor ?? detalhe?.valor,
        detalhe?.delta,
        (grupo?.lista ?? detalhe?.lista)?.map((p) => p.peca.guid).join(" | "),
        primeira ? i.evidencia?.avisos.join(" · ") : null,
        refPdf?.hash,
      ];
      if (r.financeiro)
        a.push(
          l.preco,
          primeira && c && l.preco != null ? l.preco * c.total : null,
        );
      linhas.push(a);
      primeira = false;
    }
    if (!c) linha();
    else
      for (const local of c.locais)
        for (const conta of local.contas)
          conta.pecas.forEach((_, n) => linha(conta, n));
    for (const detalhe of i.evidencia?.detalhes ?? [])
      linha(undefined, undefined, detalhe);
    for (const c of i.evidencia?.circuitos ?? [])
      linha(undefined, undefined, undefined, {
        ...c,
        nome: `Circuito compartilhado · ${c.nome} · projeto ${qtd(c.previsto)} · sem rateio`,
      });
    for (const grupo of i.evidencia?.extracao?.grupos ?? [])
      linha(undefined, undefined, undefined, grupo);
  }
  return csvLinhas(linhas);
}

const estilo = `@page{size:A4 landscape;margin:11mm 10mm 13mm;@bottom-right{content:counter(page) ' / ' counter(pages);font:8pt sans-serif}}
body{margin:0;font:9pt/1.35 Arial,sans-serif;color:#132e3b;print-color-adjust:exact}h1{font-size:16pt;margin:0}p{margin:4pt 0}small{font-size:7.5pt;color:#446171}table{border-collapse:collapse;width:100%;font:inherit;table-layout:fixed;overflow-wrap:anywhere;margin:10pt 0}th,td{padding:4pt;border:0.5pt solid #c1d2d7;text-align:left;vertical-align:top}th{background:#144c50;color:white}tr{break-inside:avoid}.item{background:#e6f2f1;font-weight:bold}.numero{text-align:right;font-variant-numeric:tabular-nums}.soma{text-align:right;font-weight:bold;background:#f3f7f9}.grupo{background:#d6e5e9;font-weight:bold;break-after:avoid}.junta{break-after:avoid}.local{font-weight:600;color:#135850}small{overflow-wrap:anywhere}thead{display:table-header-group}`;
function DetalhesImpressos({ item: i }: { item: ItemComparado }) {
  const a = i.evidencia;
  if (!a) return null;
  const u = un(i.linha.unidade);
  return (
    <>
      {a.avisos.map((t) => (
        <tr key={t}>
          <td colSpan={10}>
            <b>Atenção: {t}</b>
          </td>
        </tr>
      ))}
      {a.extracao && (
        <tr className="junta">
          <td colSpan={10}>
            <b>Indícios do modelo completo · {a.extracao.regra.titulo}</b> ·{" "}
            {a.extracao.provas.length} com medida · {a.extracao.semMedida} sem
            medida única ou identidade válida. Fora do total do recorte.
          </td>
        </tr>
      )}
      {a.extracao?.grupos.map((g) => (
        <tr key={g.nome}>
          <td colSpan={8}>{g.nome}</td>
          <td className="numero">{g.lista.length} peça(s)</td>
          <td className="numero">
            {qtd(g.valor)} {u}
          </td>
        </tr>
      ))}
      {a.circuitos.map((c) => (
        <tr key={c.nome}>
          <td colSpan={6}>Circuito · {c.nome} · sem rateio</td>
          <td colSpan={2}>
            Projeto {qtd(c.previsto)} {u}
          </td>
          <td colSpan={2}>
            Indício IFC {qtd(c.valor)} {u}
          </td>
        </tr>
      ))}
      {a.porPiso.map((p) => (
        <tr key={p.piso}>
          <td colSpan={6}>
            <b>Subtotal por pavimento · {p.piso}</b>
          </td>
          <td colSpan={2}>
            Projeto {qtd(p.previsto)} {u}
          </td>
          <td colSpan={2}>
            Indício IFC {qtd(p.valor)} {u}
          </td>
        </tr>
      ))}
      <tr className="grupo">
        <td colSpan={10}>
          Detalhes do projeto · {i.linha.item} ·{" "}
          {a.confere
            ? "Soma simples coincide com o total"
            : "Conferir regra do quadro"}{" "}
          · {a.localizadas}/{a.parcelas} parcelas com indício. A conferir, sem
          aprovação.
        </td>
      </tr>
      {a.detalhes.map((v) => {
        const d = v.d;
        const ident = `${i.linha.item} · p. ${d.pagina}`;
        if (d.tipo === "quadro" || d.tipo === "total")
          return (
            <tr
              key={v.chave}
              className={d.tipo === "quadro" ? "junta" : "soma"}
            >
              <td colSpan={2}>{ident}</td>
              <td colSpan={8}>
                <b>
                  {d.tipo === "total" ? "Total do quadro · " : ""}
                  {[d.texto, ...d.fatores].filter(Boolean).join(" · ") ||
                    d.local}
                </b>
              </td>
            </tr>
          );
        return (
          <tr key={v.chave}>
            <td colSpan={2}>
              {ident}
              <br />
              <small>{d.local}</small>
            </td>
            <td colSpan={2}>
              {d.texto}
              {v.planta && (
                <>
                  <br />
                  <small>Planta indicada: {v.planta.nome}</small>
                </>
              )}
              {!v.planta && !!v.sugestoes.length && (
                <>
                  <br />
                  <small>
                    Verificar: {v.sugestoes.map((p) => p.nome).join(" / ")}
                  </small>
                </>
              )}
            </td>
            <td colSpan={2}>
              {d.tipo === "nota" ? "Nota" : "Projeto"}:{" "}
              {d.fatores.join(" · ") || "—"}
            </td>
            <td colSpan={3}>
              {v.base}
              {!!v.lista.length && (
                <>
                  <br />
                  <small>
                    {v.lista.length} peça(s) ·{" "}
                    {v.lista
                      .slice(0, 5)
                      .map((p) => "#" + p.peca.exp)
                      .join(", ")}
                    {v.lista.length > 5 ? " … CSV" : ""}
                  </small>
                </>
              )}
            </td>
            <td className="numero">
              {v.valor != null && (
                <>
                  IFC {qtd(v.valor)} {u}
                </>
              )}
              {v.delta != null && (
                <>
                  <br />Δ {diferenca(v.delta)}
                </>
              )}
            </td>
          </tr>
        );
      })}
    </>
  );
}
function Paginas({
  fonte: f,
  catalogo: cat,
  itens,
  refPdf,
  financeiro,
  filtro,
  pendencias,
  excluidas,
}: RelatorioIfc) {
  return (
    <>
      <h1>Memória de cálculo IFC · {f.obra.nome}</h1>
      <p>
        <b>
          {cat.atual.nome} · v{cat.atual.versao}
        </b>{" "}
        · {f.modelo} · {new Date().toLocaleString("pt-BR")}
      </p>
      <p>
        {f.recorte} · {filtro} · {itensTexto(itens.length)} · {pendencias}{" "}
        pendências e {excluidas} exclusões fora da soma.
      </p>
      {refPdf && (
        <p>
          Projeto: {refPdf.arquivo} · {refPdf.obra} · {refPdf.falhas.length}{" "}
          cabeçalhos não lidos. Fonte e página vêm do PDF.
        </p>
      )}
      <p>
        Prévia, não medição. IFC = parcelas do recorte, inclusive sugestões,
        simulações e rascunhos indicados. Δ = IFC − referência integral, sem
        rateio. Traço = sem base comparável, não zero. Execução = parcelas
        vinculadas a tarefas concluídas e aprovadas.
      </p>
      <small>
        SHA-256 {f.sha} · Catálogo {cat.revisao} ·{" "}
        {cat.responsavel || cat.usuario}
      </small>
      {refPdf && (
        <p>
          As colunas de IFC e diferenças referem-se ao recorte. Os grupos do
          modelo completo e os indícios das parcelas são alternativas de
          conferência, não somar entre si. Ausência de dado não é zero. Planta
          sugerida, circuito ou quantidade igual não atestam localização nem
          exequibilidade.
        </p>
      )}
      <table>
        <thead>
          <tr>
            {[
              "Item",
              "Fonte · código",
              "Discriminação do serviço",
              "UN",
              "Orçado",
              "Projeto",
              "IFC",
              "Δ orç.",
              "Δ proj.",
              "Execução",
            ].map((n, i) => (
              <th
                key={n}
                style={{ width: [8, 10, 25, 4, 8, 9, 9, 9, 9, 9][i] + "%" }}
              >
                {n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {itens.map(
            (
              {
                linha: l,
                conta: c,
                pdf,
                orcado,
                alerta,
                deltaPdf,
                deltaProjeto,
                deltaOrcado,
              },
              j,
            ) => (
              <Fragment key={l.id}>
                {l.grupo && l.grupo !== itens[j - 1]?.linha.grupo && (
                  <tr className="grupo">
                    <td colSpan={10}>{l.grupo}</td>
                  </tr>
                )}
                <tr className={c || itens[j].evidencia ? "item junta" : "item"}>
                  <td>{l.item || "—"}</td>
                  <td>
                    {pdf && pdf.fonte + " · "}
                    {l.codigo || "—"}
                  </td>
                  <td>
                    {l.descricao || l.composicao}
                    {alerta && (
                      <>
                        <br />
                        <small>
                          {alerta}
                          {pdf && ` · PDF: ${pdf.descricao}`}
                        </small>
                      </>
                    )}
                  </td>
                  <td>{un(l.unidade)}</td>
                  <td className="numero">{qtd(orcado)}</td>
                  <td className="numero">
                    {qtd(pdf?.quantidade)}
                    {pdf && (
                      <>
                        <br />
                        <small>
                          p. {pdf.pagina}
                          {!!deltaProjeto &&
                            ` · Δ orç. ${diferenca(deltaProjeto)}`}
                        </small>
                      </>
                    )}
                  </td>
                  <td className="numero">{qtd(c?.total)}</td>
                  <td className="numero">{diferenca(deltaOrcado)}</td>
                  <td className="numero">{diferenca(deltaPdf)}</td>
                  <td className="numero">{qtd(c?.aprovado)}</td>
                </tr>
                <DetalhesImpressos item={itens[j]} />
                {c && (
                  <>
                    <tr className="junta">
                      <td colSpan={3}>Bloco / pavimento / ambiente · tipo</td>
                      <td colSpan={4}>Regra e origem da parcela</td>
                      <td colSpan={2}>Peças × medida</td>
                      <td>Parcial</td>
                    </tr>
                    {c.locais.map(({ local, subtotal, contas }) => (
                      <Fragment key={local}>
                        {contas.map((a, k) => (
                          <tr key={k}>
                            <td colSpan={3}>
                              <span className="local">{local}</span> · {a.tipo}
                              {a.dimensoes && (
                                <>
                                  <br />
                                  <small>Cotas IFC: {a.dimensoes}</small>
                                </>
                              )}
                              <br />
                              <small>
                                {a.pecas
                                  .slice(0, 10)
                                  .map((p) => "#" + p.elemento.exp)
                                  .join(", ")}
                                {a.pecas.length > 10 ? " … ver CSV" : ""}
                              </small>
                            </td>
                            <td colSpan={4}>
                              {a.formula} · {a.origem}
                            </td>
                            <td colSpan={2} className="numero">
                              {expressao(a)}
                            </td>
                            <td className="numero">{qtd(a.total)}</td>
                          </tr>
                        ))}
                        {c.locais.length > 1 && (
                          <tr>
                            <td colSpan={9} className="soma">
                              Subtotal · {local}
                            </td>
                            <td className="soma">{qtd(subtotal)}</td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                    <tr>
                      <td colSpan={10} className="soma">
                        {l.composicao} · Equipe {qtd(c.equipe)} · TOTAL {l.item}{" "}
                        · {qtd(c.total)} {un(l.unidade)}
                        {financeiro &&
                          l.preco != null &&
                          ` × ${moeda(l.preco)} = ${moeda(l.preco * c.total)}`}
                      </td>
                    </tr>
                  </>
                )}
              </Fragment>
            ),
          )}
        </tbody>
      </table>
    </>
  );
}

// Janela independente: nao imprimir a cena WebGL nem montar todas as linhas
// no painel. React escapa inclusive nomes e textos externos do IFC e do PDF.
export function imprimirComparativo(r: RelatorioIfc) {
  const janela = window.open("", "_blank");
  if (!janela) return false;
  janela.opener = null;
  const doc = janela.document;
  doc.title = "Memória IFC · " + r.fonte.obra.nome;
  const css = doc.createElement("style");
  css.textContent = estilo;
  doc.head.appendChild(css);
  const root = createRoot(doc.body.appendChild(doc.createElement("main")));
  flushSync(() => root.render(<Paginas {...r} />));
  janela.focus();
  janela.print();
  return true;
}
