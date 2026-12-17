"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { formatarMoeda } from "@/lib/utils";
import { Botao } from "@/components/ui";

export type ServicoIntegrado = {
  id: string;
  codigo: string;
  referencia: string;
  descricao: string;
  quantidade: number | null;
  unidade: string;
  composto: boolean;
  aprovado: number | null;
  falta: number;
  comprado: number | null;
};
const normalizar = (v: string) =>
  v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const numero = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

export function ServicosIntegrados({
  linhas,
  base,
  ifc,
  financeiro,
}: {
  linhas: ServicoIntegrado[];
  base: string;
  ifc: boolean;
  financeiro: boolean;
}) {
  const [q, buscar] = useState("");
  const [situacao, filtrar] = useState("");
  const [limite, exibir] = useState(8);
  const termo = normalizar(q.trim());
  const resultado = linhas.filter(
    (s) =>
      (!termo ||
        normalizar(s.codigo + " " + s.referencia + " " + s.descricao).includes(
          termo,
        )) &&
      (situacao === "sem"
        ? !s.composto
        : situacao === "aprovado"
          ? s.aprovado != null
          : situacao === "saldo"
            ? s.falta > 0
            : situacao === "compras"
              ? s.comprado != null
              : true),
  );
  return (
    <section
      aria-label="Serviços do orçamento"
      className="min-w-0 overflow-hidden rounded-xl border border-borda bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-borda p-4">
        <h2 className="mr-auto text-base font-semibold">
          Serviços{" "}
          <span className="ml-1 text-sm font-normal text-superficie-500">
            {resultado.length} de {linhas.length}
          </span>
        </h2>
        <label className="flex min-h-11 min-w-0 flex-1 basis-56 items-center gap-2 rounded-lg border border-borda px-3 text-sm">
          <Search aria-hidden className="size-4 shrink-0 text-superficie-500" />
          <input
            type="search"
            aria-label="Buscar serviço"
            className="w-full min-w-0"
            value={q}
            onChange={(e) => {
              buscar(e.target.value);
              exibir(8);
            }}
            placeholder="Código ou descrição"
          />
        </label>
        <select
          aria-label="Filtrar serviços"
          className="min-h-11 max-w-full rounded-lg border border-borda bg-white px-2 text-sm"
          value={situacao}
          onChange={(e) => {
            filtrar(e.target.value);
            exibir(8);
          }}
        >
          <option value="">Todos os serviços</option>
          <option value="sem">Sem composição</option>
          {ifc && <option value="aprovado">Com aprovação IFC</option>}
          {ifc && <option value="saldo">Falta comprar</option>}
          {financeiro && <option value="compras">Com compras</option>}
        </select>
      </div>
      <ul className="divide-y divide-borda">
        {resultado.slice(0, limite).map((s) => (
          <li
            key={s.id}
            className="grid gap-3 p-4 text-sm md:grid-cols-[minmax(0,1fr)_12rem]"
          >
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold text-azul-700">
                  {s.codigo}
                </span>
                <span
                  className={
                    s.composto
                      ? "text-xs text-superficie-500"
                      : "text-xs font-medium text-ambar-700"
                  }
                >
                  {s.composto ? "Composição vinculada" : "Sem composição"}
                </span>
                {s.falta > 0 && (
                  <span className="rounded bg-ambar-50 px-2 py-1 text-xs text-ambar-800">
                    Falta comprar · {s.falta}{" "}
                    {s.falta === 1 ? "material" : "materiais"}
                  </span>
                )}
              </div>
              <p className="break-words text-superficie-800">{s.descricao}</p>
              <div className="flex flex-wrap gap-x-4 text-xs font-medium text-azul-700">
                <Link
                  className="inline-flex min-h-11 items-center hover:underline"
                  href={
                    base +
                    "/orcamentos/composicoes?busca=" +
                    encodeURIComponent(s.referencia)
                  }
                >
                  Composições <ArrowUpRight className="size-4" aria-hidden />
                </Link>
                {financeiro && (s.aprovado != null || s.comprado != null) && (
                  <Link
                    className="inline-flex min-h-11 items-center hover:underline"
                    href={
                      base +
                      "/compras?" +
                      (s.aprovado != null ? "servico=" : "historico=") +
                      s.id +
                      (s.aprovado == null ? "#historico" : "")
                    }
                  >
                    Abrir em Compras{" "}
                    <ArrowUpRight className="size-4" aria-hidden />
                  </Link>
                )}
              </div>
            </div>
            <dl className="space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between gap-2">
                <dt>Orçado</dt>
                <dd className="font-medium">
                  {s.quantidade == null
                    ? "—"
                    : numero(s.quantidade) + " " + s.unidade}
                </dd>
              </div>
              {ifc && (
                <div className="flex justify-between gap-2">
                  <dt>IFC aprovado</dt>
                  <dd className="font-medium">
                    {s.aprovado == null
                      ? "—"
                      : numero(s.aprovado) + " " + s.unidade}
                  </dd>
                </div>
              )}
              {financeiro && (
                <div className="flex justify-between gap-2">
                  <dt>Comprado</dt>
                  <dd className="font-medium">
                    {s.comprado == null ? "—" : formatarMoeda(s.comprado)}
                  </dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>
      {!resultado.length && (
        <p className="p-6 text-sm text-superficie-500">
          {linhas.length
            ? "Não há serviços para esses filtros."
            : "Ainda não há serviços ativos nesta versão."}
        </p>
      )}
      {resultado.length > limite && (
        <div className="border-t border-borda p-3 text-center">
          <Botao variante="contorno" onClick={() => exibir(limite + 20)}>
            Mostrar mais serviços
          </Botao>
        </div>
      )}
    </section>
  );
}
