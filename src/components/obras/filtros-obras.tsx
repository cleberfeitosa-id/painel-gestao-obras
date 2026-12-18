"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { Campo, Selecao, Botao } from "@/components/ui";
import { moduloObra } from "@/lib/navegacao";
import { OPCOES_STATUS_OBRA } from "@/lib/domain/rotulos";

export function FiltrosObras() {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const searchParams = useSearchParams();
  const [busca, setBusca] = useState(searchParams.get("busca") ?? "");

  const aplicar = useCallback(
    (status: string, termo: string) => {
      const params = new URLSearchParams();
      if (searchParams.get("voltar") === "/painel") params.set("voltar", "/painel");
      const modulos = searchParams.getAll("modulo");
      const modulo = modulos.length === 1 && moduloObra(modulos[0]);
      if (modulo) params.set("modulo", modulo);
      if (status) params.set("status", status);
      if (termo.trim()) params.set("busca", termo.trim());
      const query = params.toString();
      iniciar(() => router.push(query ? `/obras?${query}` : "/obras"));
    },
    [router, searchParams],
  );

  const limpar = () => {
    setBusca("");
    aplicar("", "");
  };

  const temFiltros = Boolean(searchParams.get("status") || searchParams.get("busca"));

  return (
    <form
      aria-label="Filtrar obras"
      aria-busy={pendente}
      className="flex flex-col gap-3 md:flex-row md:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        aplicar(searchParams.get("status") ?? "", busca);
      }}
    >
      <div className="flex-1">
        <Campo
          rotulo="Buscar"
          name="busca"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Nome, código ou cliente"
        />
      </div>
      <Selecao
        rotulo="Status"
        name="status"
        value={searchParams.get("status") ?? ""}
        onChange={(e) => aplicar(e.target.value, busca)}
      >
        <option value="">Todos os status</option>
        {OPCOES_STATUS_OBRA.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </option>
        ))}
      </Selecao>
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" carregando={pendente} variante="primario">
          {!pendente && <Search aria-hidden className="size-4" />}
          {pendente ? "Buscando…" : "Buscar"}
        </Botao>
        {temFiltros && (
          <Botao type="button" variante="contorno" onClick={limpar}>
            <X className="h-4 w-4" />
            Limpar
          </Botao>
        )}
      </div>
    </form>
  );
}
