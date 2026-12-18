import { useState } from "react";
import type { inventarioMemorial } from "@/features/bim/inventario-memorial";
import { normalizar } from "@/features/bim/quantitativos";
import type { Elemento } from "@/features/bim/quantitativos";
import type { Servico } from "@/features/bim/execucao";
import type { ItemComparado } from "@/features/bim/memorial-comparativo";
import {
  circuito,
  type ConferenciaDetalhada,
  type DecisaoDetalhe,
  type PlantaMemorial,
  type Prova,
} from "@/features/bim/evidencias-memorial";
import { unidadeOrcamento } from "@/features/bim/correspondencia-orcamento";
import {
  qtd,
  diferenca,
  regraMemorial,
} from "@/features/bim/exportar-comparativo";

export type AcoesDetalhes = {
  inventario: ReturnType<typeof inventarioMemorial>;
  obra: string;
  plantas: PlantaMemorial[];
  escolher: (chave: string, decisao: DecisaoDetalhe) => void;
  recorte?: { guids: string[]; valor: number; unidade: string; regra: Servico };
  localizar: (pecas: Elemento[]) => void;
};
type Linha = ConferenciaDetalhada["detalhes"][number];
function Explorar({
  l,
  acoes,
  u,
}: {
  l: Linha;
  acoes: AcoesDetalhes;
  u: string;
}) {
  const [busca, buscar] = useState("");
  const [limite, mais] = useState(8);
  const termos = normalizar(busca).trim().split(/\s+/);
  const grupos = acoes.inventario.filter(
    (g) =>
      g.unidade === u &&
      termos.every((t) => normalizar(g.local + " " + g.fonte).includes(t)),
  );
  return (
    <details className="mc-catalogo-grupos">
      <summary>Procurar medidas do IFC em {u}</summary>
      <p>
        Um grupo por origem, local, classe, tipo e medida. Confira o escopo
        antes de usar. Medidas alternativas não se somam.
      </p>
      <input
        type="search"
        placeholder="Ex.: Térreo, eletrocalha, 50x50…"
        aria-label="Pesquisar medidas no modelo"
        value={busca}
        onChange={(e) => {
          buscar(e.target.value);
          mais(8);
        }}
      />
      <small>
        {grupos.length} grupo(s) mensuráveis. Para um subconjunto, use a seleção
        em Quantitativos.
      </small>
      {grupos.slice(0, limite).map((g) => (
        <div key={JSON.stringify([g.local, g.regra])} className="mc-piso">
          <div>
            {g.local}
            <small>
              {g.fonte} · {g.pecas.length} peça(s)
            </small>
            <b>
              {qtd(g.total)} {u}
            </b>
          </div>
          <button onClick={() => acoes.localizar(g.pecas)}>Ver no IFC</button>
          <button
            onClick={() =>
              acoes.escolher(l.chave, {
                regra: g.regra,
                guids: g.pecas.map((p) => p.guid),
              })
            }
          >
            Usar grupo nesta linha
          </button>
        </div>
      ))}
      {grupos.length > limite && (
        <button onClick={() => mais(limite + 12)}>Mais grupos</button>
      )}
    </details>
  );
}
function ConferirLinha({
  l,
  acoes,
  u,
}: {
  l: Linha;
  acoes: AcoesDetalhes;
  u: string;
}) {
  const { obra, plantas, escolher, recorte, localizar } = acoes;
  const sugeridas = new Set(l.sugestoes.map((p) => p.id));
  const url = (p: PlantaMemorial) => `/obras/${obra}/plantas/${p.id}`;
  return (
    <div className="mc-investigar">
      <div>
        <b>Planta da obra</b>
        {l.sugestoes.length > 0 && (
          <p>
            Para verificar · sugestão por nome/pavimento, sem validação
            espacial:
          </p>
        )}
        {l.sugestoes.map((p) => (
          <p key={p.id}>
            <a target="_blank" rel="noopener noreferrer" href={url(p)}>
              {p.nome} ↗
            </a>
          </p>
        ))}
        <select
          aria-label="Referenciar planta nesta linha"
          value={l.planta?.id ?? ""}
          onChange={(e) =>
            escolher(l.chave, { planta: e.target.value || undefined })
          }
        >
          <option value="">Sem planta indicada</option>
          {[...l.sugestoes, ...plantas.filter((p) => !sugeridas.has(p.id))].map(
            (p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
                {plantas.filter((a) => a.nome === p.nome).length > 1
                  ? " · " + p.id.slice(0, 6)
                  : ""}
              </option>
            ),
          )}
        </select>
        {l.planta && (
          <p>
            <a target="_blank" rel="noopener noreferrer" href={url(l.planta)}>
              Abrir planta indicada ↗
            </a>
          </p>
        )}
      </div>
      <div>
        <b>Recorte para conferência</b>
        {l.manual ? (
          <p>
            <button
              onClick={() =>
                escolher(l.chave, { guids: undefined, regra: undefined })
              }
            >
              Retirar recorte local
            </button>
          </p>
        ) : recorte?.unidade === u && l.d.tipo === "parcela" ? (
          <>
            <p>
              {regraMemorial(recorte.regra)} · {recorte.guids.length} peça(s) ·{" "}
              {qtd(recorte.valor)} {u}
            </p>
            <button
              onClick={() =>
                escolher(l.chave, {
                  guids: recorte.guids,
                  regra: recorte.regra,
                })
              }
            >
              Usar recorte nesta linha
            </button>
          </>
        ) : (
          <p>
            Em Quantitativos, escolha as peças e leve uma medida em {u} ao
            orçamento. Use um recorte com identidades e medidas únicas.
          </p>
        )}
        {!l.manual && l.d.tipo === "parcela" && u !== "%" && (
          <Explorar l={l} acoes={acoes} u={u} />
        )}
        <small>
          Rascunho local desta revisão e PDF. Não registra vínculo de equipe,
          execução ou aprovação.
        </small>
        {!!l.lista.length && (
          <>
            <p>
              <button onClick={() => localizar(l.lista.map((p) => p.peca))}>
                Ver {l.lista.length} peça(s) no IFC
              </button>
            </p>
            <Pecas lista={l.lista} />
          </>
        )}
      </div>
    </div>
  );
}
function Pecas({ lista }: { lista: Prova[] }) {
  return (
    <details>
      <summary>Identificadores e circuitos</summary>
      <div className="mc-identificadores">
        {lista.map(({ peca: e, valor }) => (
          <p key={e.exp}>
            #{e.exp} · {e.nome} · {qtd(valor)} · {e.local} {circuito(e)}
            <small>{e.guid}</small>
          </p>
        ))}
      </div>
    </details>
  );
}
function LinhaProjeto({
  l,
  acoes,
  url,
  u,
}: {
  l: Linha;
  acoes: AcoesDetalhes;
  url: string;
  u: string;
}) {
  const [aberto, mudar] = useState(false);
  const { d } = l;
  const origem = (
    <a
      target="_blank"
      rel="noopener noreferrer"
      href={url + "#page=" + d.pagina}
    >
      p. {d.pagina}
    </a>
  );
  if (d.tipo === "quadro" || d.tipo === "total")
    return (
      <p className="mc-secao">
        {origem} · {d.tipo === "total" ? "Total · " : ""}
        {[d.texto, ...d.fatores].filter(Boolean).join(" · ") || d.local}
      </p>
    );
  return (
    <div className="mc-linha-projeto">
      <span>
        {origem} · {d.local}
        <strong>{d.texto || "Sem comentário"}</strong>
        {l.planta ? (
          <small>Planta: {l.planta.nome}</small>
        ) : (
          !!l.sugestoes.length && (
            <small>{l.sugestoes.length} planta(s) a conferir</small>
          )
        )}
      </span>
      <span>
        <small>Projeto · colunas do quadro</small>
        {d.fatores.join(" · ") || "—"}
      </span>
      <span>
        <small>IFC · {l.base}</small>
        <b>
          {qtd(l.valor)}
          {l.valor != null && " " + u}
        </b>
        {l.delta !== undefined && (
          <strong className={l.delta ? "mc-aviso" : ""}>
            Δ {diferenca(l.delta)} {u}
          </strong>
        )}
      </span>
      <button aria-expanded={aberto} onClick={() => mudar(!aberto)}>
        {aberto ? "Recolher" : "Conferir"}
      </button>
      {aberto && <ConferirLinha l={l} acoes={acoes} u={u} />}
    </div>
  );
}
export function QuadroEvidencias({
  item,
  acoes,
  url,
}: {
  item: ItemComparado;
  acoes: AcoesDetalhes;
  url: string;
}) {
  const a = item.evidencia;
  if (!a) return null;
  const u = unidadeOrcamento(item.linha.unidade);
  const { extracao: x } = a;
  return (
    <div className="mc-evidencias">
      <h4>Conferência por detalhe · projeto × modelo completo</h4>
      <p>
        Indícios para revisão, separados do cálculo do recorte. Quantidades
        iguais não comprovam localização, especificação ou exequibilidade.
      </p>
      {a.avisos.map((v) => (
        <p className="mc-aviso" key={v}>
          {v}
        </p>
      ))}
      {x && (
        <div className="mc-indicios">
          <strong>{x.regra.titulo}</strong>
          <p>
            {x.provas.length} peça(s) com medida · {x.semMedida} sem medida
            única ou identidade válida.{" "}
            {x.total != null && (
              <b>
                Subtotal candidato: {qtd(x.total)} {u}.
              </b>
            )}
          </p>

          {a.porPiso.map((p) => (
            <div key={p.piso} className="mc-piso">
              <b>{p.piso}</b>
              <span>
                Projeto {qtd(p.previsto)} · IFC {qtd(p.valor)} {u}
              </span>
              {!!p.lista.length && (
                <button
                  onClick={() => acoes.localizar(p.lista.map((v) => v.peca))}
                >
                  Ver no IFC
                </button>
              )}
            </div>
          ))}
          {!!a.circuitos.length && (
            <details>
              <summary>
                Circuitos com várias salas · {a.circuitos.length}
              </summary>
              <p>
                Somente os conjuntos com todas as salas identificadas no
                memorial. Não somar ao pavimento nem distribuir pelas salas.
              </p>
              {a.circuitos.map((c) => (
                <div key={c.nome} className="mc-piso">
                  <span>
                    {c.nome}
                    <small>
                      Projeto {qtd(c.previsto)} · IFC {qtd(c.valor)} {u}
                    </small>
                  </span>
                  <button
                    onClick={() => acoes.localizar(c.lista.map((p) => p.peca))}
                  >
                    Ver no IFC
                  </button>
                </div>
              ))}
            </details>
          )}
          {!!x.grupos.length && (
            <details>
              <summary>
                Fontes, dimensões e peças · {x.grupos.length} grupo(s)
              </summary>
              {x.grupos.map((g) => (
                <div key={g.nome}>
                  <div className="mc-piso">
                    <span>
                      {g.nome} · {g.lista.length} peça(s) ·{" "}
                      <b>
                        {qtd(g.valor)} {u}
                      </b>
                    </span>
                    <button
                      onClick={() =>
                        acoes.localizar(g.lista.map((v) => v.peca))
                      }
                    >
                      Ver no IFC
                    </button>
                  </div>
                  <Pecas lista={g.lista} />
                </div>
              ))}
            </details>
          )}
        </div>
      )}
      <p>
        <b>
          {a.localizadas} de {a.parcelas} linhas numéricas com indício IFC
        </b>{" "}
        ·{" "}
        {a.confere
          ? "Soma simples das últimas colunas igual ao total."
          : "Conferir a regra do quadro, descontos, arredondamentos ou unidades. Sem rateio."}
      </p>
      {a.detalhes.map((l) => (
        <LinhaProjeto key={l.chave} l={l} acoes={acoes} url={url} u={u} />
      ))}
    </div>
  );
}
