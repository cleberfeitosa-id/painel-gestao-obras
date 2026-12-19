import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { normalizar, type Campo, type Elemento } from "./quantitativos";
import type { Servico } from "./execucao";
import { num } from "./explorador-ifc";
import { medidasPainel } from "./medidas-painel";

export function EscolhaMedida({
  itens,
  catalogo,
  atual,
  regra = false,
  escolher,
}: {
  itens: Elemento[];
  catalogo: ReadonlyMap<Servico, Campo>;
  atual: Servico;
  regra?: boolean;
  escolher: (v: Servico) => void;
}) {
  const [busca, buscar] = useState("");
  const [limite, limitar] = useState(12);
  const lista = useMemo(
    () => medidasPainel(itens, catalogo, atual, regra),
    [itens, catalogo, atual, regra],
  );
  const termos = normalizar(busca).split(/\s+/).filter(Boolean);
  const resultado = lista.filter((o) => {
    const texto = normalizar(
      [o.titulo, o.origem, o.unidade, catalogo.get(o.id)?.nome].join(" "),
    );
    return termos.every((t) => texto.includes(t));
  });
  const [verDimensoes, expandir] = useState(false);
  const outras =
    regra && !termos.length && !verDimensoes
      ? resultado.filter((o) => !o.somavel && o.id !== atual)
      : [];
  const exibidas = outras.length
    ? resultado.filter((o) => o.somavel || o.id === atual)
    : resultado;
  return (
    <div className="ex-escolhas qt-escolher">
      {lista.length > 7 && (
        <label className="busca">
          <Search aria-hidden />
          <input
            type="search"
            placeholder="Nome, unidade ou fonte"
            aria-label="Buscar medida"
            value={busca}
            onChange={(e) => {
              buscar(e.target.value);
              limitar(12);
            }}
          />
        </label>
      )}
      <p className="ex-nota">À direita, peças com uma medida válida.</p>
      {!resultado.length && (
        <div role="status" className="ex-vazio">
          Nenhuma medida encontrada.
          <button className="ex-link" onClick={() => buscar("")}>
            Limpar busca
          </button>
        </div>
      )}
      {exibidas.slice(0, limite).map((o) => (
        <button
          key={o.id}
          className="ex-linha"
          aria-pressed={o.id === atual}
          onClick={() => escolher(o.id)}
        >
          <span>
            {o.titulo} · {o.unidade}
            <small>
              {o.origem}
              {regra && !o.somavel ? " · Dimensão" : ""}
            </small>
          </span>
          <b>{num(o.cobertura)}</b>
          {o.id === atual && <Check aria-hidden />}
        </button>
      ))}
      {exibidas.length > limite && (
        <button className="ex-link" onClick={() => limitar(limite + 15)}>
          Mostrar mais medidas ({num(exibidas.length - limite)})
        </button>
      )}
      {outras.length > 0 && (
        <button className="ex-link" onClick={() => expandir(true)}>
          Outras dimensões ({num(outras.length)})
        </button>
      )}
    </div>
  );
}
