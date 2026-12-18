import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useCatalogoIfc } from "@/features/bim/usar-catalogo-ifc";
import { useVinculosIfc } from "@/features/bim/usar-vinculos-ifc";
import { situacaoVinculo } from "@/features/bim/avanco-ifc";
import { normalizar, type Elemento } from "@/features/bim/quantitativos";
import type { Servico } from "@/features/bim/execucao";
import { medidaIfc as fmt } from "@/features/bim/estatisticas-ifc";
import { unidadeOrcamento } from "@/features/bim/correspondencia-orcamento";
import {
  compativel,
  moeda,
  numero,
  referenciaLinha,
  type CatalogoIfc,
  type LinhaOrcamentoIfc,
} from "@/features/bim/memorial-orcamento";
import {
  dimensionarRecursos,
  organizarConcretagem,
  planejarFrente,
} from "@/features/bim/frente-servico";

type Base = {
  obra: string;
  sha: string;
  itens: Elemento[];
  regra: Servico;
  unidade: string;
  escopo: string;
};
type Props = Base & {
  sessao: string;
  orcamento?: string;
  escolher: (id?: string) => void;
};

export function PainelFrente(props: Props) {
  const [aberto, abrir] = useState(false);
  return (
    <details
      className="frente-ifc"
      onToggle={(e) => abrir(e.currentTarget.open)}
    >
      <summary>Planejar frente de serviço</summary>
      {aberto && <Orcamentos {...props} />}
    </details>
  );
}

function Orcamentos(props: Props) {
  const { dados, recarregar } = useCatalogoIfc(
    props.obra,
    props.sessao,
    props.orcamento,
  );
  if (!dados) return <p role="status">Consultando o orçamento da obra…</p>;
  if ("erro" in dados)
    return (
      <>
        <p role="alert">{dados.erro}</p>
        <button
          onClick={() => {
            props.escolher(undefined);
            recarregar();
          }}
        >
          Consultar novamente
        </button>
      </>
    );
  return (
    <>
      <p>
        Simulação · {props.escopo} · {props.itens.length} peças. Não grava
        vínculos, compras ou medições.
      </p>
      <div className="linha-frente">
        <select
          aria-label="Orçamento da frente"
          value={dados.atual.id}
          onChange={(e) => props.escolher(e.target.value)}
        >
          {dados.lista.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome} · v{o.versao}
            </option>
          ))}
        </select>
        <button
          aria-label="Atualizar frente"
          title="Atualizar orçamento e vínculos"
          onClick={recarregar}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <Servicos
        {...props}
        unidade={unidadeOrcamento(props.unidade)}
        catalogo={dados}
        key={JSON.stringify([dados.revisao, props.regra])}
      />
    </>
  );
}

function Servicos(p: Base & { catalogo: CatalogoIfc }) {
  const [termo, buscar] = useState("");
  const [id, escolher] = useState("");
  const [limite, expandir] = useState(60);
  const palavras = normalizar(termo).trim().split(/\s+/);
  const linhas = p.catalogo.linhas.filter(
    (l) =>
      compativel(l, p.unidade) &&
      palavras.every((t) =>
        normalizar(
          [referenciaLinha(l), l.descricao, l.composicao].join(" "),
        ).includes(t),
      ),
  );
  const linha = linhas.find((l) => l.id === id);
  return (
    <>
      <label>
        Serviço orçado · {p.unidade}
        <input
          type="search"
          placeholder="Código, grupo ou serviço"
          value={termo}
          onChange={(e) => {
            expandir(60);
            buscar(e.target.value);
            escolher("");
          }}
        />
      </label>
      {linhas.length ? (
        <>
          <select
            aria-label="Serviço para simular"
            value={id}
            onChange={(e) => escolher(e.target.value)}
          >
            <option value="">
              Escolha o serviço · {linhas.length} compatíveis
            </option>
            {linhas.slice(0, limite).map((l) => (
              <option key={l.id} value={l.id}>
                {referenciaLinha(l)} · {l.descricao || l.composicao}
              </option>
            ))}
          </select>
          {linhas.length > limite && (
            <button className="texto" onClick={() => expandir((n) => n + 60)}>
              Ver mais serviços ({linhas.length - limite})
            </button>
          )}
        </>
      ) : (
        <p role="status">
          Nenhuma linha com composição vigente em {p.unidade}. Confira a regra
          de quantidade, a busca e os vínculos do orçamento.
        </p>
      )}
      {!linha && (
        <p>
          Escolha a regra de quantidade correspondente ao serviço. Por exemplo,
          volume líquido para concretagem em m³. Unidade igual não garante que
          seja o mesmo serviço.
        </p>
      )}
      {linha && <Resultado {...p} linha={linha} key={linha.id} />}
    </>
  );
}

function Resultado({
  obra,
  sha,
  itens,
  regra,
  unidade,
  catalogo,
  linha,
}: Base & { catalogo: CatalogoIfc; linha: LinhaOrcamentoIfc }) {
  const [saldo, usarSaldo] = useState(false);
  const filtro = {
    obra,
    sha,
    servico: regra,
    orcamento: catalogo.atual.id,
    versao: catalogo.atual.versao,
  };
  const equipe = useVinculosIfc({
    ...filtro,
    usuario: catalogo.usuario,
    somenteParcelas: true,
  });
  if (equipe.erro)
    return (
      <>
        <p role="alert">
          {equipe.erro} Não foi possível conferir as parcelas desta frente.
        </p>
        <button onClick={equipe.atualizar}>Tentar novamente</button>
      </>
    );
  if (!equipe.dados) return <p role="status">Conferindo tarefas e parcelas…</p>;
  const f = planejarFrente(
    itens,
    linha,
    { ...filtro, unidade, financeiro: equipe.dados.financeiro },
    equipe.dados.registros,
  );
  if (!f)
    return <p role="alert">Confira a unidade e a versão da composição.</p>;
  const q = (n: number) => fmt(n, unidade);
  const base = saldo && f.aprovadas ? f.semAprovacao : f.total;
  return (
    <>
      <b>{linha.descricao || referenciaLinha(linha)}</b>
      <p>
        Composição · {linha.composicao} · {q(linha.quantidade)} no orçamento
        completo
      </p>
      <div className="grade-frente" aria-live="polite">
        <span>
          Previsto<b>{f.medidas ? q(f.total) : "—"}</b>
        </span>
        <span>
          Aprovado
          <b>{f.executado === undefined ? "Sem dados" : q(f.executado)}</b>
        </span>
        <span>
          Sem aprovação<b>{f.medidas ? q(f.semAprovacao) : "—"}</b>
        </span>
        {f.custo !== undefined && (
          <span>
            Custo previsto<b>{moeda(f.custo)}</b>
          </span>
        )}
      </div>
      <p>
        {f.medidas} de {itens.length} na base · {f.vinculadas} com vínculo
        conferido · {f.medidas - f.vinculadas} simuladas sem vínculo.
      </p>
      {f.medidas < itens.length && (
        <p className="alerta">
          Fora da base: {f.fora.invalidas} sem medida positiva ou identidade
          única, {f.fora.excluidas} excluídas, {f.fora.outras} em outra linha e{" "}
          {f.fora.divergentes} com vínculo divergente.
        </p>
      )}
      {f.total > linha.quantidade + 1e-9 && (
        <p className="alerta">
          Esta frente supera a quantidade orçada da linha.
        </p>
      )}
      <details>
        <summary>Tarefas e memória · {f.tarefas.length}</summary>
        <p>
          Somamos a regra por peça válida. Só descontamos tarefas concluídas e
          aprovadas com parcela vigente nesta linha, regra e revisão IFC (
          {sha.slice(0, 8)}). Sem aprovação = previsto menos o aprovado
          registrado, não comprova falta de execução.
        </p>
        {f.custo !== undefined && (
          <p>
            {q(f.total)} × {moeda(f.preco!)} por {unidade} = {moeda(f.custo)}. O
            preço do orçamento já inclui os recursos.
          </p>
        )}
        {f.tarefas.length === 0 && (
          <p>
            Sem tarefa vinculada a essas parcelas. Localização espacial,
            sozinha, não confirma produção.
          </p>
        )}
        {f.tarefas.map(({ vinculo: v, quantidade, pecas }) => (
          <a
            key={v.tarefa_id}
            href={"/tarefas/" + v.tarefa_id}
            target="_blank"
            rel="noreferrer"
          >
            {v.tarefa || "Ver tarefa"} · {pecas} peças · {q(quantidade)}
            <small>{situacaoVinculo(v)}</small>
          </a>
        ))}
      </details>
      {f.medidas > 0 && (
        <>
          {f.aprovadas > 0 && (
            <label>
              Dimensionar recursos para
              <select
                value={saldo ? "saldo" : "total"}
                onChange={(e) => usarSaldo(e.target.value === "saldo")}
              >
                <option value="total">Frente inteira · {q(f.total)}</option>
                <option value="saldo">
                  Saldo sem aprovação · {q(f.semAprovacao)}
                </option>
              </select>
            </label>
          )}
          {base > 0 ? (
            <Recursos quantidade={base} linha={linha} unidade={unidade} />
          ) : (
            <p>Não há saldo sem aprovação nesta frente.</p>
          )}
        </>
      )}
    </>
  );
}

function Recursos({
  quantidade,
  linha,
  unidade,
}: {
  quantidade: number;
  linha: LinhaOrcamentoIfc;
  unidade: string;
}) {
  const { recursos, invalidos, trabalho, incompleta } = dimensionarRecursos(
    quantidade,
    linha,
  );
  const volumes = recursos
    .filter((r) => r.unidade === "m³" && r.necessidade > 0)
    .map((r) => ({ nome: r.nome, volume: r.necessidade }));
  if (unidade === "m³")
    volumes.unshift({ nome: "Volume do serviço", volume: quantidade });
  return (
    <>
      <details open>
        <summary>Insumos e recursos · {fmt(quantidade, unidade)}</summary>
        <p>
          Base × coeficiente cadastrado por {unidade}. Apenas componentes
          diretos, sem abrir composições auxiliares ou descontar estoque.
        </p>
        {recursos.map((r, i) => (
          <div key={i} className="linha-frente">
            <span>
              {r.nome} {r.auxiliar && "· auxiliar"}
              <small>
                {fmt(quantidade)} × {numero(r.quantidade)} {r.unidade}/{unidade}
              </small>
            </span>
            <b>{fmt(r.necessidade, r.unidade)}</b>
          </div>
        ))}
        {!recursos.length && <p>Sem coeficientes disponíveis.</p>}
        {invalidos > 0 && (
          <p className="alerta">
            {invalidos} coeficientes inválidos fora da estimativa.
          </p>
        )}
      </details>
      {trabalho ? (
        <details>
          <summary>
            Produtividade · {fmt(trabalho.rendimento, unidade + "/Hh")}
          </summary>
          <p>
            {fmt(quantidade, unidade)} × {numero(trabalho.coeficiente)} Hh/
            {unidade} = {fmt(trabalho.horas, "Hh")}. Rendimento teórico = 1 ÷
            soma dos coeficientes diretos de mão de obra em horas. Não é a
            duração da equipe.
          </p>
        </details>
      ) : (
        <p>
          Produtividade indisponível:{" "}
          {incompleta
            ? "mão de obra com unidades incompatíveis ou coeficientes inválidos."
            : "sem coeficiente direto de mão de obra em horas."}
        </p>
      )}
      {!!volumes.length && <Concretagem volumes={volumes} />}
    </>
  );
}

function Concretagem({
  volumes,
}: {
  volumes: { nome: string; volume: number }[];
}) {
  const viagens = (n: number) => (n === 1 ? "1 viagem" : `${n} viagens`);
  const [fonte, escolher] = useState("");
  const [capacidade, definir] = useState("");
  const [lote, limitar] = useState("");
  const ler = (v: string) =>
    /^\d+(?:[.,]\d+)?$/.test(v.trim())
      ? Number(v.trim().replace(",", "."))
      : NaN;
  const opcoes = volumes.map((v, i) => ({
    ...v,
    id: JSON.stringify([i, v.nome]),
  }));
  const atual = opcoes.find((v) => v.id === fonte);
  const plano =
    atual &&
    organizarConcretagem(
      atual.volume,
      ler(capacidade),
      lote.trim() ? ler(lote) : undefined,
    );
  return (
    <details>
      <summary>Concretagem e betoneiras</summary>
      <label>
        Qual volume representa o concreto?
        <select value={fonte} onChange={(e) => escolher(e.target.value)}>
          <option value="">Escolha uma única fonte</option>
          {opcoes.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nome} · {fmt(v.volume, "m³")}
            </option>
          ))}
        </select>
      </label>
      {atual && (
        <>
          <label>
            Capacidade útil por viagem (m³)
            <input
              inputMode="decimal"
              value={capacidade}
              onChange={(e) => definir(e.target.value)}
            />
          </label>
          <label>
            Limite por concretagem (m³)
            <input
              placeholder="Uma única concretagem"
              inputMode="decimal"
              value={lote}
              onChange={(e) => limitar(e.target.value)}
            />
          </label>
          {plano ? (
            <div role="status">
              <b>
                {fmt(atual.volume, "m³")} ·{" "}
                {plano.etapas === 1
                  ? "1 concretagem"
                  : `${plano.etapas} concretagens`}{" "}
                · {viagens(plano.viagens)}
              </b>
              {plano.etapas > 1 && (
                <p>
                  {plano.etapas - 1} × {fmt(plano.lote, "m³")} ·{" "}
                  {viagens(plano.porEtapa)} por etapa.
                </p>
              )}
              <p>
                {plano.etapas > 1 ? "Última etapa" : "Etapa única"} ·{" "}
                {fmt(plano.ultima, "m³")} · {viagens(plano.finais)}.
              </p>
              <p>
                Volume de cada etapa ÷ capacidade, arredondado para cima. Sem
                perdas adicionais. Viagens não representam veículos distintos.
              </p>
            </div>
          ) : (
            <p>
              Informe a capacidade e, se necessário, um limite positivo por
              etapa.
            </p>
          )}
        </>
      )}
    </details>
  );
}
