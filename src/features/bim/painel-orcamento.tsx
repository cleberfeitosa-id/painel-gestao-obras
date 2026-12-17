"use client";

import type { Retomada } from "@/features/bim/selecao-integrada";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Printer,
  Download,
  RefreshCw,
  Undo2,
  ArrowLeft,
  Search,
  Minimize2,
} from "lucide-react";
import { consultarOrcamentoIfc } from "@/app/(protegido)/obras/[id]/bim/orcamento/acoes";
import { normalizar, type Elemento } from "@/features/bim/quantitativos";
import {
  baixarMemorial,
  imprimirMemorial,
} from "@/features/bim/exportar-memorial";
import { GrupoOrcamento } from "@/features/bim/grupo-orcamento";
import { usePublicacaoIfc } from "@/features/bim/usar-publicacao-ifc";
import {
  agruparMemorial,
  aplicarRevisao,
  chaveRascunho,
  lerRascunho,
  prepararParcelas,
  referenciaLinha,
  type CatalogoIfc,
  type Escolhas,
  type FonteMemorial,
  type Parcela,
  type Situacao,
} from "@/features/bim/memorial-orcamento";

type Props = Omit<FonteMemorial, "recorte"> & {
  inicial?: string;
  tarefaCriada?: Retomada;
  escopo: string;
  itens: Elemento[];
  selecao: boolean;
  apontado?: Elemento;
  voltarAoGrupo: () => void;
  minimizar: () => void;
  cobertura: string;
  localizar: (itens: Elemento[]) => void;
  fechar: () => void;
};

export default function PainelOrcamento(props: Props) {
  const [id, escolher] = useState(props.inicial);
  const [consulta, atualizar] = useState(0);
  const [dados, receber] = useState<CatalogoIfc | { erro: string }>();
  const { obra, escopo } = props;
  const rolagem = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rolagem.current?.scrollTo(0, 0);
  }, [props.apontado]);
  useEffect(() => {
    let ativo = true;
    consultarOrcamentoIfc(obra.id, id)
      .then((r) => {
        if (ativo)
          receber(
            "erro" in r || r.usuario + ":" + obra.id === escopo
              ? r
              : { erro: "Sessão alterada. Reabra a obra." },
          );
      })
      .catch(() => {
        if (ativo) receber({ erro: "Falha na comunicação. Tente novamente." });
      });
    return () => {
      ativo = false;
    };
  }, [obra.id, escopo, id, consulta]);
  function carregar(novo?: string) {
    receber(undefined);
    escolher(novo);
    atualizar((n) => n + 1);
  }
  const catalogo = dados && "linhas" in dados ? dados : null;
  return (
    <aside aria-label="Orçamento IFC" className="consulta vidro orcamento-ifc">
      <header>
        {props.selecao && (
          <button aria-label="Voltar aos quantitativos" onClick={props.fechar}>
            <ArrowLeft />
          </button>
        )}
        <h2>Orçamento e memorial</h2>
        <button
          title="Ver modelo inteiro"
          aria-label="Recolher orçamento"
          onClick={props.minimizar}
        >
          <Minimize2 />
        </button>
        {catalogo && (
          <button
            aria-label="Atualizar orçamento"
            title="Atualizar orçamento"
            onClick={() => carregar(catalogo.atual.id)}
          >
            <RefreshCw />
          </button>
        )}
        <button aria-label="Fechar orçamento" onClick={props.fechar}>
          <X />
        </button>
      </header>
      {!dados && (
        <p role="status" className="rolagem">
          Consultando linhas e composições da obra…
        </p>
      )}
      {dados && "erro" in dados && (
        <div className="rolagem">
          <p role="alert">{dados.erro}</p>
          <button onClick={() => carregar()}>
            Consultar orçamentos da obra
          </button>
        </div>
      )}
      {catalogo && (
        <div className="rolagem" ref={rolagem}>
          <select
            aria-label="Orçamento da obra"
            value={catalogo.atual.id}
            onChange={(e) => carregar(e.target.value)}
          >
            {catalogo.lista.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome} · v{o.versao}
              </option>
            ))}
          </select>
          {catalogo.linhas.length ? (
            <Revisao
              {...props}
              catalogo={catalogo}
              key={chaveRascunho(props, catalogo)}
            />
          ) : (
            <p>Nenhuma linha analítica ativa neste orçamento.</p>
          )}
        </div>
      )}
    </aside>
  );
}

function recuperar(chave: string) {
  try {
    return { escolhas: lerRascunho(localStorage.getItem(chave)), aviso: "" };
  } catch {
    return {
      escolhas: new Map<string, string | null>(),
      aviso: "O rascunho local não pôde ser recuperado.",
    };
  }
}

function Revisao({ catalogo, ...props }: Props & { catalogo: CatalogoIfc }) {
  const { itens, servico, localizar, selecao } = props;
  const chave = chaveRascunho(props, catalogo);
  const bases = useMemo(
    () => prepararParcelas(itens, servico, catalogo),
    [itens, servico, catalogo],
  );
  const temTomadas = bases.some((b) => b.regra === "tomada");
  const [familia, filtrar] = useState(
    temTomadas && !selecao ? "Tomadas" : "Todas",
  );
  const [situacao, limitar] = useState<Situacao | "Todas">("Todas");
  const [busca, buscar] = useState("");
  const [limite, mostrar] = useState(12);
  const [estado, salvar] = useState(() => recuperar(chave));
  const equipe = usePublicacaoIfc(props, catalogo, estado.escolhas, gravar);
  const [porAmbiente, organizar] = useState(true);
  const [anterior, lembrar] = useState<Escolhas>();
  const [erro, avisar] = useState("");
  const parcelas = useMemo(
    () =>
      aplicarRevisao(bases, catalogo, estado.escolhas, equipe.dados?.registros),
    [bases, catalogo, estado.escolhas, equipe.dados],
  );
  const conjunto = useMemo(
    () =>
      parcelas.filter((p) =>
        props.apontado
          ? p.elemento === props.apontado
          : familia === "Todas" ||
            p.regra === (familia === "Tomadas" ? "tomada" : "codigo"),
      ),
    [parcelas, familia, props.apontado],
  );
  const contagens = { Sugerido: 0, Conferido: 0, Revisar: 0, Excluído: 0 };
  for (const p of conjunto) contagens[p.situacao]++;
  const grupos = useMemo(() => {
    if (props.apontado) return agruparMemorial(conjunto, porAmbiente);
    const termos = normalizar(busca).trim().split(/\s+/);
    return agruparMemorial(
      conjunto.filter((p) => {
        if (situacao !== "Todas" && p.situacao !== situacao) return false;
        if (!busca.trim()) return true;
        const i = p.linha ?? p.item;
        const texto = normalizar(
          [
            ...Object.values(p.identidade),
            p.ambiente,
            p.pavimento,
            p.vinculo?.tarefa,
            p.elemento.guid,
            p.justificativa,
            i && referenciaLinha(i),
            i?.descricao,
          ].join(" "),
        );
        return termos.every((t) => texto.includes(t));
      }),
      porAmbiente,
    );
  }, [busca, conjunto, situacao, props.apontado, porAmbiente]);
  const paraExportar = () =>
    porAmbiente ? grupos : agruparMemorial(grupos.flatMap((g) => g.parcelas));
  const locais = grupos
    .flatMap((g) => g.parcelas)
    .filter(
      (p) => !p.bloqueado && !p.vinculo && estado.escolhas.has(p.elemento.guid),
    );
  const n = grupos.reduce((s, g) => s + g.parcelas.length, 0);
  const fonte: FonteMemorial = {
    obra: props.obra,
    sha: props.sha,
    servico,
    modelo: props.modelo,
    recorte: [
      selecao ? "Seleção de " + itens.length + " peças" : "Modelo",
      props.apontado ? "Peça #" + props.apontado.exp : familia,
      props.apontado ? "" : situacao,
      props.apontado ? "" : busca,
      n + " peças",
    ]
      .filter(Boolean)
      .join(" · "),
  };

  function gravar(escolhas: Escolhas) {
    let aviso = "";
    try {
      if (escolhas.size)
        localStorage.setItem(chave, JSON.stringify([...escolhas]));
      else localStorage.removeItem(chave);
    } catch {
      aviso = "Sem armazenamento disponível. Exporte o CSV antes de sair.";
    }
    salvar({ escolhas, aviso });
  }
  function decidir(lista: Parcela[], id: string | null | undefined) {
    if (equipe.dados) {
      void equipe.decidir(lista, id);
      return;
    }
    if (!equipe.local) return;
    const proxima = new Map(estado.escolhas);
    for (const p of lista) {
      if (p.bloqueado) continue;
      if (id === undefined) proxima.delete(p.elemento.guid);
      else proxima.set(p.elemento.guid, id);
    }
    lembrar(estado.escolhas);
    gravar(proxima);
  }
  if (!equipe.dados && !equipe.local)
    return (
      <p className="nota-orc" role="status">
        {equipe.erro || "Lendo decisões da equipe…"}
      </p>
    );
  if (
    equipe.dados &&
    !equipe.dados.financeiro &&
    catalogo.linhas.some((i) => i.preco !== null)
  )
    return (
      <p role="alert">Seu acesso financeiro mudou. Atualize o orçamento.</p>
    );
  return (
    <>
      {props.apontado ? (
        <button onClick={props.voltarAoGrupo}>
          <ArrowLeft /> Voltar ao conjunto
        </button>
      ) : (
        <div className="linha recorte-orc">
          <b>
            {selecao ? "Seleção" : "Modelo"} · {itens.length} peças
          </b>
          <select
            aria-label="Família IFC"
            value={familia}
            onChange={(e) => {
              filtrar(e.target.value);
              limitar("Todas");
              buscar("");
              mostrar(12);
            }}
          >
            {temTomadas && <option>Tomadas</option>}
            {bases.some((p) => p.regra === "codigo") && (
              <option value="codigo">Com código</option>
            )}
            <option value="Todas">Todas as peças</option>
          </select>
        </div>
      )}
      {!props.apontado && (
        <>
          <div className="resumo-orc">
            {(
              ["Todas", "Sugerido", "Conferido", "Revisar", "Excluído"] as const
            ).map((s) => (
              <button
                key={s}
                aria-pressed={situacao === s}
                onClick={() => {
                  limitar(s);
                  mostrar(12);
                }}
              >
                <b>{s === "Todas" ? conjunto.length : contagens[s]}</b>
                {s}
              </button>
            ))}
          </div>
          <label className="busca">
            <Search />
            <input
              type="search"
              aria-label="Pesquisar peças e serviços"
              value={busca}
              onChange={(e) => {
                buscar(e.target.value);
                mostrar(12);
              }}
              placeholder="Ambiente, tarefa, peça ou serviço"
            />
          </label>
        </>
      )}
      <select
        aria-label="Organização da conferência"
        value={porAmbiente ? "ambiente" : "linha"}
        onChange={(e) => organizar(e.target.value === "ambiente")}
      >
        <option value="ambiente">Por ambiente e serviço</option>
        <option value="linha">Por serviço em todos os ambientes</option>
      </select>
      {equipe.dados ? (
        <div className="nota-orc">
          <b>Compartilhado com a equipe.</b> Conferir, corrigir e excluir salva
          na obra. Só tarefas concluídas sem reprovação projetam avanço. Sem
          lançamento de medição.
          {!!locais.length && (
            <button
              disabled={equipe.gravando}
              onClick={() => equipe.compartilhar(locais)}
            >
              Compartilhar {locais.length} decisões locais do filtro
            </button>
          )}
        </div>
      ) : (
        <p className="nota-orc">
          {equipe.erro
            ? equipe.erro + " Somente rascunho local."
            : "Lendo decisões da equipe…"}
        </p>
      )}
      <div role="status" aria-live="polite">
        {equipe.mensagem}
      </div>
      <div className="linha exportar-orc">
        <b>Memorial · {n}</b>
        <button
          aria-label="Desfazer última revisão"
          title="Desfazer última revisão"
          disabled={
            equipe.gravando || (equipe.dados ? !equipe.desfazer : !anterior)
          }
          onClick={() => {
            if (equipe.dados && equipe.desfazer) {
              void equipe.desfazer();
              return;
            }
            if (anterior) gravar(anterior);
            lembrar(undefined);
          }}
        >
          <Undo2 />
        </button>
        <button
          disabled={!n || equipe.gravando}
          onClick={() => baixarMemorial(fonte, catalogo, paraExportar())}
        >
          <Download />
          CSV
        </button>
        <button
          disabled={!n || equipe.gravando}
          onClick={() =>
            avisar(
              imprimirMemorial(fonte, catalogo, paraExportar())
                ? ""
                : "Autorize a janela de impressão.",
            )
          }
        >
          <Printer />
          Imprimir
        </button>
      </div>
      {(erro || estado.aviso) && <p role="alert">{erro || estado.aviso}</p>}
      {props.cobertura && <p role="status">{props.cobertura}</p>}
      {!n && (
        <p>Nenhuma peça neste filtro. Selecione Todas ou ajuste a busca.</p>
      )}
      <fieldset
        className="grupos-ifc"
        disabled={equipe.gravando || (!equipe.dados && !equipe.erro)}
      >
        {grupos.slice(0, limite).map((g) => (
          <GrupoOrcamento
            key={JSON.stringify([
              g.chave,
              familia,
              situacao,
              busca,
              props.apontado?.exp,
            ])}
            grupo={g}
            aprovacao={
              equipe.dados
                ? {
                    obra: props.obra.id,
                    orcamento: catalogo.atual.id,
                    versao: catalogo.atual.versao,
                    usuario: catalogo.usuario,
                    revisao: catalogo.revisao,
                    sha: props.sha,
                    servico,
                    financeiro: equipe.dados.financeiro,
                    erro: equipe.dados.erroQuantitativos,
                    tarefa: props.tarefaCriada,
                    atualizar: async () => {
                      equipe.avisarOutrasAbas();
                      await equipe.atualizar();
                    },
                  }
                : undefined
            }
            tarefas={equipe.dados?.tarefas}
            atribuir={equipe.atribuir}
            expandido={n === 1}
            linhas={catalogo.linhas}
            localizar={localizar}
            decidir={decidir}
          />
        ))}
      </fieldset>
      {limite < grupos.length && (
        <button onClick={() => mostrar(limite + 12)}>Ver mais linhas</button>
      )}
    </>
  );
}
