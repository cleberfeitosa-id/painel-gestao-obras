import {
  Fragment,
  useId,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Search,
  X,
  Focus,
} from "lucide-react";
import type { Elemento } from "./quantitativos";
import { medidaIfc } from "./estatisticas-ifc";
import {
  buscarResumo,
  ordenarResumo,
  detalheLinha,
  elementosLinha,
  exportarResumo,
  linhasResumo,
  totaisResumo,
  type FonteTabela,
  type Ordem,
  type Por,
} from "./resumo-tabela";
import "./tabela-resumo.css";

const nomes = {
  tipo: "Tipo",
  pavimento: "Pavimento",
  peca: "Peça",
  total: "Material",
  trecho: "Trecho",
};
const tamanho = 40;
const larguraMovel = "(max-width: 700px)";
function observarLargura(f: () => void) {
  const m = window.matchMedia(larguraMovel);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
}
const compacto = () => window.matchMedia(larguraMovel).matches;
const fmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const num = fmt.format;
const valor = (n?: number) =>
  n === undefined
    ? "—"
    : n !== 0 && Math.abs(n) < 0.001
      ? medidaIfc(n)
      : num(n);
type Props = {
  fonte: FonteTabela;
  sha: string;
  contexto: string;
  unidade: string;
  somavel?: boolean;
  nomeArquivo: string;
  fechar: () => void;
  destacar: (itens: Elemento[]) => void;
  bloqueados?: ReadonlySet<number>;
};
export function TabelaResumo({
  fonte,
  sha,
  contexto,
  unidade,
  somavel = true,
  nomeArquivo,
  fechar,
  destacar,
  bloqueados,
}: Props) {
  const dlg = useRef<HTMLDialogElement>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const id = useId();
  const movel = useSyncExternalStore(observarLargura, compacto);
  const materiais = "tubos" in fonte;
  const contar = !materiais && fonte.servico === "elemento";
  const opcoes: Por[] = materiais
    ? ["total", "pavimento", "trecho"]
    : ["tipo", "pavimento", "peca"];
  const [por, agrupar] = useState<Por>(opcoes[0]);
  const [busca, buscar] = useState("");
  const [pagina, paginar] = useState(0);
  const [detalhe, expandir] = useState<number>();
  const [ordem, ordenar] = useState<Ordem>(materiais ? "dn" : "quantidade");
  const [desc, inverter] = useState(!materiais);
  const filtrada = useMemo(() => buscarResumo(fonte, busca), [fonte, busca]);
  const todas = useMemo(() => linhasResumo(filtrada, por), [filtrada, por]);
  const linhas = useMemo(
    () => ordenarResumo(todas, ordem, desc),
    [todas, ordem, desc],
  );
  const totais = useMemo(() => totaisResumo(linhas), [linhas]);
  const unidadePeca = (q: number) =>
    materiais ? (q === 1 ? "trecho" : "trechos") : q === 1 ? "peça" : "peças";
  const comDn =
    materiais || (por !== "pavimento" && todas.some((l) => l.dn != null));
  const comLocal = materiais ? por !== "total" : por === "peca";
  const individual = por === "peca" || por === "trecho";
  const mostrarN = !individual && !contar;
  const primeiro = Math.min(
    pagina * tamanho,
    Math.max(0, Math.floor((linhas.length - 1) / tamanho) * tamanho),
  );
  const fim = Math.min(primeiro + tamanho, linhas.length);
  const rotulo =
    por === "pavimento" && !materiais
      ? "Pavimento"
      : materiais
        ? "Especificação"
        : por === "peca"
          ? "Elemento"
          : "Tipo";
  const textoRegra = materiais
    ? "Comprimento de projeto"
    : contar
      ? "Total do recorte"
      : fonte.regra;
  useLayoutEffect(() => {
    const d = dlg.current!;
    const origem = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (origem instanceof HTMLElement && origem.isConnected)
        origem.focus({ preventScroll: true });
    };
  }, []);
  function reiniciar(p = 0) {
    paginar(p);
    expandir(undefined);
    rolagem.current?.scrollTo(0, 0);
  }
  function mudarBusca(s: string) {
    buscar(s);
    reiniciar();
  }
  function mudarGrupo(k: Por) {
    if (k === por) return;
    agrupar(k);
    reiniciar();
    ordenar(
      k === "trecho" || k === "peca"
        ? "titulo"
        : k === "pavimento"
          ? materiais
            ? "pavimento"
            : "titulo"
          : materiais
            ? "dn"
            : "quantidade",
    );
    inverter(k === "tipo");
  }
  function cab(k: Ordem, txt: string, estilo = "") {
    const ativo = ordem === k;
    const Icone = !ativo ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
    return (
      <th
        scope="col"
        className={estilo}
        aria-sort={!ativo ? "none" : desc ? "descending" : "ascending"}
      >
        <button
          type="button"
          onClick={() => {
            inverter(ativo ? !desc : k === "quantidade" || k === "valor");
            ordenar(k);
            reiniciar();
          }}
        >
          {txt}
          <Icone aria-hidden />
        </button>
      </th>
    );
  }
  function baixar() {
    if (!linhas.length) return;
    const link = document.createElement("a");
    const blob = new Blob([exportarResumo(fonte, por, linhas, sha)], {
      type: "text/csv;charset=utf-8",
    });
    link.href = URL.createObjectURL(blob);
    link.download = `${nomeArquivo}-${por}-${sha.slice(0, 8)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const n = linhas.length;
  const comBusca = !!busca.trim();
  const totalLabel = contar
    ? `${num(totais.quantidade)} ${unidadePeca(totais.quantidade)}`
    : totais.medidos
      ? `${valor(totais.valor)} ${unidade}`
      : "Sem medida";
  return createPortal(
    <dialog
      className="tbr-ifc"
      ref={dlg}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        fechar();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          e.key === "Escape" &&
          e.target instanceof HTMLInputElement &&
          busca
        ) {
          e.preventDefault();
          mudarBusca("");
        }
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="tbr-area">
        <header>
          <button
            className="tbr-voltar"
            onClick={fechar}
            aria-label="Voltar ao painel"
          >
            <ArrowLeft aria-hidden />
            <span>Voltar</span>
          </button>
          <div>
            <h2 id={id}>
              {materiais ? "Materiais dos tubos" : "Tabela de quantitativos"}
            </h2>
            <p title={contexto}>{contexto}</p>
          </div>
          {sha && <small title={sha}>Revisão {sha.slice(0, 8)}</small>}
        </header>
        <div className="tbr-controles">
          <div role="group" aria-label="Agrupar por" className="tbr-modos">
            {opcoes.map((k) => (
              <button
                key={k}
                aria-pressed={por === k}
                onClick={() => mudarGrupo(k)}
              >
                Por {nomes[k].toLowerCase()}
              </button>
            ))}
          </div>
          <label className="tbr-busca">
            <Search aria-hidden />
            <input
              aria-label="Buscar na tabela"
              type="search"
              value={busca}
              onChange={(e) => mudarBusca(e.target.value)}
              placeholder={
                comDn
                  ? "DN, sistema, tipo ou pavimento"
                  : "Tipo, pavimento ou identificação"
              }
            />
            {comBusca && (
              <button
                aria-label="Limpar busca da tabela"
                onClick={() => mudarBusca("")}
              >
                <X aria-hidden />
              </button>
            )}
          </label>
        </div>
        <div className="tbr-indicadores" role="status">
          <div>
            <span>{textoRegra}</span>
            <strong>
              {n ? totalLabel : "Sem resultados"}
              {totais.medidos > 0 && totais.medidos < totais.quantidade
                ? " (parcial)"
                : ""}
            </strong>
          </div>
          <div>
            <b>
              {contar
                ? `${num(n)} ${n === 1 ? "linha" : "linhas"}`
                : `${num(totais.quantidade)} ${unidadePeca(totais.quantidade)}`}
            </b>
            <span>
              {[
                !contar && `${num(totais.medidos)} com medida`,
                totais.pendentes > 0 && `${num(totais.pendentes)} a conferir`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </div>
        {!somavel && (
          <p className="tbr-aviso">
            Soma de dimensões individuais, não de serviço.
          </p>
        )}
        <div
          className="tbr-rolagem"
          tabIndex={0}
          role="region"
          aria-label="Linhas do resumo"
          ref={rolagem}
        >
          {!n ? (
            <div className="tbr-vazio">
              <p>Nenhuma peça corresponde à busca.</p>
              <button onClick={() => mudarBusca("")}>Limpar busca</button>
            </div>
          ) : (
            <table aria-label={`Resumo por ${nomes[por].toLowerCase()}`}>
              <thead>
                <tr>
                  {comDn && cab("dn", "DN", "tbr-dn")}
                  {cab("titulo", rotulo)}
                  {comLocal &&
                    !movel &&
                    cab("pavimento", "Pavimento", "tbr-local")}
                  {mostrarN &&
                    !movel &&
                    cab(
                      "quantidade",
                      materiais ? "Trechos" : "Peças",
                      "tbr-num tbr-n",
                    )}
                  {cab(
                    contar ? "quantidade" : "valor",
                    contar
                      ? "Peças"
                      : materiais
                        ? "Metros"
                        : `Total (${unidade})`,
                    "tbr-num tbr-total",
                  )}
                </tr>
              </thead>
              <tbody>
                {linhas.slice(primeiro, fim).map((l, i) => {
                  const aberto = detalhe === i;
                  const itens = aberto ? elementosLinha(l) : [];
                  const disponiveis = itens.filter(
                    (e) => e.id !== undefined && !bloqueados?.has(e.id),
                  );
                  const alerta = [
                    l.aviso,
                    l.medidos < l.quantidade
                      ? `${num(l.quantidade - l.medidos)} sem medida`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <Fragment key={primeiro + i}>
                      <tr
                        data-aberta={aberto}
                        onClick={() => expandir(aberto ? undefined : i)}
                      >
                        {comDn && <td className="tbr-dn">{l.dn ?? "—"}</td>}
                        <th scope="row">
                          <button
                            aria-expanded={aberto}
                            aria-label={`${l.dn ? "DN " + l.dn + " · " : ""}${l.titulo} · linha ${primeiro + i + 1}`}
                          >
                            <ChevronDown aria-hidden />
                            <span>
                              {l.titulo}
                              {l.subtitulo && <small>{l.subtitulo}</small>}
                              {comLocal && (
                                <small className="tbr-so-movel">
                                  {l.pavimento || "Pavimento não informado"}
                                </small>
                              )}
                              {alerta && (
                                <small className="tbr-alerta">{alerta}</small>
                              )}
                            </span>
                          </button>
                        </th>
                        {comLocal && !movel && (
                          <td className="tbr-local">{l.pavimento || "—"}</td>
                        )}
                        {mostrarN && !movel && (
                          <td className="tbr-num tbr-n">{num(l.quantidade)}</td>
                        )}
                        <td className="tbr-num tbr-total">
                          {valor(l.valor)}
                          {mostrarN && (
                            <small className="tbr-so-movel">
                              {num(l.quantidade)} {unidadePeca(l.quantidade)}
                            </small>
                          )}
                        </td>
                      </tr>
                      {aberto && (
                        <tr className="tbr-detalhe">
                          <td
                            colSpan={
                              2 +
                              Number(comLocal && !movel) +
                              Number(mostrarN && !movel) +
                              Number(comDn)
                            }
                          >
                            <dl>
                              <div>
                                <dt>Com medida</dt>
                                <dd>
                                  {num(l.medidos)} de {num(l.quantidade)}
                                </dd>
                              </div>
                              {detalheLinha(l, por).map(([nome, v]) => (
                                <div key={nome}>
                                  <dt>{nome}</dt>
                                  <dd>{v}</dd>
                                </div>
                              ))}
                            </dl>
                            <button
                              disabled={!disponiveis.length}
                              onClick={() => {
                                fechar();
                                destacar(disponiveis);
                              }}
                            >
                              <Focus aria-hidden />
                              {disponiveis.length
                                ? `Destacar no 3D (${num(disponiveis.length)})`
                                : "Fora da vista"}
                            </button>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <footer>
          <div className="tbr-paginas" aria-live="polite">
            {n > tamanho && (
              <button
                disabled={!primeiro}
                onClick={() => reiniciar(pagina - 1)}
                aria-label="Página anterior"
              >
                <ChevronLeft aria-hidden />
              </button>
            )}
            <span>
              {n > tamanho ? `${num(primeiro + 1)}–${num(fim)} de ` : ""}
              {num(n)}
              {n <= tamanho ? (n === 1 ? " linha" : " linhas") : ""}
              {comBusca ? " · busca" : ""}
            </span>
            {n > tamanho && (
              <button
                disabled={fim >= n}
                onClick={() => reiniciar(pagina + 1)}
                aria-label="Próxima página"
              >
                <ChevronRight aria-hidden />
              </button>
            )}
          </div>
          <div className="tbr-nota">
            {materiais
              ? "Prévia sem perdas ou cortes. Confira o DN e a série. "
              : ""}
            {n
              ? `CSV: ${num(n)} ${n === 1 ? "linha" : "linhas"}${comBusca ? " da busca" : ""}.`
              : ""}
          </div>
          <button className="tbr-exportar" disabled={!n} onClick={baixar}>
            <Download aria-hidden />
            Exportar CSV
          </button>
        </footer>
      </div>
    </dialog>,
    document.fullscreenElement ?? document.body,
  );
}
