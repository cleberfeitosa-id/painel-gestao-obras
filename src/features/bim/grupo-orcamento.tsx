import {
  AprovarQuantitativo,
  type ContextoAprovacao,
} from "@/features/bim/aprovar-quantitativo";
import { useState } from "react";
import Link from "next/link";
import { VincularTarefa, type Atribuir } from "@/features/bim/vincular-tarefa";
import { situacaoVinculo, type TarefaIfc } from "@/features/bim/avanco-ifc";
import { Focus, ChevronDown } from "lucide-react";
import { normalizar, type Elemento } from "@/features/bim/quantitativos";
import {
  compativel,
  equacao,
  referenciaLinha,
  revisaoParcelas,
  type GrupoMemorial,
  type LinhaOrcamentoIfc,
  type Parcela,
} from "@/features/bim/memorial-orcamento";
import {
  comparacao,
  valorReferencia,
  textoAvanco,
} from "@/features/bim/exportar-memorial";

type Propriedades = {
  aprovacao?: ContextoAprovacao;
  tarefas?: TarefaIfc[];
  atribuir: Atribuir;
  expandido: boolean;
  grupo: GrupoMemorial;
  linhas: LinhaOrcamentoIfc[];
  localizar: (pecas: Elemento[]) => void;
  decidir: (parcelas: Parcela[], id: string | null | undefined) => void;
};

function EscolherLinha({
  linhas,
  parcelas,
  decidir,
  fechar,
}: Pick<Propriedades, "linhas" | "decidir"> & {
  parcelas: Parcela[];
  fechar: () => void;
}) {
  const [busca, buscar] = useState("");
  const [id, escolher] = useState("");
  const [inicial] = useState(() => revisaoParcelas(parcelas));
  if (inicial !== revisaoParcelas(parcelas))
    return (
      <div role="alert">
        A equipe alterou este grupo. Confira as peças antes de associar.
        <button onClick={fechar}>Fechar</button>
      </div>
    );
  const unidade = parcelas[0].calculo!.unidade;
  const palavras = normalizar(busca).trim().split(/\s+/);
  const opcoes = new Set(parcelas[0].opcoes?.map((o) => o.id));
  const candidatas = linhas
    .filter(
      (l) =>
        compativel(l, unidade) &&
        palavras.every((p) =>
          normalizar(
            [referenciaLinha(l), l.descricao, l.composicao].join(" "),
          ).includes(p),
        ),
    )
    .sort((a, b) => Number(opcoes.has(b.id)) - Number(opcoes.has(a.id)));
  const atual = candidatas.find((l) => l.id === id);
  return (
    <div className="escolher-linha">
      <b>
        Associar {parcelas.length} em {unidade}
      </b>
      <input
        aria-label="Buscar linha do orçamento"
        placeholder="Código, grupo ou serviço"
        value={busca}
        onChange={(e) => {
          buscar(e.target.value);
          escolher("");
        }}
      />
      <small>
        {candidatas.length > 20
          ? "Primeiras 20 de " + candidatas.length + " linhas. Refine a busca."
          : candidatas.length + " linhas com composição e unidade compatíveis."}
      </small>
      <div className="candidatas">
        {candidatas.slice(0, 20).map((l) => (
          <button
            key={l.id}
            aria-pressed={l.id === id}
            onClick={() => escolher(l.id)}
          >
            <b>{referenciaLinha(l)}</b>
            {l.descricao}
          </button>
        ))}
      </div>
      {atual && <p>Composição · {atual.composicao}</p>}
      <div className="linha">
        <button onClick={fechar}>Cancelar</button>
        <button
          className="primario"
          disabled={!atual}
          onClick={() => {
            decidir(parcelas, id);
            fechar();
          }}
        >
          Aplicar a {parcelas.length}
        </button>
      </div>
    </div>
  );
}

export function GrupoOrcamento({
  aprovacao,
  tarefas,
  atribuir,
  expandido,
  grupo: g,
  linhas,
  localizar,
  decidir,
}: Propriedades) {
  const [aberto, abrir] = useState(expandido);
  const [limite, mostrar] = useState(8);
  const [edicao, editar] = useState<number | "grupo">();
  const i = g.linha,
    primeiro = g.parcelas[0];
  const sugeridos = g.parcelas.filter((p) => p.situacao === "Sugerido");
  const localizaveis = g.parcelas.filter((p) => p.elemento.id !== undefined);
  const excede = i && g.totalServico - i.quantidade > 1e-9;
  const homogeneo = g.parcelas.every(
    (p) =>
      p.calculo &&
      p.calculo.unidade === primeiro.calculo?.unidade &&
      p.elemento.classe === primeiro.elemento.classe &&
      p.elemento.tipo === primeiro.elemento.tipo &&
      p.elemento.nome === primeiro.elemento.nome &&
      p.regra === primeiro.regra &&
      p.motivo === primeiro.motivo &&
      p.situacao !== "Excluído",
  );
  return (
    <article className="grupo-orc">
      {g.local && <b className="ambiente-ifc">{g.local}</b>}
      <button
        className="titulo-grupo"
        aria-expanded={aberto}
        onClick={() => abrir(!aberto)}
      >
        <span>
          <small>
            {i ? referenciaLinha(i) : "Sem vínculo"} · {g.parcelas.length}{" "}
            {g.parcelas.length === 1 ? "peça" : "peças"}
          </small>
          <strong>{i?.descricao || primeiro.justificativa}</strong>
        </span>
        <ChevronDown />
      </button>
      {i && (
        <>
          <strong className="equacao">{equacao(g)}</strong>
          <p className={excede ? "excedente" : ""}>{comparacao(g)}</p>
          {valorReferencia(g) && <p>Referência · {valorReferencia(g)}</p>}
          {textoAvanco(g) && <p className="avanco-ifc">{textoAvanco(g)}</p>}
        </>
      )}
      {aberto && (
        <>
          {i && (
            <details>
              <summary>Composição e coeficientes</summary>
              <p>{i.composicao}</p>
              {i.coeficientes?.map((texto, n) => (
                <p key={n}>{texto}</p>
              ))}
              <small>Os insumos já fazem parte do serviço.</small>
            </details>
          )}
          {i && aprovacao && (
            <AprovarQuantitativo
              ctx={aprovacao}
              parcelas={g.parcelas}
              atribuir={atribuir}
            />
          )}
          <div className="acoes-orc">
            {g.parcelas.length > 1 && (
              <button
                disabled={!localizaveis.length}
                onClick={() => localizar(g.parcelas.map((p) => p.elemento))}
              >
                <Focus />
                Ver grupo
              </button>
            )}
            {i && sugeridos.length > 0 && g.parcelas.length > 1 && (
              <button
                className="primario"
                onClick={() => decidir(sugeridos, i.id)}
              >
                Conferir {sugeridos.length}
              </button>
            )}
            {homogeneo && g.parcelas.length > 1 && (
              <button onClick={() => editar("grupo")}>
                Escolher linha para o grupo
              </button>
            )}
            {i && sugeridos.length > 1 && (
              <button onClick={() => decidir(sugeridos, null)}>
                Excluir {sugeridos.length} sugestões
              </button>
            )}
          </div>
          {i && tarefas && g.parcelas.length > 1 && (
            <VincularTarefa
              parcelas={g.parcelas.filter((p) => p.parcela > 0)}
              tarefas={tarefas}
              atribuir={atribuir}
            />
          )}
          {edicao === "grupo" && (
            <EscolherLinha
              parcelas={g.parcelas}
              linhas={linhas}
              decidir={decidir}
              fechar={() => editar(undefined)}
            />
          )}
          {g.parcelas.slice(0, limite).map((p) => {
            const e = p.elemento,
              id = p.identidade;
            return (
              <div className="peca-orc" key={e.exp}>
                <div className="linha">
                  <small>
                    {p.situacao} · {id.referencia}
                  </small>
                  <button
                    title="Localizar peça no modelo"
                    disabled={e.id === undefined}
                    onClick={() => localizar([e])}
                  >
                    <Focus />
                    Localizar
                  </button>
                </div>
                <b>{id.titulo}</b>
                <p>{id.local}</p>
                <p>Ambiente · {p.ambiente}</p>
                {p.vinculo && (
                  <>
                    <p>
                      {situacaoVinculo(p.vinculo)} ·{" "}
                      {p.vinculo.autor ?? "Equipe"} · revisão{" "}
                      {p.vinculo.sequencia}
                    </p>
                    {p.vinculo.tarefa && (
                      <Link
                        target="_blank"
                        href={"/tarefas/" + p.vinculo.tarefa_id}
                      >
                        {p.vinculo.tarefa} ↗
                      </Link>
                    )}
                  </>
                )}
                {id.detalhe && <p>{id.detalhe}</p>}
                {p.calculo && (
                  <strong className="equacao">{p.calculo.formula}</strong>
                )}
                <p>{p.justificativa}</p>
                {!p.linha &&
                  (p.opcoes ?? (p.item ? [p.item] : [])).map((opcao) => (
                    <p key={opcao.id}>
                      Candidata · {referenciaLinha(opcao)} · {opcao.descricao}
                    </p>
                  ))}
                <details>
                  <summary>Dados técnicos</summary>
                  {e.classe} · GUID {e.guid || "ausente"}
                  {p.item && (
                    <p>Sugestão inicial · {referenciaLinha(p.item)}</p>
                  )}
                </details>
                {!p.bloqueado && (
                  <div className="acoes-orc">
                    {i && p.situacao === "Sugerido" && (
                      <button onClick={() => decidir([p], i.id)}>
                        Conferir
                      </button>
                    )}
                    {p.calculo && p.situacao !== "Excluído" && (
                      <button onClick={() => editar(e.exp)}>
                        {i ? "Corrigir" : "Associar"}
                      </button>
                    )}
                    {p.situacao !== "Excluído" && (
                      <button onClick={() => decidir([p], null)}>
                        Excluir
                      </button>
                    )}
                    {(p.situacao === "Excluído" ||
                      p.situacao === "Conferido") && (
                      <button onClick={() => decidir([p], undefined)}>
                        Restaurar
                      </button>
                    )}
                  </div>
                )}
                {tarefas && p.parcela > 0 && (
                  <VincularTarefa
                    parcelas={[p]}
                    tarefas={tarefas}
                    atribuir={atribuir}
                  />
                )}
                {p.situacao === "Revisar" &&
                  p.vinculo?.decisao === "conferir" && (
                    <button onClick={() => decidir([p], undefined)}>
                      Remover vínculo anterior
                    </button>
                  )}
                {edicao === e.exp && (
                  <EscolherLinha
                    parcelas={[p]}
                    linhas={linhas}
                    decidir={decidir}
                    fechar={() => editar(undefined)}
                  />
                )}
              </div>
            );
          })}
          {limite < g.parcelas.length && (
            <button onClick={() => mostrar(limite + 20)}>Ver mais peças</button>
          )}
        </>
      )}
    </article>
  );
}
