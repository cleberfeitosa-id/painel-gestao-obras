import { useMemo, useState } from "react";
import { insumos, tipicas } from "@/features/bim/tipicas";
import type { Elemento } from "@/features/bim/quantitativos";
import type { Servico } from "@/features/bim/execucao";
import {
  consultasEletricas,
  type ConsultaEletrica,
} from "@/features/bim/eletrica";

type Pergunta = ReturnType<typeof tipicas>[number];
export function PerguntasObra(p: {
  itens: Elemento[];
  perfis: Map<Elemento, { disciplina: string }>;
  eletricas: ConsultaEletrica[];
  selecionar: (
    disciplina: string,
    pergunta?: Pergunta,
    eletrica?: ConsultaEletrica,
  ) => void;
}) {
  const grupos = useMemo(() => {
    const d = new Map<string, Elemento[]>();
    for (const e of p.itens) {
      const nome = p.perfis.get(e)!.disciplina;
      if (!d.has(nome)) d.set(nome, []);
      d.get(nome)!.push(e);
    }
    return [...d]
      .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
      .map(([nome, itens]) => ({
        nome,
        perguntas: tipicas(itens),
        n: itens.length,
      }));
  }, [p.itens, p.perfis]);
  const [aberto, abrir] = useState("");
  return (
    <details className="perguntas-ifc">
      <summary>Consultas típicas por disciplina</summary>
      {grupos.map(({ nome, perguntas, n }) => (
        <div key={nome}>
          <button
            aria-expanded={aberto === nome}
            onClick={() => abrir(nome === aberto ? "" : nome)}
          >
            {nome}
            <small>
              {n} peças {aberto === nome ? "−" : "+"}
            </small>
          </button>
          {aberto === nome && (
            <div className="lista-perguntas">
              {nome === "Elétrica" &&
                p.eletricas.map((q) => (
                  <button
                    key={q}
                    onClick={() => p.selecionar(nome, undefined, q)}
                  >
                    {consultasEletricas[q]}
                  </button>
                ))}
              {perguntas.map((a) => (
                <button
                  key={a.classe + a.servico}
                  onClick={() => p.selecionar(nome, a)}
                >
                  {a.nome}
                  {a.nome.includes("m³") ? " · areia e cimento" : ""}
                </button>
              ))}
              <button onClick={() => p.selecionar(nome)}>
                Todos os elementos de {nome}
              </button>
            </div>
          )}
        </div>
      ))}
      <p className="legenda">
        Só aparecem perguntas com dados nesta revisão. Areia e cimento exigem os
        consumos do traço da obra. Armaduras exigem barras modeladas.
      </p>
    </details>
  );
}
export function RegraQuantidade({
  opcoes,
  valor,
  mudar,
}: {
  opcoes: Map<Servico, string>;
  valor: Servico;
  mudar: (s: Servico) => void;
}) {
  const [termo, buscar] = useState("");
  const grupos = new Map<string, [Servico, string][]>();
  for (const [s, n] of opcoes) {
    if (
      s !== valor &&
      termo &&
      !n.toLocaleLowerCase("pt-BR").includes(termo.toLocaleLowerCase("pt-BR"))
    )
      continue;
    const grupo = !s.startsWith("campo:")
      ? "Regras de obra"
      : n.includes("m²")
        ? "Áreas"
        : n.includes("m³")
          ? "Volumes"
          : /\bm\b/.test(n)
            ? "Comprimentos"
            : "Outras propriedades";
    if (!grupos.has(grupo)) grupos.set(grupo, []);
    grupos.get(grupo)!.push([s, n]);
  }
  return (
    <>
      {opcoes.size > 12 && (
        <input
          aria-label="Pesquisar regra"
          type="search"
          placeholder="Procurar uma medida…"
          value={termo}
          onChange={(e) => buscar(e.target.value)}
        />
      )}
      <select
        aria-label="Cálculo do quantitativo"
        value={valor}
        onChange={(e) => {
          mudar(e.target.value as Servico);
          buscar("");
        }}
      >
        {[...grupos].map(([g, op]) => (
          <optgroup key={g} label={g}>
            {op.map(([s, n]) => (
              <option key={s} value={s}>
                {n}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </>
  );
}

const mostrar = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export function EstimarInsumos(p: {
  total: number;
  area: boolean;
  parcial: boolean;
}) {
  const [espessura, definir] = useState(""),
    [areia, mudarAreia] = useState(""),
    [cimento, mudarCimento] = useState("");
  const ler = (s: string) => Number(s.replace(",", "."));
  const volume = p.area ? (p.total * ler(espessura)) / 100 : p.total;
  const r = insumos(volume, ler(areia), ler(cimento));
  return (
    <details className="insumos-ifc">
      <summary>Estimar areia e cimento</summary>
      <p>
        Use apenas peças da mesma mistura. Informe os consumos por m³ de
        argamassa ou concreto pronto conforme a composição da obra.
      </p>
      {p.area && (
        <label>
          Espessura por camada (cm)
          <input
            inputMode="decimal"
            value={espessura}
            onChange={(e) => definir(e.target.value)}
          />
        </label>
      )}
      <label>
        Areia (m³/m³)
        <input
          inputMode="decimal"
          value={areia}
          onChange={(e) => mudarAreia(e.target.value)}
        />
      </label>
      <label>
        Cimento (kg/m³)
        <input
          inputMode="decimal"
          value={cimento}
          onChange={(e) => mudarCimento(e.target.value)}
        />
      </label>
      {r ? (
        <p role="status">
          {p.parcial ? "Base parcial" : "Base"} · {mostrar(volume)} m³ ×
          consumos
          <br />
          <b>
            Areia: {mostrar(r.m3)} m³ · Cimento: {mostrar(r.kg)} kg
          </b>
          <br />
          Estimativa sem perdas adicionais. Não gera compras.
        </p>
      ) : (
        <p>Preencha todos os campos com valores positivos.</p>
      )}
    </details>
  );
}
