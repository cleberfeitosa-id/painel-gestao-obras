"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  consultarSaldoIfc,
  desvincularNfe,
} from "@/app/(protegido)/obras/[id]/compras/acoes";
import type { SaldoInsumoIfc as Saldo } from "@/lib/supabase/database.types";
import {
  alertaLuminaria,
  type ReferenciaFiscal,
} from "@/components/compras/integracao-ifc";
import { formatarMoeda } from "@/lib/utils";

const quantidade = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 10 })
  .format;
const acao = "font-medium text-azul-700 hover:underline disabled:opacity-50";
function balanco(s: Saldo) {
  return s.saldo === 0
    ? "Atendido"
    : (s.saldo > 0 ? "Falta " : "Excedente ") +
        quantidade(Math.abs(s.saldo)) +
        " " +
        s.unidade;
}
function ordenar(a: Saldo, b: Saldo) {
  return (
    Number(b.saldo > 0) - Number(a.saldo > 0) ||
    a.nome.localeCompare(b.nome, "pt-BR")
  );
}

export function SaldoModelo({ obra, item }: { obra: string; item: string }) {
  const [lista, mostrar] = useState<Saldo[]>();
  const [erro, avisar] = useState("");
  const [pendente, iniciar] = useTransition();
  function abrir() {
    iniciar(async () => {
      avisar("");
      try {
        const res = await consultarSaldoIfc(obra, item);
        if (res.erro) avisar(res.erro);
        mostrar(
          res.saldos?.filter((r) => r.categoria === "material").sort(ordenar),
        );
      } catch {
        mostrar(undefined);
        avisar("Falha ao consultar. Tente novamente.");
      }
    });
  }
  return (
    <>
      <button type="button" disabled={pendente} onClick={abrir}>
        {pendente
          ? "Consultando…"
          : lista
            ? "Atualizar saldo"
            : "Insumos e compras"}
      </button>
      {erro && <small role="alert">{erro}</small>}
      {lista && (
        <div className="grid gap-2" aria-label="Saldo de materiais do serviço">
          <div className="flex items-center justify-between gap-2">
            <strong>Serviço completo</strong>
            <button type="button" onClick={() => mostrar(undefined)}>
              Recolher
            </button>
          </div>
          {!lista.length && (
            <small>Sem materiais de aprovações vigentes.</small>
          )}
          {lista.map((s) => (
            <div
              key={s.componente_id}
              className="grid gap-1 rounded-lg bg-white p-2"
            >
              <span>{s.nome}</span>
              {alertaLuminaria(s.descricao, s.nome) && (
                <small className="text-amber-800">
                  {alertaLuminaria(s.descricao, s.nome)}
                </small>
              )}
              <small>
                {quantidade(s.necessario)} {s.unidade} necessárias ·{" "}
                {quantidade(s.comprado)} compradas · {quantidade(s.documentado)}{" "}
                com NF-e
              </small>
              <strong>{balanco(s)}</strong>
              <Link
                className="underline"
                href={`/obras/${obra}/compras?servico=${s.item_id}&insumo=${s.componente_id}`}
                target="_blank"
                rel="noopener"
              >
                Abrir em Compras ↗
              </Link>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export type PainelSaldo = {
  saldos: Saldo[];
  servico?: string;
  insumo?: string;
  erroSaldo?: string;
};
export function SaldoServico({
  saldos,
  servico,
  insumo,
  erroSaldo,
  usar,
  conferir,
  bloqueado,
}: {
  usar: (s: Saldo) => void;
  conferir: (s?: Saldo) => void;
  bloqueado: boolean;
} & PainelSaldo) {
  const [id, selecionar] = useState(servico);
  const servicos = [
    ...new Map(saldos.map((s) => [s.item_id, s])).values(),
  ].sort((a, b) =>
    (a.item ?? "").localeCompare(b.item ?? "", "pt-BR", { numeric: true }),
  );
  const atual =
    servicos.find((s) => s.item_id === id) ?? (!id ? servicos[0] : undefined);
  const linhas = saldos.filter((s) => s.item_id === atual?.item_id);
  const materiais = linhas
    .filter((s) => s.categoria === "material")
    .sort(ordenar);
  const outros = linhas.filter((s) => s.categoria !== "material");
  if (erroSaldo) return <p role="alert">{erroSaldo}</p>;
  if (!saldos.length && !servico) return null;
  return (
    <section
      aria-label="Saldo por serviço"
      className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-teal-200 bg-teal-50/40 p-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-teal-900">Saldo por serviço · IFC</h3>
        {atual && (
          <span className="text-sm">
            {quantidade(atual.aprovado)} de {quantidade(atual.contratado)}{" "}
            {atual.unidade_servico} aprovados · {atual.lotes}{" "}
            {atual.lotes === 1 ? "lote" : "lotes"}
          </span>
        )}
      </div>
      <select
        aria-label="Serviço IFC"
        className="w-full min-w-0 truncate rounded-lg border border-borda bg-white p-2"
        value={atual?.item_id ?? ""}
        onChange={(e) => {
          selecionar(e.target.value);
          conferir(undefined);
        }}
      >
        {!atual && (
          <option value="" disabled>
            Escolha um serviço vigente
          </option>
        )}
        {servicos.map((s) => (
          <option key={s.item_id} value={s.item_id}>
            {s.item} · {s.servico} · {s.descricao} · {s.orcamento} v{s.versao}
          </option>
        ))}
      </select>
      {!atual && <p>O serviço solicitado está sem aprovação vigente.</p>}
      {atual && (
        <>
          <p className="text-superficie-600">
            {materiais.filter((m) => m.saldo > 0).length} de {materiais.length}{" "}
            materiais com compra pendente ·{" "}
            {formatarMoeda(materiais.reduce((total, m) => total + m.valor, 0))}{" "}
            em compras
          </p>
          <p className="text-xs text-superficie-600">
            Necessidade = quantidade aprovada × coeficiente da composição. A
            NF-e documenta a compra. O saldo não indica estoque ou entrega.
          </p>
          {materiais.map((s) => (
            <article
              key={s.componente_id}
              className={`grid gap-3 rounded-lg border bg-white p-3 ${s.componente_id === insumo ? "border-teal-600" : "border-borda"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h4 className="max-w-2xl text-sm font-medium">{s.nome}</h4>
                <strong
                  className={
                    s.saldo > 0
                      ? "text-amber-800"
                      : s.saldo < 0
                        ? "text-azul-700"
                        : "text-teal-700"
                  }
                >
                  {balanco(s)}
                </strong>
              </div>
              {alertaLuminaria(s.descricao, s.nome) && (
                <p className="text-sm text-amber-800">
                  {alertaLuminaria(s.descricao, s.nome)}
                </p>
              )}
              <dl className="grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-5">
                {[
                  ["Coeficiente", quantidade(s.coeficiente)],
                  ["Necessário", quantidade(s.necessario) + " " + s.unidade],
                  ["Comprado", quantidade(s.comprado) + " " + s.unidade],
                  ["Com NF-e", quantidade(s.documentado) + " " + s.unidade],
                  ["Valor comprado", formatarMoeda(s.valor)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-superficie-600">{k}</dt>
                    <dd className="font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              {s.comprado > s.documentado && (
                <p className="text-xs text-amber-800">
                  {quantidade(s.comprado - s.documentado)} {s.unidade} sem NF-e
                  vinculada
                </p>
              )}
              <div className="flex flex-wrap gap-4 text-sm">
                {s.saldo > 0 && (
                  <button
                    type="button"
                    disabled={bloqueado}
                    className={acao}
                    onClick={() => usar(s)}
                  >
                    Usar saldo
                  </button>
                )}
                <button
                  type="button"
                  className={acao}
                  onClick={() => conferir(s)}
                >
                  Conferir NF-e
                </button>
              </div>
            </article>
          ))}
          {!materiais.length && <p>Sem materiais diretos nesta composição.</p>}
          {outros.length > 0 && (
            <details>
              <summary className="cursor-pointer">
                Outros recursos previstos ({outros.length})
              </summary>
              {outros.map((r) => (
                <p key={r.componente_id}>
                  {r.nome} · {quantidade(r.necessario)} {r.unidade}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}

export function ReferenciaNfe({
  obra,
  nota,
}: {
  obra: string;
  nota?: ReferenciaFiscal;
}) {
  const [pendente, iniciar] = useTransition();
  const [erro, avisar] = useState("");
  if (!nota) return null;
  return (
    <div className="grid gap-1 text-xs text-teal-800">
      <span>{nota.rotulo}</span>
      <button
        type="button"
        className={acao + " text-left"}
        disabled={pendente}
        onClick={() => {
          if (
            window.confirm(
              "Desvincular esta linha da NF-e? A compra será mantida e o saldo com nota será recalculado.",
            )
          )
            iniciar(async () => {
              const r = await desvincularNfe(obra, nota.item, nota.hash);
              avisar(r.erro ?? "");
            });
        }}
      >
        Desvincular NF-e
      </button>
      {erro && <span role="alert">{erro}</span>}
    </div>
  );
}
