import { funcao, possiveis } from "@/features/bim/cargas";
import { Vista } from "@/features/bim/vista-quadro";
import { Tabela } from "@/features/bim/tabela-cargas";
import {
  cargas,
  type Revisao,
  type Ajuste,
  type Linha,
} from "@/features/bim/cargas";
import { useRef, useState } from "react";
import type { Perfil } from "@/features/bim/eletrica";
import type { Elemento } from "@/features/bim/quantitativos";
import { montar, calcularCarga, campo, materiais } from "@/features/bim/quadro";
import { vias } from "@/features/bim/rede";
const fmt = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
type Plano = ReturnType<typeof montar>;
function Inventario({ titulo, itens }: { titulo: string; itens: Elemento[] }) {
  const lista = materiais(itens);
  return (
    <details>
      <summary>
        {titulo} · {lista.length}
      </summary>
      {lista.map(([k, v]) => (
        <div className="campo" key={k}>
          <span>{k}</span>
          <b>{fmt(v)}</b>
        </div>
      ))}
      {!lista.length && <p>Sem itens associados com unidade.</p>}
    </details>
  );
}
function Entrada({
  nome,
  v,
  mudar,
}: {
  nome: string;
  v: string;
  mudar: (v: string) => void;
}) {
  return (
    <label>
      {nome}
      <input
        inputMode="decimal"
        type="number"
        min={0}
        step="any"
        value={v}
        onChange={(e) => mudar(e.target.value)}
      />
    </label>
  );
}
function Carga({ ps, lado }: { ps: Perfil[]; lado?: Linha }) {
  const cargas = ps.filter(
    (p) => p.circuitos.size === 1 && p.watts !== undefined,
  );
  const w = cargas.reduce((a, p) => a + (p.watts ?? 0), 0);
  const fatores = new Set(
    cargas.map(
      (p) =>
        Number(
          p.e.campos.find(
            (c) =>
              c.conjunto === "AltoQi_Builder-Ponto1" &&
              c.nome === "Fator de potência (%)",
          )?.valor,
        ) / 100,
    ),
  );
  const fp = Array.from(fatores)[0];
  const [dados, set] = useState([
    w ? String(w) : "",
    lado?.u ?? "",
    lado?.fp ?? (fatores.size === 1 && fp > 0 ? String(fp) : ""),
    lado?.metros ?? "",
    lado?.r ?? "",
    lado?.x ?? "",
  ]);
  const [fase, ligar] = useState(
    lado?.fase === "RST" ? "3" : lado && lado.fase !== "?" ? "1" : "",
  );
  const [pot, u, f, l, r, x] = dados.map((v) => (v === "" ? NaN : Number(v)));
  const res = fase && calcularCarga(pot, u, f, fase === "3", l, r, x);
  return (
    <details>
      <summary>Corrente e queda de tensão</summary>
      <p>
        Potência atribuível · {fmt(w)} W em {cargas.length}/{ps.length}{" "}
        elementos. Confira as cargas omitidas e a tensão do circuito.
      </p>
      <select
        aria-label="Ligação do circuito"
        value={fase}
        onChange={(e) => ligar(e.target.value)}
      >
        <option value="">Escolha a ligação</option>
        <option value="1">Monofásico</option>
        <option value="3">Trifásico equilibrado</option>
      </select>
      <div className="qd-inputs">
        {[
          "Potência (W)",
          "Tensão (V)",
          "FP (0 a 1)",
          "Ida (m)",
          "R (Ω/km)",
          "X (Ω/km)",
        ].map((nome, i) => (
          <Entrada
            key={nome}
            nome={nome}
            v={dados[i]}
            mudar={(v) => set(dados.map((a, j) => (i === j ? v : a)))}
          />
        ))}
      </div>
      <b>
        {res
          ? fmt(res.i) +
            " A · " +
            (res.queda === undefined
              ? "Informe extensão e impedância"
              : fmt(res.queda) + " V · " + fmt(res.percentual!) + " %")
          : "Informe potência, ligação, tensão e FP válidos"}
      </b>
      <p>
        R e X podem vir de estimativas do quadro. Cenário local com carga
        concentrada no fim e FP indutivo. Informe R à temperatura de serviço e X
        por condutor. Confira a ida sugerida pelo percurso antes de usar.
      </p>
    </details>
  );
}
function Barras({ m, set }: { m: Plano; set: (v: string[]) => void }) {
  const d = m.barras;
  return (
    <details>
      <summary>Barramentos · conferência de catálogo</summary>
      <p>
        Informe as correntes admissíveis do conjunto nas condições de uso. As
        dimensões são referências geométricas editáveis, sem capacidade
        presumida. Reconfirme a capacidade ao trocar de seção.
      </p>
      {[
        "Fases · tronco principal",
        "Fases · derivações aos disjuntores",
        "Neutro",
        "Terra",
      ].map((nome, i) => {
        const valores = d.slice(i * 4, i * 4 + 4).map(Number);
        const limite =
          valores[0] ||
          (!i && !valores[2] && !valores[3] ? m.barra : undefined);
        const protecoes = m.pecas.flatMap((p) => (p.lado && p.a ? [p.a] : []));
        const corrente =
          i === 0
            ? (m.amp ?? 0)
            : i === 1
              ? Math.max(0, ...protecoes)
              : valores[1];
        const [, , largura, espessura] = valores;
        return (
          <section key={nome}>
            <b>{nome}</b>
            <div className="qd-inputs">
              {[
                "Admissível (A)",
                i >= 2 ? "Associada (A)" : "",
                "Largura (mm)",
                "Espessura (mm)",
              ].map(
                (k, j) =>
                  k && (
                    <Entrada
                      key={j}
                      nome={k}
                      v={d[i * 4 + j]}
                      mudar={(v) =>
                        set(
                          d.map((a, h) =>
                            h === i * 4 && j >= 2
                              ? ""
                              : h === i * 4 + j
                                ? v
                                : a,
                          ),
                        )
                      }
                    />
                  ),
              )}
            </div>
            <button
              onClick={() =>
                set(
                  d.map((a, h) =>
                    h === i * 4
                      ? ""
                      : h === i * 4 + 2
                        ? "19.05"
                        : h === i * 4 + 3
                          ? "3.175"
                          : a,
                  ),
                )
              }
            >
              Simular seção ¾ × ⅛ pol
            </button>
            {largura > 0 && espessura > 0 && (
              <p>
                {largura} × {espessura} mm · {+(largura / 25.4).toFixed(4)} ×{" "}
                {+(espessura / 25.4).toFixed(4)} pol
              </p>
            )}
            <p>
              {limite && limite > 0 && corrente > 0
                ? fmt(corrente) +
                  " A / " +
                  fmt(limite) +
                  " A · " +
                  (corrente >= limite
                    ? "Revisar margem"
                    : "Margem nominal positiva")
                : "Corrente pendente"}
            </p>
          </section>
        );
      })}
      <p>
        Comparação nominal. Verificar aquecimento, curto-circuito, corrente de
        falta e tempo de atuação, isolação e montagem com o responsável técnico.
      </p>
    </details>
  );
}
export function Composicao({
  ramais,
  atualizarFases,
  revisao,
  mudar,
  dps,
  alternarDps,
  perfis,
  grupo,
  caminho,
  percurso,
  focar,
}: {
  ramais: Map<Elemento, string[]>;
  atualizarFases: (fases: Record<string, string>) => void;
  revisao: Revisao;
  mudar: (id: string, v: Ajuste) => void;
  dps: Record<number, boolean>;
  alternarDps: (k: number, v: boolean) => void;
  perfis: Map<Elemento, Perfil>;
  grupo: Elemento[];
  caminho: string[];
  percurso: Elemento[];
  focar: (e: Elemento) => void;
}) {
  const [aberto, abrir] = useState(false);
  const [tabela, mostrar] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const origens = new Set(grupo.map((e) => e.origem));
  const ps = Array.from(perfis.values()).filter((p) => origens.has(p.e.origem));
  const quadros = ps.filter((p) => p.quadro);
  const fontes = quadros.filter((p) => p.nome === caminho[0]);
  const ls = fontes.length === 1 ? cargas(fontes[0], ps, revisao) : [];
  const fases = Object.fromEntries(ls.map((l) => [l.nome, l.fase]));
  const linha = ls.find((l) => l.nome === caminho[1]);
  const pontos = grupo.map((e) => perfis.get(e)!);
  const rota = percurso.map((e) => perfis.get(e)!);
  const circuito = caminho.length >= 2;
  const vinculo = (
    <>
      {circuito && (
        <>
          <Inventario titulo="Materiais dos pontos" itens={grupo} />
          {pontos.some((p) => p.circuitos.size > 1) && (
            <small>Inclui pontos compartilhados entre circuitos.</small>
          )}
          {linha?.a.rota && (
            <small>
              Maior ida estimada · {fmt(linha.a.rota.m)} m até{" "}
              {linha.a.rota.destino}
              {linha.a.rota.parcial ? " · cobertura parcial" : ""}
            </small>
          )}
          <Carga key={JSON.stringify(linha?.a)} ps={pontos} lado={linha} />
          {rota.length ? (
            <details open>
              <summary>Trechos candidatos · {rota.length}</summary>
              <p>
                {fmt(rota.reduce((a, p) => a + (p.comprimento ?? 0), 0))} m de
                condutos conhecidos ·{" "}
                {fmt(
                  rota.reduce(
                    (a, p) => a + p.cabos.reduce((b, c) => b + c.m, 0),
                    0,
                  ),
                )}{" "}
                m de cabos presentes, incluindo outros circuitos.
              </p>
              <Inventario titulo="Materiais dos trechos" itens={percurso} />
              <details>
                <summary>Condutores estimados por trecho</summary>
                {rota.map((p) => (
                  <details key={p.e.exp}>
                    <summary>
                      {p.nome} ·{" "}
                      {p.comprimento === undefined
                        ? "—"
                        : fmt(p.comprimento) + " m"}
                    </summary>
                    {Array.from(vias(p), ([k, n]) => {
                      const v: string[] = JSON.parse(k);
                      const nomes = possiveis(
                        v[2],
                        Array.from(
                          new Set([caminho[1], ...(ramais.get(p.e) ?? [])]),
                        ),
                        fases,
                      );
                      return (
                        <p key={k}>
                          {n ?? "?"} × {v.join(" · ")}
                          <small style={{ display: "block" }}>
                            {funcao(v[2]) ?? "Função desconhecida"} ·{" "}
                            {nomes.length
                              ? caminho[0] + " · candidatos " + nomes.join(", ")
                              : "Sem vínculo identificado"}
                          </small>
                        </p>
                      );
                    })}
                  </details>
                ))}
              </details>
              <small>
                Metros de cabo ÷ comprimento do trecho, tolerância de 0,05 em
                torno de um inteiro. Não somar entre circuitos.
              </small>
            </details>
          ) : (
            <small>
              Use Estimar percurso para listar os materiais dos trechos.
            </small>
          )}
        </>
      )}
    </>
  );
  if (fontes.length !== 1 || origens.size !== 1)
    return (
      <>
        {vinculo}
        <p>Quadro ausente ou ambíguo na origem.</p>
      </>
    );
  const q = fontes[0];
  const n = ls.length;
  const propor = dps[q.e.exp] ?? true;
  const m = montar(
    q,
    n,
    propor,
    ls.map((l) => Number(l.a.secao)),
    ls,
    revisao,
  );
  const pai = (p: Perfil) =>
    campo(p, "Quadro Alimentador").replace(/\s*\([^)]*\)$/, "");
  const alerta = m.amp && m.barra && m.amp >= m.barra;
  const fechar = () => dialogo.current?.close();
  return (
    <div className="qd">
      <button
        className="acao"
        onClick={() => {
          abrir(true);
          dialogo.current?.showModal();
        }}
      >
        Composição e proteções · {q.nome}
      </button>
      {alerta && (
        <p className="alerta">
          Conferir a proteção geral de {m.amp} A da montagem e o barramento de{" "}
          {m.barra} A do IFC.
        </p>
      )}
      {circuito && (
        <small>
          Proteções declaradas no quadro, sem correspondência individual
          confirmada.
        </small>
      )}
      {vinculo}
      <dialog
        ref={dialogo}
        aria-label="Composição do quadro"
        className="quadro-dialog"
        onClose={() => {
          abrir(false);
          atualizarFases(fases);
        }}
      >
        <header>
          <strong>{q.nome} · Estudo de ocupação</strong>
          <div className="qd-ops">
            <button aria-pressed={!tabela} onClick={() => mostrar(false)}>
              Montagem
            </button>
            <button aria-pressed={tabela} onClick={() => mostrar(true)}>
              Quadro de cargas
            </button>
            <button onClick={fechar}>Fechar quadro</button>
          </div>
        </header>
        {tabela ? (
          <Tabela m={m} revisao={revisao} ls={ls} mudar={mudar} />
        ) : (
          <div className="qd-grade">
            {aberto && <Vista m={m} ls={ls} />}
            <article>
              <b>Hierarquia IFC · localizar na obra</b>
              <div className="qd-ops">
                {pai(q) && !quadros.some((p) => p.nome === pai(q)) && (
                  <span>{pai(q)} · sem geometria vinculada</span>
                )}
                {quadros
                  .filter(
                    (p) => p === q || p.nome === pai(q) || pai(p) === q.nome,
                  )
                  .sort(
                    (a, b) =>
                      Number(pai(a) === q.nome) - Number(pai(b) === q.nome) ||
                      Number(a === q) - Number(b === q),
                  )
                  .map((p) => (
                    <button
                      key={p.e.exp}
                      disabled={p.e.id === undefined}
                      onClick={() => {
                        fechar();
                        focar(p.e);
                      }}
                    >
                      {p === q
                        ? "Atual"
                        : p.nome === pai(q)
                          ? "Origem"
                          : "Saída"}{" "}
                      · {p.nome}
                    </button>
                  ))}
              </div>
              <p>
                {campo(q, "Esquema")} · {campo(q, "Tensão")} ·{" "}
                {campo(q, "Padrão das proteções")} · {n} circuitos identificados
              </p>
              <h3>Proteções na montagem</h3>
              {m.pecas
                .filter((p) => !p.dr && !p.dps)
                .map((p) => (
                  <p key={p.id}>
                    {p.principal
                      ? "Geral"
                      : p.retaguarda
                        ? "Proteção DPS"
                        : (p.linha?.nome ?? "P" + (p.i + 1))}{" "}
                    · {p.polos}P · {p.a ? p.a + " A" : "Corrente pendente"}{" "}
                    {p.curva && "· Curva " + p.curva}{" "}
                    {p.ruptura && "· " + p.ruptura + " kA"}{" "}
                    {p.nome === "Posição simulada" && "· Simulado"}
                  </p>
                ))}
              <h3>Proteções originais do IFC</h3>
              <p>Geral · {m.geral.trim() || "Sem especificação"}</p>
              {q.protecoes.map((c, i) => (
                <p key={i}>
                  <b>{c.valor} × </b>
                  {c.nome}
                </p>
              ))}
              {m.extra && (
                <p>
                  Geral reservada à parte na prévia. Conferir se já integra o
                  invólucro.
                </p>
              )}
              {m.barra && (
                <p className={alerta ? "alerta" : ""}>
                  Barramento descrito · {m.barra} A{" "}
                  {alerta ? "· Divergência com a proteção geral. Revisar." : ""}
                </p>
              )}
              {campo(q, "DPS - Quantidade") && (
                <p>
                  DPS · {campo(q, "DPS - Quantidade")} no campo de quantidade ·
                  peça {campo(q, "DPS - Peça") || "ausente"}. Sem inclusão
                  automática no inventário IFC.
                </p>
              )}
              {m.pecas.some((d) => d.dr) && (
                <p>
                  Arranjo conceitual a conferir · barramento → disjuntor → DR →
                  circuitos terminais. Verificar tipo de dispositivo e grupos de
                  neutro antes de associar saídas.
                </p>
              )}
              <Inventario titulo="Todos os itens do quadro" itens={[q.e]} />
              {m.tri && (
                <section className="preferencia">
                  <label>
                    <input
                      type="checkbox"
                      checked={propor}
                      onChange={(e) => alternarDps(q.e.exp, e.target.checked)}
                    />{" "}
                    Simular conjunto DPS · preferência
                  </label>
                  {propor && (
                    <p>
                      {m.propostos} DPS adicionais para completar três fases e
                      neutro · Tripolar ·{" "}
                      {m.pecas.find((p) => p.retaguarda)?.a ?? "—"} A
                      {m.dedicado
                        ? " existente, conferir dedicação"
                        : " sugerido"}{" "}
                      · três ligações de fase e uma de neutro de 4 mm². Conferir
                      retaguarda, seções e compatibilidade com o fabricante.
                      Fora do inventário IFC.
                    </p>
                  )}
                </section>
              )}
              <h3>Ocupação estimada</h3>
              <p>
                {m.pecas.some((p) => p.principal)
                  ? "Entrada pelo topo → geral → barras centrais → saídas laterais."
                  : "Geral sem identificação segura. Conferir a entrada do quadro."}{" "}
                Cinza indica fase sem atribuição. Confirmar destinos e ligações
                dos DRs.
              </p>
              <p>
                IFC ·{" "}
                {m.dim.every((v) => v > 0)
                  ? m.dim.join(" × ") + " mm (C × P × L)"
                  : "dimensões incompletas"}
              </p>
              <p className={m.falta ? "alerta" : ""}>
                {m.falta
                  ? "Rever espaço. "
                  : m.falta === undefined
                    ? "Conferir eixos. "
                    : ""}
                Envelope de estudo · {m.proposta.join(" × ")} mm (L × A × P)
              </p>
              <details open>
                <summary>Lista estimada de montagem</summary>
                <p>
                  {m.trilhos
                    .map(
                      (t) =>
                        (t.lado === 0
                          ? "Trilho DIN superior compartilhado"
                          : t.lado < 0
                            ? "Trilho lateral esquerdo"
                            : "Trilho lateral direito") +
                        " · " +
                        fmt(t.comprimento) +
                        " mm",
                    )
                    .join(" / ")}
                  . {m.pecas.filter((p) => p.caixa).length} posições em placa
                  para caixa moldada. Conferir fixação e padrão NEMA.
                </p>
                <p>
                  Canaleta PVC perfurada · {fmt(m.canaleta)} m. Saídas até as
                  canaletas laterais · {fmt(m.lateraisM)} m em {m.derivacoes}{" "}
                  vias estimadas. Destinos e extensões adicionais até DRs e
                  circuitos dependem do diagrama.
                </p>
                <p>
                  {m.tri ? 3 : 1} barras de fase com termorretrátil ·{" "}
                  {m.comprimentoBarra} mm cada. {m.derivacoes} derivações para
                  as entradas laterais. N e PE · 1 barra de {(m.W - 160) / 2} mm
                  cada, {n} posições por barra. Passo mínimo {m.passo} mm.{" "}
                  {m.tri && (
                    <>
                      Acrílico · {m.cobertura} × {m.comprimentoBarra} × 4 mm
                      sobre o tronco central.
                    </>
                  )}{" "}
                  Confirmar segregação por DR.
                </p>
                <p>
                  {n} identificações de circuito · {m.comandos.length} comandos
                  de porta. Verificar anilhas por condutor, seção e tipo dos
                  terminais.
                </p>
              </details>
              <details>
                <summary>Anilhas e circuitos · {n}</summary>
                <p>
                  Prévia geométrica de furos N e PE · diâmetro equivalente da
                  seção informada mais 2 mm, arredondado para cima. Sem seção,
                  reserva gráfica de 4 mm. Verificar terminais e parafusos antes
                  de definir furação.
                </p>
                {ls.map((l, i) => (
                  <p key={l.id}>
                    {l.nome} · {l.fase} · {l.cor} · Ø {m.furos[i]} mm{" "}
                    {l.a.secao ? "estimado" : "provisório"}
                  </p>
                ))}
              </details>
              <p>
                Tronco · {m.tronco.largura} × {m.tronco.espessura} mm.
                Derivações · {m.derivacao.largura} × {m.derivacao.espessura} mm.
                Medidas gráficas até informar o catálogo.
              </p>
              <Barras
                m={m}
                set={(barras) =>
                  mudar(m.idGeral, { ...revisao[m.idGeral], barras })
                }
              />
              <details>
                <summary>Premissas e limitações</summary>
                <p>
                  Medidas em mm. Reserva de 25 por polo, 90 de altura e 4 entre
                  dispositivos. Caixa moldada 110 × 140. Geral, proteção dos
                  DPS, DPS e DRs na fileira superior. Disjuntores de saída
                  horizontais com eixos a {m.eixo} mm do centro. Saídas
                  estimadas até o eixo de cada canaleta, sem folga. Profundidade
                  de 160 ou 250 com caixa moldada. Arredondamento superior de
                  50. Hipótese de orientação pela exportação do Bloco O.
                </p>
                <p>
                  Prévia limitada a 120 unidades por item de proteção e 50 por
                  item de comando. O desenho não define ligações, atribuição de
                  DR, bitolas, afastamentos regulamentares, capacidade térmica
                  ou gabinete de catálogo. Conferir dimensões reais e projeto.
                </p>
              </details>
            </article>
          </div>
        )}
      </dialog>
    </div>
  );
}
