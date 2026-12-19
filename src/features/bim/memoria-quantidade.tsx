import { useState } from "react";
import { previsto, type Servico, type resumo } from "@/features/bim/execucao";
import type { Campo, Elemento } from "@/features/bim/quantitativos";

const numero = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 6 });

function parcela(e: Elemento, regra: Servico) {
  const q = previsto(e, regra);
  if (regra === "reboco") {
    if (!e.faces) return "Sem camada de reboco";
    if (q === undefined) return "Sem área de parede";
    const fonte =
      e.fonte === "Cotas"
        ? "Cotas › Área"
        : "Qto_WallBaseQuantities › NetSideArea";
    return `${fonte}: ${numero(e.area!)} m² × ${e.faces} = ${numero(q)} m²`;
  }
  if (regra === "caixa42")
    return e.caixas.length
      ? `${e.caixas.map((c) => `${c.nome}: ${c.valor}`).join(" + ")} = ${q} un.`
      : "Sem caixas associadas";
  if (q === undefined) return "Propriedade ausente ou repetida";
  return numero(q);
}

export function MemoriaQuantidade({
  itens,
  regra,
  campo,
  unidade,
  escopo,
  total,
  valores,
  fonte,
  simulacao = false,
  detalhada = false,
}: {
  itens: Elemento[];
  regra: Servico;
  campo?: Campo;
  unidade: string;
  escopo: string;
  total: ReturnType<typeof resumo>;
  valores: ReadonlyMap<string, number>;
  fonte: string;
  simulacao?: boolean;
  detalhada?: boolean;
}) {
  const [aberta, abrir] = useState(detalhada);
  const [limite, limitar] = useState(12);
  const formula =
    regra === "elemento"
      ? `${numero(itens.length)} × 1 ${unidade} por peça`
      : regra === "reboco"
        ? "Soma de área da parede × camadas de reboco"
        : regra === "caixa42"
          ? "Soma das caixas 4×2 em Itens associados"
          : `Soma de ${campo?.nome} (${unidade}) · ${campo?.conjunto}`;
  const titulo = simulacao ? "Simulado" : "Executado";
  return (
    <section className="memoria-quantidade" aria-label="Memória de cálculo">
      <b>
        {escopo} · {formula}
      </b>
      <span>
        {numero(total.medidos)} de {numero(itens.length)} com medida ·{" "}
        {numero(total.informados)} com{" "}
        {simulacao ? "registro local" : "execução informada"}
      </span>
      <details open={aberta} onToggle={(e) => abrir(e.currentTarget.open)}>
        <summary>Como chegamos aos totais?</summary>
        <p>
          <b>Projeto.</b>{" "}
          {regra === "elemento"
            ? "Cada ocorrência no conjunto conta uma vez."
            : regra === "caixa42"
              ? "Somamos os valores inteiros positivos das propriedades de caixa 4×2, não o número de dispositivos."
              : regra === "reboco"
                ? "Estimativa por parede: usamos NetSideArea ou, na ausência, Cotas › Área. Confira vãos e faces no projeto."
                : "Só entra uma medida por peça com essa propriedade, conjunto e unidade. Campos repetidos ou ausentes não entram na soma."}{" "}
          Ocultar ou isolar na cena não altera o inventário.
        </p>
        <p>
          <b>{titulo}.</b>{" "}
          {simulacao
            ? "Somente registros aprovados no JSON local. Não se somam às tarefas da obra."
            : `Somamos as quantidades vinculadas à peça, na mesma unidade. ${fonte}`}{" "}
          Sem dados não equivale a zero.
        </p>
        {aberta &&
          itens.slice(0, limite).map((e) => {
            const v = valores.get(`${regra}/${e.guid}`);
            return (
              <div key={e.exp}>
                <b>
                  #{e.exp} · {e.nome}
                </b>
                <span>
                  Projeto: {parcela(e, regra)}
                  {(regra === "elemento" || regra.startsWith("campo:")) &&
                  previsto(e, regra) !== undefined
                    ? ` ${unidade}`
                    : ""}
                </span>
                <span>
                  {titulo}:{" "}
                  {v === undefined ? "sem dados" : `${numero(v)} ${unidade}`}
                </span>
              </div>
            );
          })}
        {limite < itens.length && (
          <button
            type="button"
            className="texto"
            onClick={() => limitar(limite + 25)}
          >
            Ver mais parcelas
          </button>
        )}
      </details>
    </section>
  );
}
