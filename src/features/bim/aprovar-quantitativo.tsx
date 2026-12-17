import { SaldoModelo } from "@/components/compras/saldo-servico";
import { useState } from "react";
import {
  aprovarQuantitativoIfc,
  lerQuantitativoIfc,
} from "@/app/(protegido)/obras/[id]/bim/orcamento/acoes";
import {
  numero,
  revisaoParcelas,
  type Parcela,
} from "@/features/bim/memorial-orcamento";
import { paraAprovar } from "@/features/bim/aprovacao-quantitativo";
import type { Retomada } from "@/features/bim/selecao-integrada";
import type { Atribuir } from "@/features/bim/vincular-tarefa";

export type ContextoAprovacao = {
  obra: string;
  orcamento: string;
  versao: number;
  revisao: string;
  usuario: string;
  servico: string;
  sha: string;
  financeiro: boolean;
  erro?: string;
  atualizar: () => Promise<void>;
  tarefa?: Retomada;
};
export function MemoriaAprovada({
  obra,
  id,
  resumo,
}: {
  obra: string;
  id: string;
  resumo?: string;
}) {
  const [dados, receber] =
    useState<Awaited<ReturnType<typeof lerQuantitativoIfc>>>();
  const [lendo, ler] = useState(false);
  return (
    <details
      onToggle={async (e) => {
        if (!e.currentTarget.open || dados || lendo) return;
        ler(true);
        try {
          receber(await lerQuantitativoIfc(obra, id));
        } catch {
          receber(null);
        } finally {
          ler(false);
        }
      }}
    >
      <summary className="cursor-pointer">
        {resumo ?? "Memória aprovada"} · {id.slice(0, 8)}
      </summary>
      {dados ? (
        <div className="space-y-1 text-sm">
          <p>
            <b>
              {numero(dados.quantidade)} {dados.unidade}
            </b>{" "}
            · {dados.memoria.linha.nome}
          </p>
          <p>
            {dados.autor} · {new Date(dados.criado_em).toLocaleString("pt-BR")}
          </p>
          <p>
            Composição {dados.composicao_id.slice(0, 8)} · versão{" "}
            {new Date(dados.composicao_versao).toLocaleString("pt-BR")}
          </p>
          {dados.memoria.recursos.map((r, j) => (
            <p key={j}>
              {r.nome} · {numero(r.coeficiente)} × {numero(dados.quantidade)} ={" "}
              {numero(r.necessidade)} {r.unidade}
            </p>
          ))}
          <details>
            <summary className="cursor-pointer">
              Origem ·{" "}
              {dados.memoria.pecas.length === 1
                ? "1 peça"
                : dados.memoria.pecas.length + " peças"}
            </summary>
            {dados.memoria.pecas.map((p) => (
              <p key={p.guid}>
                {p.guid} · revisão {p.sequencia} ·{" "}
                {p.formula || numero(p.quantidade) + " " + dados.unidade}
              </p>
            ))}
          </details>
        </div>
      ) : (
        <p>
          {lendo
            ? "Consultando…"
            : "Não foi possível abrir a memória. Feche e tente novamente."}
        </p>
      )}
    </details>
  );
}
export function AprovarQuantitativo({
  ctx,
  parcelas,
  atribuir,
}: {
  ctx: ContextoAprovacao;
  parcelas: Parcela[];
  atribuir: Atribuir;
}) {
  const [previa, abrir] = useState("");
  const [aviso, avisar] = useState("");
  const [gravando, aguardar] = useState(false);
  const lote = paraAprovar(parcelas);
  const ids = [
    ...new Set(
      parcelas.flatMap((p) =>
        p.vinculo?.quantitativo ? [p.vinculo.quantitativo.id] : [],
      ),
    ),
  ];
  const assinatura = JSON.stringify([
    ctx.revisao,
    revisaoParcelas(parcelas),
    lote?.origens,
  ]);
  const t = ctx.tarefa;
  const guids = new Set(t?.ancora.pecas.map((p) => p.guid));
  const podeVincular =
    t &&
    t.ancora.sha === ctx.sha &&
    parcelas.every(
      (p) =>
        !p.bloqueado &&
        p.linha &&
        p.parcela > 0 &&
        !p.vinculo?.tarefa_id &&
        guids.has(p.elemento.guid),
    );
  async function confirmar() {
    if (!lote || gravando || assinatura !== previa) return;
    aguardar(true);
    avisar("");
    try {
      const { obra, usuario, orcamento, versao, revisao, servico, sha } = ctx;
      const r = await aprovarQuantitativoIfc({
        obra,
        usuario,
        orcamento,
        versao,
        revisao,
        servico,
        sha,
        item: lote.item.id,
        origens: lote.origens,
      });
      if ("erro" in r) avisar(r.erro ?? "Não foi possível aprovar este lote.");
      else {
        avisar(
          "Aprovado · " +
            numero(r.aprovado.quantidade) +
            " " +
            r.aprovado.unidade,
        );
        abrir("");
      }
      await ctx.atualizar();
    } catch {
      avisar("Confira a memória atualizada antes de repetir a aprovação.");
    } finally {
      aguardar(false);
    }
  }
  return (
    <div className="aprovacao-quantitativo">
      {podeVincular && t && (
        <button onClick={() => atribuir(parcelas, t.id)}>
          Conferir e vincular à tarefa · {t.titulo}
        </button>
      )}
      {ctx.financeiro && ids.length > 0 && parcelas[0]?.linha && (
        <SaldoModelo
          key={assinatura}
          obra={ctx.obra}
          item={parcelas[0].linha.id}
        />
      )}
      {ids.map((id) => (
        <MemoriaAprovada key={id} obra={ctx.obra} id={id} />
      ))}
      {ctx.erro ? (
        <small>{ctx.erro}</small>
      ) : lote && ctx.financeiro ? (
        !previa ? (
          <button
            className="primario"
            onClick={() => {
              abrir(assinatura);
              avisar("");
            }}
          >
            Revisar para aprovação · {numero(lote.quantidade)}{" "}
            {lote.item.unidade}
          </button>
        ) : previa !== assinatura ? (
          <button onClick={() => abrir("")}>O lote mudou. Rever seleção</button>
        ) : (
          <fieldset className="nota-orc" disabled={gravando}>
            <b>
              {lote.item.composicao} ·{" "}
              {lote.n === 1 ? "1 peça" : lote.n + " peças"}
            </b>
            <p>
              {numero(lote.quantidade)} {lote.item.unidade} × coeficiente de
              cada insumo
            </p>
            {lote.item.recursos?.map((r, i) => (
              <p key={i}>
                {r.nome} · {numero(r.quantidade)} →{" "}
                {numero(r.quantidade * lote.quantidade)} {r.unidade}
              </p>
            ))}
            <p>
              Guarda as peças e os coeficientes desta revisão. Não altera o
              contratado nem gera medição.
            </p>
            <div className="linha">
              <button onClick={() => abrir("")}>Cancelar</button>
              <button className="primario" onClick={confirmar}>
                {gravando ? "Salvando…" : "Aprovar e vincular"}
              </button>
            </div>
          </fieldset>
        )
      ) : lote ? (
        <small>A aprovação requer acesso financeiro.</small>
      ) : !ids.length ? (
        <small>
          Confira todas as peças deste grupo em uma composição vigente com
          insumos para liberar a aprovação.
        </small>
      ) : null}
      {aviso && <p role="status">{aviso}</p>}
    </div>
  );
}
