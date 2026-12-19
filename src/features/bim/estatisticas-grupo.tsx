import { rede } from "./rede-elemento";
import { useMemo, useState, useRef } from "react";
import { BotaoIsolar, type ControleGrupo } from "@/features/bim/acoes-grupo";
import { EscolhaMedida } from "./escolha-medida";
import { num } from "./explorador-ifc";
import { Tags, ChevronDown } from "lucide-react";
import {
  aditiva,
  distribuicaoIfc,
  itensDistribuicao,
  medidaIfc,
  medidasOrdenadas,
  nomeMedida,
  type AgrupamentoIfc,
} from "@/features/bim/estatisticas-ifc";
import type { Servico } from "@/features/bim/execucao";
import type { Campo, Elemento } from "@/features/bim/quantitativos";

export type ControleEtiquetas = {
  ativas: boolean;
  medida?: Servico;
  exibir: (itens: Elemento[], ativar: boolean, medida?: Servico) => void;
};
export function EstatisticasGrupo({
  itens,
  catalogo,
  escopo,
  etiquetas,
  controle,
  usarMedida,
  regra,
}: {
  itens: Elemento[];
  catalogo: ReadonlyMap<Servico, Campo>;
  escopo?: string;
  etiquetas?: ControleEtiquetas;
  controle: ControleGrupo;
  usarMedida?: (s: Servico) => void;
  regra: Servico;
}) {
  const [seletor, mostrarSeletor] = useState(false);
  const [escolha, escolher] = useState<Servico>();
  const botao = useRef<HTMLButtonElement>(null);
  const canos = itens.some((e) => rede(e).dns.length > 0);
  const barras = itens.some((e) => e.classe === "IfcReinforcingBar");
  const [distribuicao, agrupar] = useState<AgrupamentoIfc>();
  const grupo =
    ((!canos && distribuicao === "dn") || (!barras && distribuicao === "bitola")
      ? "tipo"
      : distribuicao) ??
    (barras
      ? "bitola"
      : canos && itens.every((e) => e.classe === "IfcPipeSegment")
        ? "dn"
        : "tipo");
  const [ativo, ativar] = useState("");
  const [limite, expandir] = useState(5);
  const manter = etiquetas?.medida ?? escolha;
  const medidas = useMemo(
    () =>
      medidasOrdenadas(itens, manter, catalogo).sort(
        ([, a], [, b]) =>
          b.medidos - a.medidos ||
          Number(aditiva(b.campo)) - Number(aditiva(a.campo)),
      ),
    [itens, manter, catalogo],
  );
  const n = itens.length;
  const preferida = manter ?? regra;
  const atual = medidas.find(([id]) => id === preferida) ?? medidas[0];
  const d = atual?.[1];
  const u = d?.campo.unidade;
  const somar = d && aditiva(d.campo);
  const somavel = somar ? atual[0] : undefined;
  const grupos = useMemo(
    () => distribuicaoIfc(itens, grupo, somavel, controle.isoladasNaVista),
    [itens, grupo, somavel, controle.isoladasNaVista],
  );
  const ativas = !!etiquetas?.ativas;
  if (!n) return null;
  return (
    <section className="estatisticas-ifc" aria-label="Estatísticas do conjunto">
      <header>
        <div>
          <b>Dados do IFC</b>
          {escopo && (
            <small>
              {escopo} · {num(n)} {n === 1 ? "peça" : "peças"}
            </small>
          )}
        </div>
        {etiquetas && (
          <button
            type="button"
            aria-pressed={ativas}
            onClick={() => etiquetas.exibir(itens, !ativas, atual?.[0])}
          >
            <Tags size={15} /> Etiquetas
          </button>
        )}
      </header>
      {ativas && (
        <p>Até 10 etiquetas visíveis por vez. Aproxime para ler as demais.</p>
      )}
      {atual && (
        <>
          <button
            className="ex-linha"
            data-acao="propriedade"
            ref={botao}
            aria-expanded={seletor}
            onClick={() => mostrarSeletor(!seletor)}
          >
            <span>
              {nomeMedida(atual[1].campo)} · {u}
              <small>{atual[1].campo.conjunto}</small>
            </span>
            <ChevronDown aria-hidden />
          </button>
          {seletor && (
            <div
              onKeyDown={(e) => {
                if (
                  e.key === "Escape" &&
                  !(e.target instanceof HTMLInputElement && e.target.value)
                ) {
                  e.stopPropagation();
                  e.preventDefault();
                  mostrarSeletor(false);
                  botao.current?.focus();
                }
              }}
            >
              <EscolhaMedida
                itens={itens}
                atual={atual[0]}
                catalogo={catalogo}
                escolher={(id) => {
                  escolher(id);
                  if (ativas) etiquetas?.exibir(itens, true, id);
                  mostrarSeletor(false);
                  botao.current?.focus();
                }}
              />
            </div>
          )}
          {!seletor && d && (
            <>
              <div className="numeros-ifc" aria-live="polite">
                {somar && (
                  <div>
                    {d.medidos < n ? "Soma parcial" : "Total"}
                    <b>{d.medidos ? medidaIfc(d.total, u) : "—"}</b>
                  </div>
                )}
                <div>
                  Média
                  <b>{d.medidos ? medidaIfc(d.total / d.medidos, u) : "—"}</b>
                </div>
                <div>
                  Mínimo
                  <b>{d.minimo === undefined ? "—" : medidaIfc(d.minimo, u)}</b>
                </div>
                <div>
                  Máximo
                  <b>{d.maximo === undefined ? "—" : medidaIfc(d.maximo, u)}</b>
                </div>
              </div>
              <p>
                {num(d.medidos)} de {num(n)} com medida única
                {d.repetidos > 0
                  ? ` · ${num(d.repetidos)} com campo repetido`
                  : ""}
                {n - d.medidos - d.repetidos > 0
                  ? ` · ${num(n - d.medidos - d.repetidos)} sem medida`
                  : ""}
              </p>
              {somavel &&
                d.medidos > 0 &&
                usarMedida &&
                (somavel !== regra || !etiquetas) && (
                  <button className="texto" onClick={() => usarMedida(somavel)}>
                    Usar {nomeMedida(d.campo).toLocaleLowerCase("pt-BR")} em
                    Quantitativos
                  </button>
                )}
              <details>
                <summary>Fonte e cálculo</summary>
                <p>
                  {d.campo.conjunto} › {d.campo.nome} ({u}).{" "}
                  {somar
                    ? "Somamos os valores únicos por peça. "
                    : "Não somamos esta dimensão. "}
                  A média divide a soma pela quantidade de peças com medida
                  única. Campos ausentes ou repetidos não entram como zero. A
                  análise não muda a regra do orçamento.
                </p>
              </details>
            </>
          )}
        </>
      )}
      {!atual && (
        <p>
          Sem medidas numéricas com unidade reconhecida. Veja a distribuição das
          peças abaixo.
        </p>
      )}
      {(!seletor || !atual) && (
        <>
          {" "}
          <div className="agrupar-ifc">
            <b>Distribuição</b>
            <select
              aria-label="Distribuição das peças"
              value={grupo}
              onChange={(e) => {
                agrupar(e.target.value as AgrupamentoIfc);
                expandir(5);
                ativar("");
              }}
            >
              <option value="tipo">Por tipo</option>
              {canos && <option value="dn">Por combinação de DN</option>}
              {barras && <option value="bitola">Por bitola e aço</option>}
              <option value="material">Por material</option>
              <option value="pavimento">Por pavimento</option>
              <option value="classe">Por classe IFC</option>
            </select>
          </div>
          {grupos
            .slice(0, limite)
            .map(([nome, { quantidade, soma, medidos, isoladas }]) => (
              <div key={nome}>
                <button
                  className="ex-linha"
                  aria-expanded={ativo === nome}
                  onClick={() => ativar(ativo === nome ? "" : nome)}
                >
                  <span>
                    {nome}
                    <small>
                      {quantidade.toLocaleString("pt-BR")}{" "}
                      {quantidade === 1 ? "peça" : "peças"}
                      {medidos > 0 &&
                        ` · ${medidaIfc(soma, u)}${medidos < quantidade ? " (parcial)" : ""}`}
                      {isoladas ? ` · ${isoladas} no isolamento` : ""}
                    </small>
                  </span>
                  <ChevronDown aria-hidden />
                </button>
                {ativo === nome && (
                  <div className="qt-acoes">
                    <button
                      className="ex-link"
                      onClick={() =>
                        controle.destacar(itensDistribuicao(itens, grupo, nome))
                      }
                    >
                      Destacar grupo
                    </button>
                    <BotaoIsolar
                      nome={nome}
                      ativo={
                        isoladas === quantidade &&
                        quantidade === controle.isoladasNaVista.size
                      }
                      sair={controle.sair}
                      isolar={() =>
                        controle.isolar(itensDistribuicao(itens, grupo, nome))
                      }
                    />
                  </div>
                )}
              </div>
            ))}
          {grupo === "material" && (
            <p>
              Uma peça pode ter mais de um material. Cada um conta uma vez por
              peça.
            </p>
          )}
          {grupos.length > limite && (
            <button className="texto" onClick={() => expandir(limite + 15)}>
              Ver mais grupos ({grupos.length - limite})
            </button>
          )}
        </>
      )}{" "}
    </section>
  );
}
