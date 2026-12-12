import { Zap, ChevronRight } from "lucide-react";
import {
  consultasEletricas,
  eixos,
  somarEletrica,
  type ConsultaEletrica,
  type LinhaEletrica,
  type Perfil,
} from "@/features/bim/eletrica";
import type { Elemento } from "@/features/bim/quantitativos";

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
function medida(linhas: LinhaEletrica[]) {
  const r = somarEletrica(linhas);
  return r.medidos ? fmt(r.total) + " " + r.unidade : "Sem medida";
}
export function DadosEletricos({ p }: { p: Perfil }) {
  if (p.disciplina !== "Elétrica") return null;
  return (
    <section className="eletrica">
      <b>
        {p.nome} · {p.familia}
      </b>
      {p.comprimento !== undefined &&
        p.e.classe === "IfcCableCarrierSegment" && (
          <p>Trecho · {fmt(p.comprimento)} m</p>
        )}
      {p.cabos.length > 0 && (
        <>
          <h4>Cabos associados ao trecho</h4>
          {p.cabos.map((c, i) => (
            <div className="campo" key={i}>
              <span>
                {c.cor} · {c.bitola}
                <small>{c.tipo}</small>
              </span>
              <b>{fmt(c.m)} m</b>
            </div>
          ))}
          <p>Total de cabos · {fmt(p.cabos.reduce((a, b) => a + b.m, 0))} m</p>
        </>
      )}
      {Array.from(p.circuitos, ([k, c]) => (
        <p key={k}>
          {c.quadro} · {c.nome}
        </p>
      ))}
      {p.potencia !== undefined && (
        <p>
          {p.tipo} · {p.quantidade ?? "?"} ×{" "}
          {p.luz ? (p.lampadas ?? "?") + " × " : ""}
          {p.potencia} W ·{" "}
          {p.watts === undefined
            ? "total indisponível"
            : fmt(p.watts) + " W estimados"}
        </p>
      )}
      {p.quadro && (
        <>
          {p.geral.map((c, i) => (
            <div className="campo" key={i}>
              <span>{c.nome}</span>
              <b>{c.valor}</b>
            </div>
          ))}
          <h4>Proteções associadas</h4>
          {p.protecoes.map((c, i) => (
            <div className="campo" key={i}>
              <span>{c.nome}</span>
              <b>{c.valor} un.</b>
            </div>
          ))}
          {!p.protecoes.length && <p>Sem itens de proteção discriminados.</p>}
        </>
      )}
    </section>
  );
}

export function PainelEletrico({
  consulta,
  selecionar,
  caminho,
  linhas,
  perfis,
  navegar,
  isolar,
  destacar,
}: {
  consulta: ConsultaEletrica;
  selecionar: (e: Elemento) => void;
  caminho: string[];
  linhas: LinhaEletrica[];
  perfis: Map<Elemento, Perfil>;
  navegar: (caminho: string[]) => void;
  isolar: () => void;
  destacar: () => void;
}) {
  const resumo = somarEletrica(linhas);
  const nivel = eixos[consulta][caminho.length];
  const grupos = new Map<string, LinhaEletrica[]>();
  if (nivel)
    for (const l of linhas) {
      const chave = l.caminho[caminho.length];
      if (!grupos.has(chave)) grupos.set(chave, []);
      grupos.get(chave)!.push(l);
    }
  const cabo = ["cor", "bitola", "cabo"].includes(consulta);
  const rede = consulta === "conduto";
  const quadro = consulta === "quadro";
  const circuito = consulta === "circuito";
  const circuitos = new Set(
    linhas.map((l) => JSON.stringify(l.caminho.slice(0, 2))),
  );
  const comCabos = resumo.itens.filter((e) => perfis.get(e)?.cabos.length);
  const apto = resumo.itens.some((e) => e.id !== undefined);
  const contar = (n: number) =>
    n +
    " " +
    (cabo || rede
      ? n === 1
        ? "trecho"
        : "trechos"
      : n === 1
        ? "elemento"
        : "elementos");
  return (
    <section className="eletrica" aria-label="Análise elétrica">
      <h3>
        <Zap size={16} /> {consultasEletricas[consulta]}
      </h3>
      <strong data-testid="total-eletrico">{medida(linhas)}</strong>
      <p>
        {circuito &&
          circuitos.size +
            (circuitos.size === 1 ? " circuito · " : " circuitos · ")}
        {contar(resumo.itens.length)}
        {resumo.quantidade > 0 &&
          " · " +
            fmt(resumo.quantidade) +
            (consulta === "luz" ? " luminárias" : " pontos")}
      </p>
      {resumo.medidos < resumo.itens.length && (
        <p className="alerta">
          {resumo.itens.length - resumo.medidos} sem medida atribuível. Soma
          parcial.
        </p>
      )}
      {rede && (
        <p>
          {comCabos.length} trechos com cabos discriminados ·{" "}
          {fmt(
            comCabos.reduce(
              (s, e) => s + perfis.get(e)!.cabos.reduce((a, c) => a + c.m, 0),
              0,
            ),
          )}{" "}
          m de cabos
        </p>
      )}
      {nivel && grupos.size > 0 && (
        <>
          <small>
            {nivel} · {grupos.size}
          </small>
          <div className="ramos">
            {Array.from(grupos)
              .sort(([a], [b]) =>
                a.localeCompare(b, "pt-BR", { numeric: true }),
              )
              .map(([nome, it]) => (
                <button key={nome} onClick={() => navegar([...caminho, nome])}>
                  <span>
                    {nome}
                    <small>{contar(somarEletrica(it).itens.length)}</small>
                  </span>
                  <b>{medida(it)}</b>
                  <ChevronRight size={14} />
                </button>
              ))}
          </div>
        </>
      )}
      {quadro &&
        caminho.length > 0 &&
        resumo.itens.map((e) => (
          <DadosEletricos key={e.exp} p={perfis.get(e)!} />
        ))}
      {(rede || cabo) && resumo.itens.length > 0 && (
        <details>
          <summary>Cabos por trecho ({resumo.itens.length})</summary>
          <div className="ramos">
            {resumo.itens.map((e) => {
              const p = perfis.get(e)!;
              return (
                <button key={e.exp} onClick={() => selecionar(e)}>
                  <span>
                    {p.nome} · {e.nome}
                    <small>
                      {p.cabos.length
                        ? p.cabos
                            .map(
                              (c) =>
                                c.cor +
                                " " +
                                c.bitola +
                                " · " +
                                fmt(c.m) +
                                " m",
                            )
                            .join(" / ")
                        : "Sem cabos discriminados"}
                    </small>
                  </span>
                  <ChevronRight size={14} />
                </button>
              );
            })}
          </div>
        </details>
      )}
      <div className="acoes-eletricas">
        <button disabled={!apto} onClick={destacar}>
          Ver no 3D
        </button>
        <button className="acao" disabled={!apto} onClick={isolar}>
          Isolar no 3D
        </button>
      </div>
      <p className="legenda">
        {cabo
          ? "Metros dos itens associados. O 3D mostra os condutos que contêm os cabos. Um trecho pode aparecer em várias categorias."
          : rede
            ? "Comprimento do trecho no AltoQi Builder. Abra uma peça para ver os cabos associados."
            : quadro
              ? "Somente unidades de proteção nos itens associados. Confira os dados gerais em cada quadro."
              : (circuito
                  ? "Somente pontos com vínculo explícito. Trechos sem circuito ficam fora. "
                  : "") +
                "Estimativa em W pela potência unitária × quantidade e, nas luminárias, × lâmpadas. Sem fator de demanda."}
      </p>
    </section>
  );
}
