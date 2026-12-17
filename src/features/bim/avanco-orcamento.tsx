"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { MemoriaAprovada } from "@/features/bim/aprovar-quantitativo";
import { RefreshCw } from "lucide-react";
import { useVinculosIfc } from "@/features/bim/usar-vinculos-ifc";
import {
  resumoAvanco,
  rotuloAmbiente,
  projetado,
  situacaoVinculo,
  type VinculoIfc,
} from "@/features/bim/avanco-ifc";
import { numero, moeda } from "@/features/bim/memorial-orcamento";

function memoria(v: VinculoIfc, campo: string) {
  const m = v.memoria;
  return m &&
    typeof m === "object" &&
    !Array.isArray(m) &&
    typeof m[campo] === "string"
    ? m[campo]
    : "";
}
function porAmbiente(pecas: VinculoIfc[]) {
  const ambientes = new Map<string, VinculoIfc[]>();
  for (const p of pecas) {
    const chave = rotuloAmbiente(p.pavimento, p.ambiente);
    if (!ambientes.has(chave)) ambientes.set(chave, []);
    ambientes.get(chave)!.push(p);
  }
  return [...ambientes].sort(([a], [b]) =>
    a.localeCompare(b, "pt-BR", { numeric: true }),
  );
}
function Ambiente({
  resumo,
  children,
}: {
  resumo: ReactNode;
  children: () => ReactNode;
}) {
  const [aberto, abrir] = useState(false);
  return (
    <details
      className="my-2 rounded-md bg-slate-50 p-3"
      onToggle={(e) => abrir(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">{resumo}</summary>
      {aberto && children()}
    </details>
  );
}
export function AvancoOrcamento(props: {
  obra: string;
  orcamento?: string;
  tarefa?: string;
}) {
  const { dados, atualizar, erro, local } = useVinculosIfc(props);
  const [limite, mostrar] = useState(10);
  if (erro)
    return local || erro.includes("este acesso") ? null : (
      <p className="text-sm text-amber-800">
        {erro}{" "}
        <button type="button" onClick={atualizar} className="underline">
          Tentar outra vez
        </button>
      </p>
    );
  if (!dados) return null;
  const grupos = resumoAvanco(dados.registros);
  const historico = dados.historico ?? [];
  if (!grupos.length && !historico.length) return null;
  return (
    <section
      className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm"
      aria-label="Avanço IFC"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-emerald-900">
          Avanço IFC {props.tarefa ? "desta tarefa" : "por serviço"}
        </h2>
        <button
          type="button"
          aria-label="Atualizar avanço IFC"
          className="p-2"
          onClick={atualizar}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <p className="text-xs text-slate-600">
        Projeção de tarefas concluídas sem reprovação. Não somar aos valores
        medidos ou pagos.
      </p>
      {!!historico.length && (
        <Ambiente resumo={"Histórico de aprovações · " + historico.length}>
          {() => (
            <div className="space-y-3 text-sm">
              <p>
                Inclui revisões anteriores. Para ver a quantidade vigente,
                consulte o serviço abaixo.
              </p>
              {historico.map((h) => (
                <MemoriaAprovada
                  key={h.id}
                  obra={props.obra}
                  id={h.id}
                  resumo={[
                    "v" + h.versao,
                    h.descricao,
                    numero(h.quantidade) + " " + h.unidade,
                    new Date(h.criado_em).toLocaleDateString("pt-BR"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              ))}
            </div>
          )}
        </Ambiente>
      )}
      {grupos.slice(0, limite).map((g) => {
        const i = g.linha;
        const porcentagem =
          i.orcado && i.orcado > 0 ? (100 * g.concluido) / i.orcado : null;
        const un = i.unidade;
        const aprovados = g.pecas.filter((p) => p.quantitativo);
        const memorias = [...new Set(aprovados.map((p) => p.quantitativo!.id))];
        return (
          <details
            key={i.orcamento_id + i.item_id}
            className="mt-3 border-t border-slate-200 pt-3 text-sm"
          >
            <summary className="cursor-pointer">
              <span className="font-medium">
                {[
                  i.orcamento + " v" + i.versao,
                  i.item,
                  i.codigo,
                  i.descricao || memoria(i, "descricao"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                <b className="text-emerald-800">
                  Projetado {numero(g.concluido)} {un}
                  {i.preco != null ? " · " + moeda(g.concluido * i.preco) : ""}
                </b>
                <span>
                  Vinculado {numero(g.vinculado)} {un}
                </span>
                {!!aprovados.length && (
                  <span>
                    Quantitativo aprovado ·{" "}
                    {numero(aprovados.reduce((s, p) => s + p.quantidade, 0))}{" "}
                    {un}
                  </span>
                )}
                {porcentagem !== null && (
                  <span>
                    {porcentagem.toLocaleString("pt-BR", {
                      maximumFractionDigits: 2,
                    })}
                    % de {numero(i.orcado!)} {un} orçados
                  </span>
                )}
              </div>
              {porcentagem !== null && (
                <progress
                  className="mt-2 h-2 w-full accent-emerald-700"
                  max={100}
                  value={Math.min(100, porcentagem)}
                  aria-label="Projeção sobre o orçamento"
                />
              )}
              {!!g.andamento && (
                <p>
                  Em execução · {numero(g.andamento)} {un} vinculados,
                  quantidade realizada a informar
                </p>
              )}
              {!!g.pendencias && (
                <p className="text-amber-800">
                  {g.pendencias} vínculos para revisão, fora da soma
                </p>
              )}
            </summary>
            {memorias.length > 0 && i.preco != null && i.item_id && (
              <Link
                className="my-2 inline-block text-azul-700 underline"
                href={`/obras/${props.obra}/compras?servico=${i.item_id}`}
              >
                Insumos, compras e saldo do serviço
              </Link>
            )}
            {memorias.map((id) => (
              <MemoriaAprovada key={id} obra={props.obra} id={id} />
            ))}
            <p className="my-2 text-xs">
              Do total projetado, {numero(g.aprovado)} {un} estão em tarefas
              aprovadas.
            </p>
            {porAmbiente(g.pecas).map(([ambiente, pecas]) => (
              <Ambiente
                key={ambiente}
                resumo={
                  <>
                    {ambiente} ·{" "}
                    {numero(pecas.reduce((n, p) => n + projetado(p), 0))} {un}{" "}
                    projetados
                  </>
                }
              >
                {() =>
                  pecas.map((p) => (
                    <div
                      key={p.sha + p.guid + p.servico}
                      className="my-2 border-t border-slate-200 pt-2"
                    >
                      <b>
                        {memoria(p, "titulo")} · {memoria(p, "referencia")}
                      </b>
                      <p>{memoria(p, "detalhe")}</p>
                      <p>
                        {memoria(p, "formula")} · {p.modelo}
                      </p>
                      <p>
                        {situacaoVinculo(p)} ·{" "}
                        {p.tarefa_id && p.tarefa ? (
                          <Link
                            className="underline"
                            href={"/tarefas/" + p.tarefa_id}
                          >
                            {p.tarefa}
                          </Link>
                        ) : (
                          "Sem tarefa disponível"
                        )}{" "}
                        · {numero(projetado(p))} {un}
                      </p>
                    </div>
                  ))
                }
              </Ambiente>
            ))}
            <Link
              className="text-emerald-800 underline"
              href={"/obras/" + i.obra_id + "/bim?orcamento=" + i.orcamento_id}
            >
              Abrir modelo e memorial
            </Link>
          </details>
        );
      })}
      {limite < grupos.length && (
        <button className="mt-3 underline" onClick={() => mostrar(limite + 10)}>
          Ver mais serviços
        </button>
      )}
    </section>
  );
}
