import { PainelFrente } from "@/features/bim/painel-frente";
import { aditiva } from "@/features/bim/estatisticas-ifc";
import { AcoesGrupo, type ControleGrupo } from "@/features/bim/acoes-grupo";
import {
  EstatisticasGrupo,
  type ControleEtiquetas,
} from "@/features/bim/estatisticas-grupo";
import { MemoriaQuantidade } from "@/features/bim/memoria-quantidade";
import { RegraQuantidade, EstimarInsumos } from "@/features/bim/perguntas-obra";
import { useMemo, useState } from "react";
import { ArrowRight, Download, Filter, X } from "lucide-react";
import { medidas, resumo, type Servico } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";
import type { Escolhida } from "@/features/bim/selecao-integrada";
import {
  csvPecas,
  nomesEscopo,
  origemPecas,
  resolverPecas,
  type EscopoPecas,
} from "@/features/bim/escopo-trabalho";

export type Levantamento = {
  grupo: Escolhida[];
  escopo: EscopoPecas;
  escolher: (e: EscopoPecas) => void;
  regra: Servico;
  definir: (s: Servico) => void;
  explorar: () => void;
  destino: "Quantitativos" | "Orçamento";
  orcamento?: string;
  escolherOrcamento: (id?: string) => void;
  conferir?: (itens: Elemento[], regra: Servico, escopo: EscopoPecas) => void;
};
export function PainelQuantidades(
  p: Levantamento & {
    controle: ControleGrupo;
    obra?: string;
    sessao: string;
    sha: string;
    filtro: Elemento[];
    producao: Map<string, number>;
    etiquetas: ControleEtiquetas;
    fonteExecucao: string;
    modelo: Elemento[];
    fechar: () => void;
    destacar: (itens: Elemento[]) => void;
  },
) {
  const { grupo, filtro, modelo, escopo, regra } = p;
  const [limite, limitar] = useState(30);
  const itens = resolverPecas(escopo, grupo, filtro, modelo);
  const campos = useMemo(() => medidas(modelo), [modelo]);
  const unidade =
    regra === "reboco" ? "m²" : (campos.get(regra)?.unidade ?? "UN");
  const opcoes = new Map<Servico, string>([
    ["elemento", "Contar peças · UN"],
    ["caixa42", "Caixas 4×2 · UN"],
    ["reboco", "Reboco · m²"],
  ]);
  for (const [id, c] of campos)
    opcoes.set(id, `${c.nome} · ${c.unidade} (${c.conjunto})`);
  const n = itens.length;
  const resultadoCalculo = resumo(itens, regra, p.producao);
  const { total, medidos, executado, informados } = resultadoCalculo;
  const resultado =
    total.toLocaleString("pt-BR", { maximumFractionDigits: 3 }) + " " + unidade;
  const origem = origemPecas(itens, grupo);
  const contagem = {
    selecao: grupo.length,
    filtro: filtro.length,
    modelo: modelo.length,
  };
  function baixar() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([csvPecas(itens, regra, opcoes.get(regra)!, p.sha)], {
        type: "text/csv;charset=utf-8",
      }),
    );
    a.download = `quantitativos-${escopo}-${p.sha.slice(0, 8)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <aside className="consulta vidro trabalho" aria-label={p.destino}>
      <header>
        <h2>{p.destino}</h2>
        <button onClick={p.fechar} aria-label="Recolher painel">
          <X />
        </button>
      </header>
      <div className="rolagem">
        <fieldset>
          <legend>
            Quais peças {p.destino === "Orçamento" ? "conferir" : "contar"}?
          </legend>
          <div className="segmentos">
            {(["selecao", "filtro", "modelo"] as const).map((e) => (
              <button
                key={e}
                aria-pressed={escopo === e}
                onClick={() => {
                  if (p.etiquetas.ativas) {
                    const alvo = resolverPecas(e, grupo, filtro, modelo);
                    p.etiquetas.exibir(
                      alvo,
                      alvo.length > 0,
                      p.etiquetas.medida,
                    );
                  }
                  p.escolher(e);
                }}
              >
                {nomesEscopo[e]} · {contagem[e]}
              </button>
            ))}
          </div>
        </fieldset>
        <button className="texto" onClick={p.explorar}>
          <Filter />
          Consultas por disciplina e filtros
        </button>
        <label>
          Regra de quantidade
          <RegraQuantidade opcoes={opcoes} valor={regra} mudar={p.definir} />
        </label>
        {n === 0 ? (
          <p role="status">
            {escopo === "selecao"
              ? "Selecione peças no modelo ou escolha outro conjunto."
              : "Nenhuma peça neste conjunto."}
          </p>
        ) : (
          <>
            <AcoesGrupo controle={p.controle} itens={itens} regra={regra} />
            <section className="resumo-ux" aria-live="polite">
              <b>
                {nomesEscopo[escopo]} · {n} {n === 1 ? "peça" : "peças"}
              </b>
              <strong>{medidos ? resultado : "Sem dados"}</strong>
            </section>
            <div className="campo">
              Executado · tarefas
              <b>
                {informados
                  ? executado.toLocaleString("pt-BR", {
                      maximumFractionDigits: 3,
                    }) +
                    " " +
                    unidade
                  : "Sem dados"}
              </b>
            </div>
            {p.obra &&
              p.destino === "Quantitativos" &&
              medidos > 0 &&
              total > 0 &&
              (!campos.has(regra) || aditiva(campos.get(regra)!)) && (
                <PainelFrente
                  obra={p.obra}
                  sessao={p.sessao}
                  orcamento={p.orcamento}
                  escolher={p.escolherOrcamento}
                  sha={p.sha}
                  itens={itens}
                  regra={regra}
                  unidade={unidade}
                  escopo={nomesEscopo[escopo]}
                />
              )}
            {p.destino === "Quantitativos" && (
              <EstatisticasGrupo
                controle={p.controle}
                usarMedida={p.definir}
                catalogo={campos}
                itens={itens}
                escopo={nomesEscopo[escopo]}
                regra={regra}
                etiquetas={p.etiquetas}
              />
            )}
            <MemoriaQuantidade
              itens={itens}
              regra={regra}
              campo={campos.get(regra)}
              escopo={nomesEscopo[escopo]}
              unidade={unidade}
              total={resultadoCalculo}
              valores={p.producao}
              fonte={p.fonteExecucao}
            />
            {medidos < n && (
              <p className="alerta">
                Resultado parcial. {n - medidos} sem medida única aplicável.
              </p>
            )}
            {total > 0 && (unidade === "m³" || regra === "reboco") && (
              <EstimarInsumos
                key={regra}
                total={total}
                area={regra === "reboco"}
                parcial={medidos < n}
              />
            )}
            <details>
              <summary>Origem da quantidade</summary>
              <div className="campo">
                Com símbolo na planta<b>{origem.simbolos}</b>
              </div>
              <div className="campo">
                Com projeção no PDF<b>{origem.projecoes}</b>
              </div>
              <div className="campo">
                Outras peças IFC<b>{origem.demais}</b>
              </div>
              <p>
                Cada peça IFC conta uma vez. Uma projeção não confirma um
                símbolo.
              </p>
            </details>
            <details>
              <summary>Ver lista · {n}</summary>
              <button className="texto" onClick={() => p.destacar(itens)}>
                Enquadrar conjunto
              </button>
              {itens.slice(0, limite).map((e) => (
                <button
                  key={e.exp}
                  className="linha-peca"
                  onClick={() => p.destacar([e])}
                >
                  {e.nome} · #{e.exp}
                  <small>{e.local}</small>
                </button>
              ))}
              {n > limite && (
                <button onClick={() => limitar(limite + 50)}>Ver mais</button>
              )}
            </details>
            <button className="texto" onClick={baixar}>
              <Download />
              Exportar CSV
            </button>
          </>
        )}
      </div>
      {p.conferir && (
        <footer>
          <small>Conferir não aprova quantidades.</small>
          <button
            className="primario"
            disabled={!medidos || total <= 0}
            onClick={() => p.conferir?.(itens, regra, escopo)}
          >
            Conferir {medidos ? resultado : ""} no orçamento <ArrowRight />
          </button>
        </footer>
      )}
    </aside>
  );
}
