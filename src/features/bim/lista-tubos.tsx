import { TabelaResumo } from "./tabela-resumo";
import { useMemo, useState } from "react";
import { Botao } from "@/components/ui/botao";
import { ChevronDown, Table2, Layers3, ScanLine } from "lucide-react";
import type { Elemento } from "./quantitativos";
import {
  agruparTubos,
  rotuloDn,
  somarTubos,
  tubos,
  type Tubo,
} from "./tubos-dn";
import "./lista-tubos.css";
const numero = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const medida = (v?: number) =>
  v === undefined ? "Sem metragem" : numero(v) + " m";
export function FichaTubo({ t, mesmo }: { t: Tubo; mesmo: () => void }) {
  return (
    <section className="ficha-dn">
      <b>
        {rotuloDn(t)} · {medida(t.comprimento)}
      </b>
      <p>
        {t.fonte} · {t.medicao}
      </p>
      <p>{[t.sistema, t.material, t.serie].filter(Boolean).join(" · ")}</p>
      {t.interno || t.externo ? (
        <p>
          Ø interno {t.interno ?? "—"} mm · Ø externo {t.externo ?? "—"} mm
        </p>
      ) : null}
      {t.revisar && <p className="alerta">Conferir: {t.revisar}</p>}
      {t.dn && (
        <button onClick={mesmo}>
          Destacar tubos com {rotuloDn(t)} no modelo
        </button>
      )}
    </section>
  );
}
type OpcoesLista = {
  itens: Elemento[];
  sha: string;
  contexto: string;
  bloqueados?: ReadonlySet<number>;
  destacar: (l: Elemento[]) => void;
  isolar: (l: Elemento[]) => void;
  sair: () => void;
  isoladas?: Elemento[];
  filtrarDn?: (dn: string) => void;
};
export function Materiais({
  itens,
  sha,
  contexto,
  bloqueados,
  destacar,
  isolar,
  sair,
  isoladas,
  filtrarDn,
}: OpcoesLista) {
  const [detalhe, ver] = useState("");
  const [tabela, verTabela] = useState(false);
  const [limite, mais] = useState(10);
  const filtrados = useMemo(() => tubos(itens), [itens]);
  const lotes = useMemo(() => agruparTubos(filtrados, false), [filtrados]);
  const r = useMemo(() => somarTubos(filtrados), [filtrados]);
  const grupo = useMemo(() => filtrados.map((t) => t.e), [filtrados]);
  if (!grupo.length)
    return <p role="status">Nenhum tubo neste recorte. Revise os filtros.</p>;
  const semCena = !grupo.some((e) => e.id !== undefined);
  return (
    <section className="qt-materiais" aria-label="Especificações dos tubos">
      <div className="qt-metadados">
        <strong>
          {medida(r.metros)}
          {r.medidos < grupo.length && r.medidos > 0 ? " (parcial)" : ""}
        </strong>
        <span>
          {numero(grupo.length)} trechos · {numero(lotes.length)}{" "}
          {lotes.length === 1 ? "especificação" : "especificações"}
        </span>
        <small>
          {numero(r.medidos)} com metragem · {numero(r.pendentes)} a conferir
        </small>
      </div>
      <p className="ex-nota">
        Prévia sem perdas, cortes ou barras comerciais. Confira DN e série no
        catálogo.
      </p>
      <div className="qt-acoes">
        <button
          className="ex-link"
          disabled={semCena}
          onClick={() => destacar(grupo)}
        >
          <Layers3 />
          Destacar tubos
        </button>
        {isoladas ? (
          <button className="ex-link" onClick={sair}>
            Sair do isolamento
          </button>
        ) : (
          <button
            className="ex-link"
            disabled={semCena}
            onClick={() => isolar(grupo)}
          >
            <ScanLine />
            Isolar tubos
          </button>
        )}
      </div>
      <div className="qt-exports">
        <Botao
          className="qt-exportar"
          data-acao="tabela"
          aria-haspopup="dialog"
          onClick={() => verTabela(true)}
        >
          <Table2 aria-hidden />
          Ver tabela
        </Botao>
        <span>Por material, pavimento ou trecho</span>
      </div>
      {tabela && (
        <TabelaResumo
          key={sha}
          fonte={{ tubos: filtrados }}
          contexto={contexto}
          nomeArquivo="tubos"
          sha={sha}
          unidade="m"
          fechar={() => verTabela(false)}
          destacar={destacar}
          bloqueados={bloqueados}
        />
      )}
      <div className="ex-secao">
        <h3>Especificações</h3>
        {lotes
          .slice(0, limite)
          .map(({ t, lote, metros, medidos, chave }, i) => {
            const ativo = detalhe === chave;
            return (
              <div key={chave}>
                <button
                  className="ex-linha"
                  aria-expanded={ativo}
                  data-acao={`lote:${i}`}
                  onClick={() => ver(ativo ? "" : chave)}
                >
                  <span>
                    {rotuloDn(t)} · {t.serie}
                    <small>
                      {[
                        t.sistema,
                        t.material,
                        `${numero(lote.length)} ${lote.length === 1 ? "trecho" : "trechos"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {t.revisar && (
                      <small className="qt-aviso">Conferir: {t.revisar}</small>
                    )}
                  </span>
                  <b>
                    {medida(metros)}
                    {medidos < lote.length && medidos > 0 ? " (parcial)" : ""}
                  </b>
                  <ChevronDown aria-hidden />
                </button>
                {ativo && (
                  <div className="qt-detalhe">
                    <span>
                      {[t.modelo, t.fabricante].filter(Boolean).join(" · ")}
                    </span>
                    <span>
                      {t.fonte} · {t.medicao}
                    </span>
                    {t.interno || t.externo ? (
                      <span>
                        Ø interno {t.interno ?? "—"} mm · Ø externo{" "}
                        {t.externo ?? "—"} mm
                      </span>
                    ) : null}
                    <div className="qt-acoes">
                      <button
                        className="ex-link"
                        disabled={!lote.some((l) => l.e.id !== undefined)}
                        onClick={() => destacar(lote.map((x) => x.e))}
                      >
                        Destacar grupo
                      </button>
                      {filtrarDn && t.dn && (
                        <button
                          className="ex-link"
                          onClick={() => filtrarDn(rotuloDn(t))}
                        >
                          Filtrar {rotuloDn(t)}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        {limite < lotes.length && (
          <button className="ex-link" onClick={() => mais(limite + 12)}>
            Mostrar mais especificações ({lotes.length - limite})
          </button>
        )}
      </div>
    </section>
  );
}
