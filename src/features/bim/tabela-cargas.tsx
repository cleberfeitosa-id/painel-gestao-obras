import { parametros, type montar } from "@/features/bim/quadro";
import type { Revisao } from "@/features/bim/cargas";
import {
  tipos,
  totais,
  paleta,
  type Linha,
  type Ajuste,
} from "@/features/bim/cargas";
const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
type Plano = ReturnType<typeof montar>;
function Disjuntor({
  nome,
  base,
  editar,
}: {
  nome: string;
  base: ReturnType<typeof parametros>;
  editar: (a: Ajuste) => void;
}) {
  return (
    <div className="qd-inputs">
      <label>
        Corrente (A)
        <input
          type="number"
          min="0"
          step="any"
          aria-label={"Proteção · " + nome}
          value={base.nominal}
          onChange={(e) => editar({ protecao: e.target.value })}
        />
      </label>
      <label>
        Curva
        <select
          aria-label={"Curva · " + nome}
          value={base.curva}
          onChange={(e) => editar({ curva: e.target.value })}
        >
          <option value="">—</option>
          {["B", "C", "D"].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Ruptura (kA)
        <input
          type="number"
          min="0"
          step="any"
          aria-label={"Ruptura · " + nome}
          value={base.ruptura}
          onChange={(e) => editar({ ruptura: e.target.value })}
        />
      </label>
    </div>
  );
}
export function Tabela({
  m,
  revisao,
  ls,
  mudar,
}: {
  m: Plano;
  revisao: Revisao;
  ls: Linha[];
  mudar: (id: string, v: Ajuste) => void;
}) {
  const t = totais(ls),
    media = t.reduce((a, b) => a + b, 0) / 3;
  return (
    <section className="cargas">
      <h3>Geral e proteções sem circuito atribuído</h3>
      {[
        m.pecas.find((p) => p.principal),
        ...m.pecas.filter((p) => !p.principal && !p.linha && !p.dr && !p.dps),
      ].map((p) => {
        const id = p?.id ?? m.idGeral;
        const nome =
          !p || p.principal
            ? "Geral"
            : p.retaguarda
              ? "Retaguarda DPS"
              : "P" + (p.i + 1);
        const a = revisao[id] ?? {};
        return (
          <div key={id} className="disjuntor-avulso">
            <b>
              {nome} · {p?.polos ?? (m.tri ? 3 : 1)}P
            </b>
            <Disjuntor
              nome={nome}
              base={p ?? parametros("", a)}
              editar={(v) => mudar(id, { ...a, ...v })}
            />
            <button onClick={() => mudar(id, { barras: a.barras })}>
              Restaurar
            </button>
          </div>
        );
      })}
      <p>
        Associações sugeridas pela ordem e número de polos. RST usa três polos.
        Confira com o diagrama. Edições atualizam a montagem nesta sessão e
        preservam o inventário do IFC.
      </p>
      <div className="fases">
        {t.map((w, i) => (
          <div key={i}>
            <i style={{ background: ["#fff", "#172334", "#db4337"][i] }} />
            {"RST"[i]} · {fmt(w)} W
          </div>
        ))}
        <div>
          Desvio máximo da média ·{" "}
          {media
            ? fmt(
                (Math.max(...t.map((w) => Math.abs(w - media))) / media) * 100,
              ) + "%"
            : "—"}
        </div>
      </div>
      <p>
        {ls.filter((l) => !l.a.revisto).length} circuitos por revisar · valores
        locais nesta sessão. Potência parcial marcada com *. Fases sugeridas em
        RST para saídas presumidas monofásicas. Confira a ligação. N azul ·
        retorno amarelo.
      </p>
      <div className="scroll-cargas">
        <table>
          <thead>
            <tr>
              {[
                "Circuito",
                "W · IFC",
                "Fase",
                "Cor sugerida",
                "V",
                "FP",
                "Carga A",
                "Disjuntor",
                "Iz mín.¹ A",
                "Cabo",
                "Vias",
                "mm²",
                "Ida m",
                "R Ω/km",
                "X Ω/km",
                "|Z| Ω/km",
                "Queda",
                "Revisão",
              ].map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ls.map((l) => {
              const { a, id } = l;
              const atualizar = (v: Ajuste) =>
                mudar(id, { ...a, revisto: false, ...v });
              const campo = (
                k: keyof Ajuste,
                nome: string,
                v = "",
                sug = "",
              ) => (
                <input
                  aria-label={nome + " · " + l.nome}
                  type="number"
                  min={0}
                  step="any"
                  title={a[k] !== undefined ? "Manual" : sug || "A preencher"}
                  value={v}
                  onChange={(e) => atualizar({ [k]: e.target.value })}
                />
              );
              const p = m.pecas.find((p) => p.linha?.id === id);
              const base = l.calc
                ? String(Math.ceil(Math.max(l.calc.i, p?.a ?? 0) * 100) / 100)
                : "";
              return (
                <tr key={id}>
                  <td>
                    {l.nome}
                    <small>
                      {a.revisto
                        ? "Revisado"
                        : Object.keys(a).some(
                              (k) => !["rota", "revisto"].includes(k),
                            )
                          ? "Edição manual"
                          : "Sugestão"}
                    </small>
                  </td>
                  <td>
                    {fmt(l.w)}
                    {l.parcial ? "*" : ""}
                  </td>
                  <td>
                    <select
                      aria-label={"Fase · " + l.nome}
                      value={l.fase}
                      onChange={(e) => atualizar({ fase: e.target.value })}
                    >
                      {["R", "S", "T", "RST", "?"].map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </td>
                  <td>{l.cor}</td>
                  <td>{campo("u", "Tensão", l.u, "Par do quadro")}</td>
                  <td>{campo("fp", "FP", l.fp, "Pontos IFC")}</td>
                  <td>{l.calc ? fmt(l.calc.i) : "—"}</td>
                  <td>
                    {p ? (
                      <>
                        <small>
                          {p.polos}P ·{" "}
                          {p.nome === "Posição simulada"
                            ? "Simulado"
                            : "Associação sugerida"}
                        </small>
                        <Disjuntor nome={l.nome} base={p} editar={atualizar} />
                      </>
                    ) : (
                      "Defina a fase"
                    )}
                  </td>
                  <td>
                    {campo(
                      "iz",
                      "Corrente mínima",
                      a.iz ?? base,
                      "Limite inferior estimado",
                    )}
                    {a.iz && +a.iz < +base && <small>Rever valor</small>}
                  </td>
                  <td>
                    <select
                      aria-label={"Cabo · " + l.nome}
                      value={l.cabo}
                      onChange={(e) => atualizar({ cabo: e.target.value })}
                    >
                      {tipos.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {l.cabo === tipos[2]
                      ? campo("veias", "Vias", a.veias)
                      : "—"}
                  </td>
                  <td>{campo("secao", "Seção", a.secao)}</td>
                  <td>
                    {campo(
                      "metros",
                      "Distância",
                      l.metros,
                      "Maior percurso estimado",
                    )}
                    {a.rota && (
                      <details>
                        <summary>
                          {a.rota.parcial ? "Parcial" : "Estimativa"}
                        </summary>
                        {a.rota.destino} · {fmt(a.rota.m)} m ·{" "}
                        {a.rota.trechos.join(" → ")}
                      </details>
                    )}
                  </td>
                  <td>
                    {campo(
                      "r",
                      "Resistência",
                      l.r,
                      l.r && "Estimativa por seção",
                    )}
                    {a.r === undefined && l.r && <small>Estimado</small>}
                  </td>
                  <td>
                    {campo("x", "Reatância", l.x, l.x && "Estimativa a 60 Hz")}
                    {a.x === undefined && l.x && <small>Estimado</small>}
                  </td>
                  <td>
                    {l.z === undefined
                      ? "—"
                      : l.z.toLocaleString("pt-BR", {
                          maximumSignificantDigits: 5,
                        })}
                    {l.z !== undefined &&
                      (a.r === undefined || a.x === undefined) && (
                        <small>Estimado</small>
                      )}
                  </td>
                  <td>
                    {l.calc?.percentual !== undefined
                      ? fmt(l.calc.percentual) + "%"
                      : "—"}
                  </td>
                  <td>
                    <button onClick={() => atualizar({ revisto: !a.revisto })}>
                      {a.revisto ? "Reabrir" : "Revisar"}
                    </button>
                    <button onClick={() => mudar(id, { rota: a.rota })}>
                      Restaurar
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p>
        ¹ Piso indicativo pelo maior valor entre corrente de carga e proteção
        informada. A capacidade real exige verificação de instalação,
        agrupamento, temperatura e catálogo. Para cobre com seção S em mm²,
        sugerimos R por condutor de 22,21/S (PVC a 70 °C) ou 23,69/S (XLPE a 90
        °C) e X de 0,096 Ω/km a 60 Hz. |Z| é o módulo por km. Confira os dados
        do fabricante antes de usar a queda estimada. Para PP, informe R e X. Ao
        estimar um percurso do quadro, a maior ida disponível aparece aqui.
        Dados manuais têm prioridade.
      </p>
      <small>
        Preferências de fase ·{" "}
        {Object.entries(paleta)
          .map(([f, c]) => f + " " + c)
          .join(" · ")}
        . Cores originais permanecem no IFC.
      </small>
    </section>
  );
}
