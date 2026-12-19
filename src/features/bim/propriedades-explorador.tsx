import { useMemo, useState } from "react";
import { Search, ChevronRight } from "lucide-react";
import { normalizar, type Elemento } from "./quantitativos";
import {
  listarPropriedades,
  opcoesPropriedade,
  tituloPropriedade,
  fontePropriedade,
  chavePropriedade,
  type Propriedade,
  type Condicao,
} from "./propriedades-ifc";
import { Escolhas, num } from "./explorador-ifc";
export function EscolherCampo({
  itens,
  inicial,
  abrir,
}: {
  itens: Elemento[];
  inicial: string;
  abrir: (c: Propriedade, busca: string) => void;
}) {
  const [busca, buscar] = useState(inicial);
  const grupos = useMemo(() => listarPropriedades(itens), [itens]);
  const [limite, mais] = useState(12);
  const termos = normalizar(busca).trim().split(/\s+/);
  const op = grupos.filter(({ campo }) => {
    const s = normalizar(
      tituloPropriedade(campo) + " " + fontePropriedade(campo),
    );
    return termos.every((t) => s.includes(t));
  });
  return (
    <div className="ex-escolhas">
      <label className="busca">
        <Search aria-hidden />
        <input
          aria-label="Buscar propriedade"
          type="search"
          value={busca}
          placeholder="Propriedade, unidade ou conjunto"
          onChange={(e) => {
            buscar(e.target.value);
            mais(12);
          }}
        />
      </label>
      <p className="ex-nota" role="status">
        {op.length
          ? `Peças com o campo entre ${num(itens.length)}. Só aparecem propriedades que permitem refinar.`
          : busca
            ? "Nenhum campo encontrado. Tente outro nome."
            : "Os campos não variam neste resultado."}
      </p>
      {op.slice(0, limite).map(({ campo, n }) => {
        const id = chavePropriedade(campo);
        return (
          <button
            key={id}
            data-acao={id}
            className="ex-linha"
            onClick={() => abrir(campo, busca)}
          >
            <span>
              {tituloPropriedade(campo)}
              <small>{fontePropriedade(campo)}</small>
            </span>
            <b>{num(n)}</b>
            <ChevronRight aria-hidden />
          </button>
        );
      })}
      {op.length > limite && (
        <button className="ex-link" onClick={() => mais(limite + 20)}>
          Mostrar mais propriedades ({num(op.length - limite)})
        </button>
      )}
    </div>
  );
}
export function EscolherValor({
  itens,
  campo,
  definir,
}: {
  itens: Elemento[];
  campo: Propriedade;
  definir: (c: Condicao) => void;
}) {
  const op = useMemo(() => opcoesPropriedade(itens, campo), [itens, campo]);
  return (
    <>
      <p className="ex-nota">
        {fontePropriedade(campo)} · Valores do arquivo, sem conversão.
      </p>
      <Escolhas
        op={op}
        rotulo={campo.nome}
        escolher={(id) => definir({ ...campo, valor: JSON.parse(id) })}
      />
    </>
  );
}
