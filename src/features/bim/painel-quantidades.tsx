import { rede } from "./rede-elemento";
import { buscarResumo } from "./resumo-tabela";
import { TabelaResumo } from "./tabela-resumo";
import { tubo, rotuloDn, tubos, somarTubos } from "@/features/bim/tubos-dn";
import { Materiais } from "@/features/bim/lista-tubos";
import { PainelFrente } from "@/features/bim/painel-frente";
import {
  aditiva,
  nomeMedida,
  medidaIfc,
} from "@/features/bim/estatisticas-ifc";
import {
  AcoesIsolamento,
  type ControleGrupo,
} from "@/features/bim/acoes-grupo";
import {
  EstatisticasGrupo,
  type ControleEtiquetas,
} from "@/features/bim/estatisticas-grupo";
import { MemoriaQuantidade } from "@/features/bim/memoria-quantidade";
import { EstimarInsumos } from "@/features/bim/perguntas-obra";
import { useMemo, useState, useLayoutEffect, useRef } from "react";
import {
  ArrowRight,
  Table2,
  Search,
  Focus,
  FileSpreadsheet,
  ChartNoAxesCombined,
  List,
  NotebookText,
  ListFilter,
  ChevronRight,
  Check,
  Box,
  MousePointer2,
} from "lucide-react";
import { medidas, resumo, type Servico } from "@/features/bim/execucao";
import { type Elemento } from "@/features/bim/quantitativos";
import type { Escolhida } from "@/features/bim/selecao-integrada";
import {
  nomesEscopo,
  origemPecas,
  resolverPecas,
  type EscopoPecas,
} from "@/features/bim/escopo-trabalho";

import { Topo, LinhaMenu, num } from "./explorador-ifc";
import { Botao } from "@/components/ui/botao";
import { EscolhaMedida } from "./escolha-medida";
import "./quantidades-ifc.css";
const telas = {
  resumo: "Quantitativos",
  escopo: "Conjunto de peças",
  materiais: "Materiais dos tubos",
  pecas: "Peças do conjunto",
  regra: "Regra de cálculo",
  memoria: "Memória de cálculo",
  analise: "Analisar propriedades",
  frente: "Planejar frente de serviço",
  insumos: "Estimar areia e cimento",
  orcamento: "Conferir no orçamento",
};
type Pagina = keyof typeof telas;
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
    criterios: string;
    bloqueados: ReadonlySet<number>;
    producao: Map<string, number>;
    etiquetas: ControleEtiquetas;
    fonteExecucao: string;
    modelo: Elemento[];
    fechar: () => void;
    destacarTubos: (itens: Elemento[]) => void;
    destacar: (itens: Elemento[]) => void;
  },
) {
  const { grupo, filtro, modelo, escopo, regra } = p;
  const [tabela, verTabela] = useState(false);
  const [pagina, abrir] = useState<Pagina>("resumo");
  const [limite, limitar] = useState(24);
  const [busca, buscar] = useState("");
  const painel = useRef<HTMLElement>(null);
  const retorno = useRef({ y: 0, id: "" });
  const itens = useMemo(
    () => resolverPecas(escopo, grupo, filtro, modelo),
    [escopo, grupo, filtro, modelo],
  );
  const campos = useMemo(() => medidas(modelo), [modelo]);
  const campo = campos.get(regra);
  const unidade = regra === "reboco" ? "m²" : (campo?.unidade ?? "UN");
  const nomeRegra = campo
    ? nomeMedida(campo)
    : regra === "reboco"
      ? "Reboco"
      : regra === "caixa42"
        ? "Caixas 4×2"
        : "Contar peças";
  const regraCsv = campo
    ? `${campo.nome} · ${unidade} (${campo.conjunto})`
    : `${nomeRegra} · ${unidade}`;
  const n = itens.length;
  const resultadoCalculo = useMemo(
    () => resumo(itens, regra, p.producao),
    [itens, regra, p.producao],
  );
  const { total, medidos, informados, executado } = resultadoCalculo;
  // Mesma apresentação do Explorador e de Materiais, sem arredondar valores pequenos a zero.
  const resultado = !medidos
    ? "Sem dados"
    : total !== 0 && Math.abs(total) < 0.001
      ? medidaIfc(total, unidade)
      : `${num(total)} ${unidade}`;
  const contagem = {
    selecao: grupo.length,
    filtro: filtro.length,
    modelo: modelo.length,
  };
  const canos = useMemo(() => tubos(itens), [itens]);
  const metragem = useMemo(() => somarTubos(canos), [canos]);
  const origem = useMemo(() => origemPecas(itens, grupo), [itens, grupo]);
  const fora = useMemo(
    () =>
      itens.filter((e) => e.id === undefined || p.bloqueados.has(e.id)).length,
    [itens, p.bloqueados],
  );
  const conjunto = nomesEscopo[escopo];
  const texto =
    escopo === "filtro"
      ? p.criterios || "Sem filtros aplicados"
      : escopo === "selecao"
        ? "Peças marcadas na obra"
        : "Inclui peças ocultas e fora da vista";
  const qtd = (v: number) => `${num(v)} ${v === 1 ? "peça" : "peças"}`;
  const atual = !n ? "escopo" : pagina;
  const principal = atual === "resumo";
  const titulo = principal || !n ? p.destino : telas[atual];
  const orcar = p.destino === "Orçamento";
  const somavel = !campo || aditiva(campo);
  const permiteFrente =
    !!p.obra && !orcar && medidos > 0 && total > 0 && somavel;
  const estima = total > 0 && (unidade === "m³" || regra === "reboco");
  const lista = useMemo(() => {
    const chave = busca.trim();
    if (atual !== "pecas" || !chave) return itens;
    const recorte = buscarResumo(
      { pecas: itens, servico: "elemento", regra: "Contar" },
      chave,
    );
    return "pecas" in recorte ? recorte.pecas : [];
  }, [atual, itens, busca]);
  function ir(destino: Pagina) {
    if (principal)
      retorno.current = {
        y: painel.current?.querySelector(".ex-rolagem")?.scrollTop ?? 0,
        id: (document.activeElement as HTMLElement)?.dataset.acao ?? "",
      };
    abrir(destino);
  }
  function voltar() {
    if (!principal && n) {
      abrir("resumo");
      return;
    }
    if (escopo === "filtro") p.explorar();
    else p.fechar();
  }
  useLayoutEffect(() => {
    const el = painel.current;
    if (!el || !el.getClientRects().length) return;
    const conteudo = el.querySelector<HTMLElement>(".ex-rolagem");
    const id = principal ? retorno.current.id : "";
    const alvo = id
      ? el.querySelector<HTMLElement>(`[data-acao="${id}"]`)
      : null;
    if (conteudo) conteudo.scrollTop = principal ? retorno.current.y : 0;
    (alvo ?? el.querySelector<HTMLElement>("h2"))?.focus({
      preventScroll: true,
    });
  }, [atual, principal]);
  function escolher(e: EscopoPecas) {
    if (p.etiquetas.ativas) {
      const alvo = resolverPecas(e, grupo, filtro, modelo);
      p.etiquetas.exibir(alvo, alvo.length > 0, p.etiquetas.medida);
    }
    retorno.current = { id: "escopo", y: 0 };
    buscar("");
    limitar(24);
    p.escolher(e);
    abrir("resumo");
  }
  function filtros() {
    p.explorar();
  }
  const escopos = ["selecao", "filtro", "modelo"] as const;
  const detalhes = {
    selecao: grupo.length
      ? "Peças marcadas no modelo ou na planta"
      : "Sem peças selecionadas",
    filtro: p.criterios || "Nenhum filtro aplicado",
    modelo: "Inclui peças ocultas e fora da vista",
  };
  return (
    <aside
      ref={painel}
      className="consulta vidro ex-painel qt-painel"
      aria-label={p.destino}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.target instanceof HTMLSelectElement) return;
        if (e.defaultPrevented) return;
        if (e.target instanceof HTMLInputElement && e.target.value) {
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        voltar();
      }}
    >
      <Topo
        titulo={titulo}
        fechar={p.fechar}
        recolher="Recolher painel"
        voltar={(!principal && !!n) || escopo === "filtro" ? voltar : undefined}
      />
      <div className="rolagem ex-rolagem" key={atual}>
        {atual === "escopo" && (
          <section className="ex-secao">
            <h3>Quais peças medir?</h3>
            {!n && (
              <p className="ex-nota" role="status">
                {escopo === "selecao"
                  ? "Seleção vazia. Marque peças no 3D ou escolha um conjunto."
                  : "Nenhuma peça neste conjunto. Revise o filtro ou escolha outro conjunto."}
              </p>
            )}
            {escopos.map((e) => {
              const Icone =
                e === "modelo"
                  ? Box
                  : e === "selecao"
                    ? MousePointer2
                    : ListFilter;
              if (e === "selecao" && !grupo.length) return null;
              const criar = e === "filtro" && !p.criterios;
              if (criar)
                return (
                  <LinhaMenu
                    id="explorar"
                    key={e}
                    Icone={ListFilter}
                    titulo="Filtrar elementos"
                    dado="Por pavimento, DN, material ou tipo"
                    acao={filtros}
                  />
                );
              return (
                <button
                  key={e}
                  data-escopo={e}
                  className="ex-linha"
                  aria-pressed={e === escopo}
                  disabled={!contagem[e]}
                  onClick={() => escolher(e)}
                >
                  <Icone aria-hidden />
                  <span>
                    {e === "selecao"
                      ? "Seleção"
                      : "filtro" === e
                        ? "Filtro do Explorador"
                        : "Modelo inteiro"}
                    <small>{detalhes[e]}</small>
                  </span>
                  <b>{num(contagem[e])}</b>
                  {e === escopo && contagem[e] > 0 ? (
                    <Check aria-hidden />
                  ) : (
                    <ChevronRight aria-hidden />
                  )}
                </button>
              );
            })}
            {p.criterios && (
              <button className="ex-link" onClick={filtros}>
                <ListFilter />
                Editar filtros
              </button>
            )}
          </section>
        )}
        {principal && (
          <>
            <LinhaMenu
              id="escopo"
              titulo={`${conjunto} · ${qtd(n)}`}
              dado={texto}
              Icone={
                escopo === "modelo"
                  ? Box
                  : escopo === "filtro"
                    ? ListFilter
                    : MousePointer2
              }
              acao={() => ir("escopo")}
            />
            <section
              className="qt-resumo"
              aria-label="Resultado do cálculo"
              aria-live="polite"
            >
              <button
                data-acao="regra"
                className="qt-regra"
                onClick={() => ir("regra")}
                aria-label={`Alterar cálculo: ${nomeRegra}`}
              >
                <span>
                  {nomeRegra}
                  <strong>{resultado}</strong>
                </span>
                <span>
                  Alterar <ChevronRight aria-hidden />
                </span>
              </button>
              <div>
                {num(medidos)} de {qtd(n)} com medida
                {fora > 0 ? ` · ${num(fora)} fora da vista` : ""}
              </div>
              {medidos < n && (
                <p className="alerta">
                  {medidos ? "Resultado parcial." : "Sem medida válida."}{" "}
                  {num(n - medidos)} sem valor único para esta regra.
                </p>
              )}
              {!somavel && (
                <p className="alerta">
                  Soma de dimensões individuais. Não representa quantidade de
                  serviço.
                </p>
              )}
              <div className="qt-execucao">
                Executado · tarefas{" "}
                <b>
                  {informados ? `${num(executado)} ${unidade}` : "Sem dados"}
                </b>
              </div>
            </section>
            {canos.length > 0 && (
              <LinhaMenu
                id="materiais"
                Icone={FileSpreadsheet}
                titulo="Materiais dos tubos"
                dado={[
                  `${num(canos.length)} trechos`,
                  metragem.metros != null
                    ? `${num(metragem.metros)} m${metragem.medidos < canos.length ? " (parcial)" : ""}`
                    : "Sem metragem",
                  metragem.pendentes
                    ? `${num(metragem.pendentes)} a conferir`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                acao={() => ir("materiais")}
              />
            )}
            <LinhaMenu
              id="pecas"
              titulo="Peças do conjunto"
              Icone={List}
              acao={() => ir("pecas")}
            />
            {!orcar && (
              <LinhaMenu
                id="analise"
                Icone={ChartNoAxesCombined}
                titulo="Analisar propriedades"
                acao={() => ir("analise")}
              />
            )}
            <LinhaMenu
              id="memoria"
              titulo="Memória de cálculo"
              Icone={NotebookText}
              acao={() => ir("memoria")}
            />
            {estima && (
              <LinhaMenu
                id="insumos"
                titulo={telas.insumos}
                acao={() => ir("insumos")}
              />
            )}
            {permiteFrente && (
              <LinhaMenu
                id="frente"
                titulo={telas.frente}
                acao={() => ir("frente")}
              />
            )}
            {p.conferir && !orcar && (
              <LinhaMenu
                id="orcamento"
                titulo="Conferir no orçamento"
                dado="Não aprova quantidades"
                acao={() => ir("orcamento")}
              />
            )}
            {orcar && (
              <div className="qt-acoes">
                <button
                  className="ex-link"
                  disabled={fora === n}
                  onClick={() => p.controle.destacar(itens)}
                >
                  Destacar
                </button>
                <button
                  className="ex-link"
                  disabled={fora === n}
                  onClick={() => p.controle.isolar(itens)}
                >
                  Isolar
                </button>
                <button
                  className="ex-link"
                  aria-haspopup="dialog"
                  data-acao="tabela"
                  onClick={() => verTabela(true)}
                >
                  <Table2 />
                  Ver tabela
                </button>
              </div>
            )}
            {p.controle.isoladas && (
              <AcoesIsolamento controle={p.controle} regra={regra} />
            )}
          </>
        )}
        {!principal && atual !== "escopo" && (
          <p className="ex-nota qt-contexto">
            {conjunto} · {qtd(n)}
            {escopo === "filtro" && p.criterios ? " · " + p.criterios : ""}
          </p>
        )}
        {atual === "regra" && (
          <EscolhaMedida
            regra
            itens={itens}
            catalogo={campos}
            atual={regra}
            escolher={(s) => {
              p.definir(s);
              voltar();
            }}
          />
        )}
        {atual === "materiais" && (
          <Materiais
            contexto={`${conjunto} · ${texto}`}
            bloqueados={p.bloqueados}
            itens={itens}
            sha={p.sha}
            destacar={p.destacarTubos}
            isolar={p.controle.isolar}
            sair={p.controle.sair}
            isoladas={p.controle.isoladas}
          />
        )}
        {atual === "pecas" && (
          <>
            <label className="busca qt-busca">
              <Search aria-hidden />
              <input
                type="search"
                aria-label="Localizar peça no conjunto"
                placeholder="ID, DN, tipo ou pavimento"
                value={busca}
                onChange={(e) => {
                  buscar(e.target.value);
                  limitar(24);
                }}
              />
            </label>
            <p className="ex-nota">
              {qtd(lista.length)} · A busca nesta lista não altera o cálculo.
            </p>
            {!lista.length && (
              <button className="ex-link" onClick={() => buscar("")}>
                Limpar busca
              </button>
            )}
            {lista.slice(0, limite).map((e) => {
              const t = tubo(e);
              return (
                <button
                  className="ex-linha"
                  disabled={e.id === undefined || p.bloqueados.has(e.id)}
                  key={e.exp}
                  onClick={() => p.destacar([e])}
                >
                  <span>
                    {t
                      ? `${rotuloDn(t)} · ${t.serie}`
                      : [rede(e).dn, e.nome].filter(Boolean).join(" · ")}
                    <small>
                      #{e.exp} · {e.local}
                    </small>
                    {(e.id === undefined || p.bloqueados.has(e.id)) && (
                      <small>Fora da vista</small>
                    )}
                  </span>
                  <Focus aria-hidden />
                </button>
              );
            })}
            {lista.length > limite && (
              <button className="ex-link" onClick={() => limitar(limite + 30)}>
                Mostrar mais peças
              </button>
            )}
          </>
        )}
        {atual === "analise" && (
          <EstatisticasGrupo
            controle={p.controle}
            usarMedida={(s) => {
              p.definir(s);
              voltar();
            }}
            catalogo={campos}
            itens={itens}
            regra={regra}
            etiquetas={p.etiquetas}
          />
        )}
        {atual === "memoria" && (
          <>
            <section className="qt-fonte">
              <b>Origem das peças</b>
              <span>
                {num(origem.simbolos)} com símbolo na planta ·{" "}
                {num(origem.projecoes)} com projeção no PDF ·{" "}
                {num(origem.demais)} demais peças IFC
              </span>
              <span>
                Cada peça IFC conta uma vez. Projeção não confirma símbolo.
              </span>
            </section>
            <MemoriaQuantidade
              detalhada
              itens={itens}
              regra={regra}
              campo={campo}
              escopo={conjunto}
              unidade={unidade}
              total={resultadoCalculo}
              valores={p.producao}
              fonte={p.fonteExecucao}
            />
          </>
        )}
        {atual === "insumos" && estima && (
          <EstimarInsumos
            aberto
            key={regra}
            total={total}
            area={regra === "reboco"}
            parcial={medidos < n}
          />
        )}
        {atual === "frente" && permiteFrente && p.obra && (
          <PainelFrente
            obra={p.obra}
            sessao={p.sessao}
            orcamento={p.orcamento}
            escolher={p.escolherOrcamento}
            sha={p.sha}
            itens={itens}
            regra={regra}
            unidade={unidade}
            escopo={conjunto}
          />
        )}
        {atual === "orcamento" && (
          <>
            <b>
              {nomeRegra} · {resultado}
            </b>
            <p className="ex-nota">
              {num(medidos)} de {qtd(n)} com medida. Confira os vínculos e a
              versão do orçamento antes de prosseguir.
            </p>
          </>
        )}
      </div>
      {principal && !orcar && (
        <footer className="ex-rodape">
          <Botao
            variante="contorno"
            disabled={fora === n}
            onClick={() => p.controle.destacar(itens)}
          >
            Destacar
          </Botao>
          <Botao
            variante="contorno"
            disabled={fora === n}
            onClick={() => p.controle.isolar(itens)}
          >
            Isolar
          </Botao>
          <Botao
            className="ex-principal"
            aria-haspopup="dialog"
            data-acao="tabela"
            onClick={() => verTabela(true)}
          >
            <Table2 />
            Ver tabela
          </Botao>
        </footer>
      )}
      {atual === "pecas" && (
        <footer className="ex-rodape">
          <Botao
            className="ex-principal"
            disabled={fora === n}
            onClick={() => p.destacar(itens)}
          >
            Enquadrar conjunto
          </Botao>
        </footer>
      )}
      {p.conferir && (atual === "orcamento" || (orcar && principal)) && (
        <footer className="ex-rodape qt-conferir">
          <small>Conferir não aprova quantidades.</small>
          <Botao
            className="ex-principal"
            disabled={!medidos || total <= 0}
            onClick={() => p.conferir?.(itens, regra, escopo)}
          >
            Conferir {medidos ? resultado : ""} no orçamento <ArrowRight />
          </Botao>
        </footer>
      )}
      {tabela && principal && (
        <TabelaResumo
          key={p.sha}
          fonte={{ pecas: itens, servico: regra, regra: regraCsv }}
          contexto={`${conjunto} · ${texto}`}
          nomeArquivo={`quantitativos-${escopo}`}
          sha={p.sha}
          unidade={unidade}
          somavel={somavel}
          fechar={() => verTabela(false)}
          destacar={p.destacar}
          bloqueados={p.bloqueados}
        />
      )}
    </aside>
  );
}
