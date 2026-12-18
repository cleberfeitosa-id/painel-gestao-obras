import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import {
  buscarTarefasSemIfc,
  vincularTarefaExistente,
} from "@/app/(protegido)/obras/[id]/bim/acoes";
import {
  montarAncora,
  type Escolhida,
  type Retomada,
} from "@/features/bim/selecao-integrada";
import {
  pontosDaSelecao,
  sugerirTarefas,
  type MapaPlanta,
  type Candidata,
} from "@/features/bim/tarefas-existentes";
import { STATUS_TAREFA } from "@/lib/domain/rotulos";

export function AssociarExistente(p: {
  grupo: Escolhida[];
  usuario: string;
  obra: string;
  sha: string;
  modelo: string;
  plantas: { id: string; nome: string }[];
  folha?: MapaPlanta;
  aoCriar: (t: Retomada) => void;
}) {
  const pontos = useMemo(
    () => pontosDaSelecao(p.grupo, p.folha),
    [p.grupo, p.folha],
  );
  const [busca, buscar] = useState(""),
    [planta, escolher] = useState(pontos[0]?.planta ?? ""),
    [lista, listar] = useState<Candidata[]>(),
    [atual, selecionar] = useState<Candidata>();
  const [execucao, contar] = useState(false),
    [ocupado, aguardar] = useState(false),
    [erro, avisar] = useState(""),
    [limite, ampliar] = useState(20);
  const pagina = planta === pontos[0]?.planta ? pontos[0].pagina : undefined;
  const ativo = useRef(false);
  useEffect(() => {
    ativo.current = true;
    return () => {
      ativo.current = false;
    };
  }, []);
  useEffect(() => {
    let valido = true;
    const t = setTimeout(() => {
      void buscarTarefasSemIfc(p.obra, busca, planta || undefined, pagina)
        .catch(() => null)
        .then((r) => {
          if (!valido) return;
          if (r) listar(r);
          else avisar("Não foi possível pesquisar tarefas sem vínculo.");
        });
    }, 300);
    return () => {
      valido = false;
      clearTimeout(t);
    };
  }, [busca, planta, pagina, p.obra]);
  function limpar() {
    listar(undefined);
    selecionar(undefined);
    avisar("");
    ampliar(20);
    contar(false);
  }
  const nomes = p.grupo
    .map(({ item }) => item.nome + " " + item.tipo)
    .join(" ");
  const candidatas = useMemo(
    () => sugerirTarefas(lista ?? [], pontos, nomes),
    [lista, pontos, nomes],
  );
  const repetidas = atual
    ? (candidatas.find((c) => c.t.id === atual.id)?.noPonto ?? 0)
    : 0;
  async function salvar() {
    if (!atual || ocupado) return;
    aguardar(true);
    avisar("");
    try {
      const ancora = montarAncora(p.sha, p.modelo, p.grupo);
      if (execucao) ancora.execucao = "elemento";
      const r = await vincularTarefaExistente({
        id: atual.id,
        obra: p.obra,
        usuario: p.usuario,
        versao: atual.atualizado_em,
        ancora,
      });
      if (!ativo.current) return;
      if (r.tarefa) p.aoCriar(r.tarefa);
      else avisar(r.erro);
    } catch {
      avisar("Sem confirmação. Confira a tarefa antes de tentar novamente.");
    } finally {
      aguardar(false);
    }
  }
  return (
    <fieldset className="rolagem" disabled={ocupado}>
      <section className="resumo-ux">
        <b>
          {p.grupo.length === 1
            ? p.grupo[0].item.nome
            : `${p.grupo.length} peças selecionadas`}
        </b>
        {p.modelo} · {p.sha.slice(0, 8)}
      </section>
      {p.grupo.length > 1 && (
        <details>
          <summary>Revisar peças do vínculo</summary>
          {p.grupo.map(({ item }) => (
            <p key={item.guid}>
              #{item.exp} · {item.nome} · {item.nivel ?? item.local}
            </p>
          ))}
        </details>
      )}
      <label>
        Serviço ou título
        <input
          type="search"
          maxLength={120}
          value={busca}
          placeholder="Ex.: caixa octogonal"
          onChange={(e) => {
            limpar();
            buscar(e.target.value);
          }}
        />
      </label>
      <label>
        Planta
        <select
          value={planta}
          onChange={(e) => {
            limpar();
            escolher(e.target.value);
          }}
        >
          <option value="">Toda a obra</option>
          {p.plantas.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </select>
      </label>
      {erro && <p role="alert">{erro}</p>}
      {!atual ? (
        <>
          {lista ? (
            <>
              <p>
                {lista.length === 5000 ? "Primeiras 5.000" : lista.length} sem
                vínculo
                {pagina
                  ? ` · página ${pagina} · por proximidade em pontos PDF`
                  : " · por semelhança de título"}
                . Confira o serviço e a posição.
              </p>
              {candidatas.slice(0, limite).map(({ t, distancia, noPonto }) => (
                <button
                  className="candidata-ifc"
                  key={t.id}
                  onClick={() => selecionar(t)}
                >
                  <b>{t.titulo}</b>
                  <small>
                    {p.plantas.find((f) => f.id === t.planta_id)?.nome ??
                      "Sem planta"}{" "}
                    · p. {t.pagina ?? "—"} · {STATUS_TAREFA[t.status].rotulo} ·{" "}
                    {t.id.slice(0, 8)}
                    {noPonto > 1 && ` · ${noPonto} candidatas no mesmo ponto`}
                    {Number.isFinite(distancia)
                      ? ` · ${distancia.toFixed(1)} pt`
                      : ""}
                  </small>
                </button>
              ))}
              {limite < lista.length && (
                <button onClick={() => ampliar(limite + 20)}>Ver mais</button>
              )}
            </>
          ) : (
            !erro && <p role="status">Consultando a obra…</p>
          )}
        </>
      ) : (
        <>
          <button
            onClick={() => {
              selecionar(undefined);
              contar(false);
              avisar("");
            }}
          >
            ← Outras tarefas
          </button>
          <h3>{atual.titulo}</h3>
          <small>
            {p.plantas.find((f) => f.id === atual.planta_id)?.nome ??
              "Sem planta"}{" "}
            · #{atual.id.slice(0, 8)}
          </small>
          {repetidas > 1 && (
            <p className="alerta">
              {repetidas} candidatas neste ponto. Confira o serviço e a tarefa
              antes de confirmar.
            </p>
          )}
          <p>
            {STATUS_TAREFA[atual.status].rotulo} · {atual.aprovacao} · Página{" "}
            {atual.pagina ?? "—"} · Ponto {atual.ponto_x ?? "—"},{" "}
            {atual.ponto_y ?? "—"}
          </p>
          <Link href={"/tarefas/" + atual.id} target="_blank">
            Conferir tarefa e localização ↗
          </Link>
          <label className="opcao-ifc">
            <input
              checked={execucao}
              type="checkbox"
              onChange={(e) => contar(e.target.checked)}
            />
            Esta tarefa executa todas as peças selecionadas (1 un. por peça após
            aprovação).
          </label>
          <p>
            {execucao
              ? "Contagem de peças, sem medição financeira."
              : "Somente localização, sem contar execução."}{" "}
            O vínculo é definitivo. A posição original na planta e a aprovação
            não mudam.
          </p>
          <button className="primario" onClick={salvar}>
            {ocupado
              ? "Vinculando…"
              : `Confirmar vínculo · ${p.grupo.length} peça(s)`}
          </button>
        </>
      )}
    </fieldset>
  );
}
