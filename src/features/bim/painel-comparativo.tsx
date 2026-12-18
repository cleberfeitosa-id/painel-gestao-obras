"use client";

import { inventarioMemorial } from "@/features/bim/inventario-memorial";
import {
  QuadroEvidencias,
  type AcoesDetalhes,
} from "@/features/bim/quadro-evidencias";
import {
  indiceMemorial,
  compararDetalhes,
  medirDetalhe,
  type RascunhoDetalhes,
  type PlantaMemorial,
} from "@/features/bim/evidencias-memorial";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Download, Printer, X, MapPin } from "lucide-react";
import { normalizar, type Elemento } from "@/features/bim/quantitativos";
import { useVinculosIfc } from "@/features/bim/usar-vinculos-ifc";
import {
  moeda,
  referenciaLinha,
  type CatalogoIfc,
  type FonteMemorial,
  type Parcela,
} from "@/features/bim/memorial-orcamento";
import { unidadeOrcamento as un } from "@/features/bim/correspondencia-orcamento";
import {
  aceitaSimulacao,
  compararMemorial,
  consolidarModelo,
  podeSimular,
  type ItemComparado,
} from "@/features/bim/memorial-comparativo";
import {
  ReferenciaProjeto,
  type ReferenciaMemorial,
} from "@/features/bim/referencia-memorial";
import { baixarCsv } from "@/features/bim/exportar-memorial";
import {
  csvComparativo,
  imprimirComparativo,
  qtd,
  diferenca,
  regraMemorial,
  itensTexto,
  expressao,
  type RelatorioIfc,
} from "@/features/bim/exportar-comparativo";
import "./memorial-comparativo.css";

type Props = {
  fonte: FonteMemorial;
  catalogo: CatalogoIfc;
  modelo: Elemento[];
  plantas: PlantaMemorial[];
  parcelas: Parcela[];
  financeiro: boolean;
  localizar: (e: Elemento[]) => void;
  fechar: () => void;
};
type Dados = Omit<Props, "fechar"> & {
  referencia?: ReferenciaMemorial;
  semOrigem?: number;
};

export default function PainelComparativo(p: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [inspecao, ver] = useState(false);
  const [todo, mudar] = useState(false);
  const [referencia, usar] = useState<ReferenciaMemorial>();
  useEffect(() => {
    const d = dialogo.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const props = {
    ...p,
    referencia,
    localizar: (itens: Elemento[]) => {
      dialogo.current?.close();
      ver(true);
      p.localizar(itens);
    },
  };
  return createPortal(
    <>
      {inspecao && (
        <button
          className="retomar-memorial-ifc"
          onClick={() => {
            dialogo.current?.showModal();
            ver(false);
          }}
        >
          Voltar ao memorial
        </button>
      )}
      <dialog
        ref={dialogo}
        className="mc-ifc"
        aria-labelledby="titulo-mc"
        onCancel={p.fechar}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="mc-topo">
          <div>
            <h2 id="titulo-mc">Memória de cálculo IFC</h2>
            <p>
              {p.fonte.obra.nome} · {p.catalogo.atual.nome} v
              {p.catalogo.atual.versao} · {p.fonte.modelo}
            </p>
          </div>
          <button aria-label="Fechar memória de cálculo" onClick={p.fechar}>
            <X size={18} />
          </button>
        </div>
        <div className="mc-rolagem">
          <div className="mc-escopo">
            <label>
              Base IFC
              <select
                value={todo ? "modelo" : "atual"}
                onChange={(e) => mudar(e.target.value === "modelo")}
              >
                <option value="atual">
                  Recorte atual · {p.parcelas.length} peças
                </option>
                <option value="modelo">
                  Modelo inteiro · vínculos da equipe
                </option>
              </select>
            </label>
            <span>
              {todo
                ? "Todas as regras desta revisão. Somente vínculos da equipe na soma. Indícios e rascunhos de detalhe ficam à parte."
                : p.fonte.recorte + " · " + regraMemorial(p.fonte.servico)}
            </span>
          </div>
          <ReferenciaProjeto obra={p.fonte.obra.nome} usar={usar} />
          {todo ? (
            <Modelo key={referencia?.url} {...props} />
          ) : (
            <Quadro key={referencia?.url} {...props} />
          )}
        </div>
      </dialog>
    </>,
    document.body,
  );
}
function Modelo(p: Dados & { modelo: Elemento[] }) {
  const { fonte, catalogo, modelo } = p;
  const { dados, erro, atualizar } = useVinculosIfc({
    obra: fonte.obra.id,
    orcamento: catalogo.atual.id,
    versao: catalogo.atual.versao,
    usuario: catalogo.usuario,
    sha: fonte.sha,
    somenteParcelas: true,
  });
  const base = useMemo(
    () => dados && consolidarModelo(fonte, catalogo, modelo, dados.registros),
    [fonte, catalogo, modelo, dados],
  );
  if (erro)
    return (
      <p role="alert">
        {erro} <button onClick={atualizar}>Tentar novamente</button>
      </p>
    );
  if (!base || !dados)
    return <p role="status">Conferindo as regras da equipe…</p>;
  return (
    <Quadro
      {...p}
      {...base}
      financeiro={p.financeiro && dados.financeiro}
      fonte={{
        ...fonte,
        recorte: `Modelo inteiro · ${modelo.length} peças · todas as regras da equipe`,
      }}
    />
  );
}
const filtros = {
  todos: "Todos os itens",
  cobertos: "Com cálculo IFC",
  faltam: "Sem cálculo IFC",
  diferentes: "Com diferenças",
  pendentes: "Revisar referência PDF",
  alertas: "Especificação ou cobertura a conferir",
  indicios: "Com indício IFC por serviço",
  semLocal: "Detalhe sem localização IFC",
  quadros: "Revisar cálculo do quadro",
};
type Filtro = keyof typeof filtros;
function Quadro({
  modelo,
  plantas,
  fonte,
  catalogo,
  parcelas,
  financeiro,
  referencia,
  semOrigem,
  localizar,
}: Dados) {
  const [simular, escolher] = useState("");
  const [busca, buscar] = useState("");
  const [filtro, filtrar] = useState<Filtro>("todos");
  const [limite, mostrar] = useState(35);
  const [erro, avisar] = useState("");
  const refPdf = referencia?.pdf;
  const unidades = useMemo(
    () => new Set(parcelas.filter(podeSimular).map((p) => p.calculo!.unidade)),
    [parcelas],
  );
  const opcoes = useMemo(
    () =>
      catalogo.linhas.filter(
        (l) => unidades.has(un(l.unidade)) && aceitaSimulacao(l, un(l.unidade)),
      ),
    [catalogo, unidades],
  );
  const id = opcoes.some((l) => l.id === simular) ? simular : "";
  const chaveLocal =
    refPdf?.hash &&
    JSON.stringify([
      "detalhes-ifc-v1",
      catalogo.usuario,
      fonte.obra.id,
      catalogo.atual.id,
      catalogo.atual.versao,
      catalogo.revisao,
      fonte.sha,
      refPdf.hash,
    ]);
  const [escolhas, salvar] = useState<RascunhoDetalhes>(() => {
    try {
      const d =
        chaveLocal && JSON.parse(localStorage.getItem(chaveLocal) ?? "null");
      return d && typeof d === "object" ? d : {};
    } catch {
      return {};
    }
  });
  const indice = useMemo(() => indiceMemorial(modelo), [modelo]);
  const inventario = useMemo(
    () => (refPdf ? inventarioMemorial(indice) : []),
    [refPdf, indice],
  );
  const recorte = useMemo(() => {
    if (
      semOrigem !== undefined ||
      !parcelas.length ||
      parcelas.some(
        (p) => p.bloqueado || p.situacao === "Excluído" || !p.calculo,
      )
    )
      return;
    const unidade = un(parcelas[0].calculo?.unidade);
    const guids = parcelas.map((p) => p.elemento.guid);
    const provas = medirDetalhe(guids, fonte.servico, indice, unidade);
    if (provas)
      return {
        guids,
        valor: Number(provas.reduce((n, p) => n + p.valor, 0).toFixed(8)),
        unidade,
        regra: fonte.servico,
      };
  }, [fonte.servico, indice, parcelas, semOrigem]);
  const acoes: AcoesDetalhes = {
    inventario,
    plantas,
    obra: fonte.obra.id,
    recorte,
    localizar,
    escolher: (k, d) => {
      const novo = { ...escolhas, [k]: { ...escolhas[k], ...d } };
      salvar(novo);
      try {
        if (!chaveLocal) throw Error();
        localStorage.setItem(chaveLocal, JSON.stringify(novo));
        avisar("");
      } catch {
        avisar(
          "Rascunho disponível apenas nesta janela. Não foi possível salvar neste navegador.",
        );
      }
    },
  };
  const {
    itens: comparacao,
    fora,
    comparados,
    semPar,
  } = useMemo(
    () => compararMemorial(fonte, catalogo, parcelas, refPdf, id),
    [fonte, catalogo, parcelas, refPdf, id],
  );
  const itens = useMemo(
    () =>
      comparacao.map((i) => ({
        ...i,
        evidencia: compararDetalhes(i, indice, plantas, escolhas),
      })),
    [comparacao, indice, plantas, escolhas],
  );
  const cobertos = itens.filter((i) => i.conta).length;
  const excluidas = parcelas.filter((p) => p.situacao === "Excluído").length;
  const pendencias =
    Array.from(fora.values()).reduce((n, ps) => n + ps.length, semOrigem ?? 0) -
    excluidas;
  const revisar = itens.filter((i) => i.pdf && i.alerta).length;
  const modo =
    !refPdf &&
    ["pendentes", "alertas", "indicios", "semLocal", "quadros"].includes(filtro)
      ? "todos"
      : filtro;
  const termos = normalizar(busca).trim().split(/\s+/);
  const visiveis = itens.filter(
    ({
      linha: l,
      conta,
      deltaOrcado,
      deltaPdf,
      deltaProjeto,
      alerta,
      evidencia: a,
    }) => {
      if (
        (modo === "alertas" && !a?.avisos.length) ||
        (modo === "indicios" &&
          !a?.extracao?.provas.length &&
          !a?.localizadas) ||
        (modo === "semLocal" &&
          (!a || (a.parcelas && a.localizadas >= a.parcelas))) ||
        (modo === "quadros" && (!a || a.confere)) ||
        (modo === "cobertos" && !conta) ||
        (modo === "faltam" && conta) ||
        (modo === "pendentes" && !alerta) ||
        (modo === "diferentes" && !deltaOrcado && !deltaPdf && !deltaProjeto)
      )
        return false;
      const texto = normalizar(
        [
          referenciaLinha(l),
          l.descricao,
          l.composicao,
          ...(a?.detalhes.map(({ d, planta, sugestoes }) =>
            [
              d.texto,
              d.local,
              d.secao,
              planta?.nome,
              ...sugestoes.map((p) => p.nome),
            ].join(" "),
          ) ?? []),
        ].join(" "),
      );
      return termos.every((t) => texto.includes(t));
    },
  );
  const relatorio: RelatorioIfc = {
    fonte,
    catalogo,
    refPdf,
    financeiro,
    itens: visiveis,
    pendencias,
    excluidas,
    filtro: [filtros[modo], busca].filter(Boolean).join(" · "),
  };
  return (
    <>
      {!!opcoes.length && (
        <div className="mc-simular">
          <label>
            Simular peças sem vínculo
            <select value={id} onChange={(e) => escolher(e.target.value)}>
              <option value="">Não atribuir a um serviço</option>
              {opcoes.map((l) => (
                <option key={l.id} value={l.id}>
                  {referenciaLinha(l)} · {l.descricao} ({un(l.unidade)})
                  {!l.composicao_id && " · sem composição"}
                </option>
              ))}
            </select>
          </label>
          <span>
            {id
              ? "Somente neste recorte. Confira o serviço antes de usar a prévia."
              : "Opcional · Só peças com medida compatível e sem decisão. Não grava na obra."}
          </span>
        </div>
      )}
      <div className="mc-resumo">
        <strong>
          {cobertos} de {itens.length} itens com cálculo no recorte
        </strong>
        {refPdf && (
          <strong>
            {comparados} de {refPdf.servicos.length} itens do PDF com mesma
            chave
          </strong>
        )}
        {!!revisar && (
          <span className="mc-aviso">
            {itensTexto(revisar)} com descrição divergente
          </span>
        )}
        <span>
          {pendencias} pendências · {excluidas} exclusões
        </span>
      </div>
      {refPdf && (
        <p>
          <strong>
            {itens.reduce((n, i) => n + (i.evidencia?.detalhes.length ?? 0), 0)}{" "}
            linhas de projeto
          </strong>{" "}
          · {plantas.length} plantas cadastradas ·{" "}
          {
            itens.filter(
              (i) =>
                i.evidencia?.extracao?.provas.length ||
                i.evidencia?.localizadas,
            ).length
          }{" "}
          serviços com indícios. Abra o item para conferir por ambiente, trecho
          ou prancha. Os indícios do modelo completo não entram na soma IFC do
          recorte.
        </p>
      )}
      {(pendencias > 0 || excluidas > 0) && (
        <details>
          <summary>Fora da soma · revisar origens</summary>
          {!!semOrigem && (
            <p>{semOrigem} vínculos sem peça ou regra única nesta revisão.</p>
          )}
          {Array.from(fora, ([motivo, ps]) => (
            <p key={motivo}>
              {ps.length} × {motivo}{" "}
              <button onClick={() => localizar(ps.map((p) => p.elemento))}>
                Localizar
              </button>
            </p>
          ))}
        </details>
      )}
      {!!semPar.length && (
        <details>
          <summary>{semPar.length} itens do PDF sem comparação</summary>
          <p>
            Confira a obra, a versão, o item, o código e a unidade. Percentuais
            exigem conferir a escala.
          </p>
          <div className="mc-pendentes">
            {semPar.map((s, i) => (
              <p key={i}>
                <a
                  href={referencia!.url + "#page=" + s.pagina}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  p. {s.pagina}
                </a>{" "}
                · {s.item} · {s.fonte} {s.codigo} · {s.unidade} · {s.descricao}
              </p>
            ))}
          </div>
        </details>
      )}
      <p className="mc-legenda">
        Δ = IFC do recorte − referência integral do item. Uma diferença não
        comprova erro. Traço indica ausência de base comparável, não zero.{" "}
        {refPdf &&
          "PDF: item, código e unidade iguais não garantem o mesmo escopo. Confira as descrições."}
      </p>
      <div className="mc-controles">
        <input
          type="search"
          placeholder="Item, sala, trecho ou planta"
          aria-label="Pesquisar itens da memória"
          value={busca}
          onChange={(e) => {
            buscar(e.target.value);
            mostrar(35);
          }}
        />
        <select
          aria-label="Filtrar itens da memória"
          value={modo}
          onChange={(e) => {
            filtrar(e.target.value as Filtro);
            mostrar(35);
          }}
        >
          {Object.entries(filtros).map(
            ([k, n]) =>
              (![
                "pendentes",
                "alertas",
                "indicios",
                "semLocal",
                "quadros",
              ].includes(k) ||
                refPdf) && (
                <option key={k} value={k}>
                  {n}
                </option>
              ),
          )}
        </select>
        <span>{itensTexto(visiveis.length)}</span>
        <button
          disabled={!visiveis.length}
          onClick={() =>
            baixarCsv(
              csvComparativo(relatorio),
              `comparacao-ifc-${fonte.sha.slice(0, 10)}-v${catalogo.atual.versao}.csv`,
            )
          }
        >
          <Download size={15} /> CSV
        </button>
        <button
          disabled={!visiveis.length}
          className="mc-principal"
          onClick={() =>
            avisar(
              imprimirComparativo(relatorio)
                ? ""
                : "Autorize a janela de impressão.",
            )
          }
        >
          <Printer size={15} /> Imprimir / PDF
        </button>
      </div>
      {erro && <p role="alert">{erro}</p>}
      <div className="mc-grade mc-colunas">
        <b>Item · código</b>
        <b>Serviço</b>
        <b>Un.</b>
        <b>Orçado</b>
        <b>Projeto</b>
        <b>IFC</b>
        <b>Δ orçado</b>
        <b>Δ projeto</b>
        <b>Exec. aprovada</b>
      </div>
      {visiveis.slice(0, limite).map((i, n) => (
        <div key={i.linha.id}>
          {i.linha.grupo && visiveis[n - 1]?.linha.grupo !== i.linha.grupo && (
            <h3>{i.linha.grupo}</h3>
          )}
          <Item
            item={i}
            acoes={acoes}
            url={referencia?.url}
            financeiro={financeiro}
            localizar={localizar}
          />
        </div>
      ))}
      {!visiveis.length && <p>Nenhum item com esses filtros.</p>}
      {limite < visiveis.length && (
        <button onClick={() => mostrar(limite + 50)}>Mostrar mais itens</button>
      )}
      <p className="mc-legenda">
        O CSV e a impressão incluem todos os itens do filtro, mesmo os
        recolhidos. Não lançam medições ou compras.
      </p>
    </>
  );
}
function Item({
  item: i,
  acoes,
  url,
  financeiro,
  localizar,
}: {
  item: ItemComparado;
  acoes: AcoesDetalhes;
  url?: string;
  financeiro: boolean;
  localizar: Dados["localizar"];
}) {
  const { linha: l, conta: c, pdf } = i;
  const unidade = un(l.unidade);
  const [aberto, abrir] = useState(false);
  return (
    <details className="mc-item" onToggle={(e) => abrir(e.currentTarget.open)}>
      <summary className="mc-grade">
        <span>
          <ChevronRight size={14} />
          <b>{l.item || "—"}</b>
          <small>{l.codigo}</small>
        </span>
        <span>
          {l.descricao || l.composicao || "Serviço sem descrição"}
          <small>
            {c
              ? `${c.pecas} ${c.pecas === 1 ? "peça" : "peças"} · ${c.equipe === c.total ? "Equipe" : "Prévia"}`
              : "Sem cálculo IFC"}
            {i.evidencia && ` · ${i.evidencia.detalhes.length} linhas PDF`}
            {!!i.evidencia?.avisos.length && (
              <span className="mc-aviso">
                {" "}
                · Conferir especificação ou cobertura
              </span>
            )}
            {!!i.evidencia?.extracao?.provas.length && " · Indício IFC"}
            {i.alerta && " · " + i.alerta}
          </small>
        </span>
        <span data-label="Unidade">{unidade}</span>
        <span data-label="Orçado">{qtd(i.orcado)}</span>
        <span data-label="Projeto">{qtd(pdf?.quantidade)}</span>
        <b data-label="IFC">{qtd(c?.total)}</b>
        <span data-label="Δ orçado" className={i.deltaOrcado ? "mc-aviso" : ""}>
          {diferenca(i.deltaOrcado)}
        </span>
        <span data-label="Δ projeto" className={i.deltaPdf ? "mc-aviso" : ""}>
          {diferenca(i.deltaPdf)}
        </span>
        <span data-label="Exec. aprovada">{qtd(c?.aprovado)}</span>
      </summary>
      {aberto && (
        <div className="mc-detalhe">
          {pdf && (
            <p>
              <a
                href={url + "#page=" + pdf.pagina}
                target="_blank"
                rel="noopener noreferrer"
              >
                PDF · p. {pdf.pagina}
              </a>{" "}
              · {pdf.fonte} {pdf.codigo} · {pdf.descricao} ·{" "}
              <strong>
                Projeto − orçado: {diferenca(i.deltaProjeto)} {unidade}
              </strong>
            </p>
          )}
          <p>
            Composição: {l.composicao || "sem vínculo"}
            {financeiro && l.preco != null && c && (
              <>
                {" "}
                · Referência: {qtd(c.total)} {unidade} × {moeda(l.preco)} ={" "}
                {moeda(c.total * l.preco)}
              </>
            )}
          </p>
          {url && <QuadroEvidencias item={i} acoes={acoes} url={url} />}
          {c ? (
            <>
              {c.locais.map(({ local, contas, subtotal }) => (
                <section key={local}>
                  <div className="mc-local">
                    <strong>{local}</strong>
                    <button
                      onClick={() =>
                        localizar(
                          contas.flatMap((a) => a.pecas.map((p) => p.elemento)),
                        )
                      }
                    >
                      <MapPin size={14} />
                      Localizar
                    </button>
                  </div>
                  {contas.map((a, k) => (
                    <div key={k} className="mc-conta">
                      <span>
                        {a.tipo}
                        {a.dimensoes && <small>Cotas IFC: {a.dimensoes}</small>}
                        <small>
                          {a.origem} · {a.formula}
                        </small>
                      </span>
                      <span>{expressao(a)}</span>
                      <b>
                        {qtd(a.total)} {unidade}
                      </b>
                      <details>
                        <summary>
                          {a.pecas.length}{" "}
                          {a.pecas.length === 1 ? "referência" : "referências"}{" "}
                          IFC
                        </summary>
                        {a.pecas.map((p) => (
                          <p key={p.elemento.guid}>
                            #{p.elemento.exp} · {p.identidade.titulo} ·{" "}
                            {p.elemento.guid}{" "}
                            {p.vinculo?.tarefa && " · " + p.vinculo.tarefa}
                          </p>
                        ))}
                      </details>
                    </div>
                  ))}
                  <p className="mc-soma">
                    Subtotal · {qtd(subtotal)} {unidade}
                  </p>
                </section>
              ))}
              <strong>
                Total IFC · {qtd(c.total)} {unidade} · Vínculos da equipe:{" "}
                {qtd(c.equipe)} {unidade}
              </strong>
            </>
          ) : (
            <p>
              Sem parcela compatível neste recorte. Verifique a regra de
              quantidade e os vínculos do serviço.
            </p>
          )}
        </div>
      )}
    </details>
  );
}
