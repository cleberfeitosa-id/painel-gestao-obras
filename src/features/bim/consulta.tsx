import {
  AcoesGrupo,
  BotaoIsolar,
  type ControleGrupo,
} from "@/features/bim/acoes-grupo";
import {
  EstatisticasGrupo,
  type ControleEtiquetas,
} from "@/features/bim/estatisticas-grupo";
import { MemoriaQuantidade } from "@/features/bim/memoria-quantidade";
import {
  PainelQuantidades,
  type Levantamento,
} from "@/features/bim/painel-quantidades";
import {
  cargas,
  chave,
  type Revisao,
  type Ajuste,
} from "@/features/bim/cargas";
import { Composicao } from "@/features/bim/composicao";
import { producaoIfc } from "@/app/(protegido)/obras/[id]/bim/acoes";
import { useState, useMemo, useEffect } from "react";
import {
  ChevronRight,
  X,
  Search,
  ArrowLeft,
  Download,
  Upload,
  Focus,
  EyeOff,
  ScanLine,
} from "lucide-react";
import { normalizar, type Elemento } from "@/features/bim/quantitativos";
import {
  conferirExecucao,
  medidas,
  previsto,
  chaveCampo,
  resumo,
  type Servico,
} from "@/features/bim/execucao";

import { grupoArmadura } from "@/features/bim/tipicas";
import { PerguntasObra, EstimarInsumos } from "@/features/bim/perguntas-obra";
import {
  perfil,
  linhasEletricas,
  recortar,
  consultasEletricas,
  type ConsultaEletrica,
} from "@/features/bim/eletrica";
import { PainelEletrico, DadosEletricos } from "@/features/bim/painel-eletrico";
import type { Camada } from "@/features/bim/camada-eletrica";
import { Catalogo } from "@/features/bim/catalogo";
const numero = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const nomes: Record<string, string> = {
  IfcWall: "Paredes",
  IfcWallStandardCase: "Paredes padrão",
  IfcSlab: "Lajes",
  IfcBeam: "Vigas",
  IfcJunctionBox: "Caixas de ligação",
  IfcColumn: "Pilares",
  IfcCableCarrierSegment: "Eletrodutos e calhas",
  IfcLightFixture: "Luminárias",
  IfcFurniture: "Mobiliário",
  IfcDoor: "Portas",
  IfcWindow: "Janelas",
  IfcBuildingElementProxy: "Componentes genéricos",
  IfcPlate: "Placas",
  IfcOpeningElement: "Aberturas",
};
const classe = (nome: string) =>
  nomes[nome] ?? nome.replace(/^Ifc/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
function grupo(e: Elemento, s: Servico) {
  if (s === "caixa42") return e.caixas.map((c) => c.nome).join(" · ");
  if (s === "reboco")
    return (
      e.materiais.filter((m) => /reboco/i.test(m))[0] +
      " · " +
      e.faces +
      (e.faces === 1 ? " camada" : " camadas")
    );
  return classe(e.classe);
}
function baixar(itens: Elemento[], servico: Servico, sha256: string) {
  const registros = itens
    .filter(
      (e) =>
        !e.colide &&
        (!servico.startsWith("campo:") || previsto(e, servico) !== undefined),
    )
    .map((e) => ({ guid: e.guid, servico, quantidade: 0, aprovado: false }));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify({ sha256, registros }, null, 2)], {
      type: "application/json",
    }),
  );
  link.download =
    "execucao-" + (servico.startsWith("campo:") ? "medida" : servico) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export type Cores = Map<Elemento, string>;
const paleta = [
  "#00766c",
  "#d74709",
  "#4148bc",
  "#ae2576",
  "#8d6700",
  "#0073be",
  "#689520",
  "#773fab",
  "#9b352c",
  "#077e99",
  "#463d39",
  "#728394",
];
type Props = {
  obra?: string;
  visivel: boolean;
  quantificar: (s: Servico) => void;
  integrarSelecao?: (grupo: Elemento[]) => void;
  levantamento?: Levantamento;
  busca: string;
  buscar: (texto: string) => void;
  extra?: Camada;
  percurso: Elemento[];
  legenda: string;
  ilustrar: (itens: Elemento[], o?: Camada, cores?: Cores) => void;
  origem: string;
  isolar: (origem: string) => void;
  cobertura: string;
  restringir: (grupo: Elemento[], cores?: Cores) => void;
  isoladas?: Elemento[];
  sairIsolamento: () => void;
  usarGrupo: ControleGrupo["usar"];
  temSelecao: boolean;
  bloqueados: ReadonlySet<number>;
  isolarPeca: (e: Elemento) => void;
  ocultarPeca: (e: Elemento) => void;
  itens: Elemento[];
  escopo: string;
  sha: string;
  atual?: Elemento;
  selecionar: (e?: Elemento) => void;
  destacar: (itens: Elemento[], foco?: boolean, cores?: Cores) => void;
  marcados?: Elemento[];
  iniciar: (itens: Elemento[], cores?: Cores) => void;
  alternar: (e?: Elemento) => void;
  fechar: () => void;
};
export default function Consulta({
  obra,
  visivel,
  integrarSelecao,
  quantificar,
  levantamento,
  busca,
  buscar,
  itens,
  escopo: escopoLocal,
  sha,
  origem,
  isolar,
  cobertura,
  extra,
  percurso,
  legenda: nota,
  ilustrar,
  restringir,
  isoladas,
  sairIsolamento,
  usarGrupo,
  temSelecao,
  bloqueados,
  isolarPeca,
  ocultarPeca,
  atual,
  selecionar,
  destacar,
  marcados,
  iniciar,
  alternar,
  fechar,
}: Props) {
  const [ramais, registrarRamais] = useState(new Map<Elemento, string[]>());
  const [revisao, revisar] = useState<Revisao>({});
  const [dps, alterarDps] = useState<Record<number, boolean>>({});
  function editarCarga(id: string, a: Ajuste) {
    revisar((r) => ({ ...r, [id]: a }));
  }
  const [disciplina, disciplinar] = useState("");
  const [eletrica, consultar] = useState<ConsultaEletrica | "">("");
  const [caminho, navegar] = useState<string[]>([]);
  const [versao, reiniciar] = useState(0);
  const perfis = useMemo(
    () => new Map(itens.map((e) => [e, perfil(e)])),
    [itens],
  );
  const disciplinas = useMemo(
    () =>
      Array.from(
        new Set(Array.from(perfis.values(), (p) => p.disciplina)),
      ).sort(),
    [perfis],
  );
  const opcoesEletricas = useMemo(
    () =>
      (Object.keys(consultasEletricas) as ConsultaEletrica[]).filter((q) =>
        Array.from(perfis.values()).some((p) => linhasEletricas(p, q).length),
      ),
    [perfis],
  );
  const [agrupar, agruparPor] = useState("classe");
  const [local, situar] = useState(""),
    [servico, mudar] = useState<Servico>("elemento");
  const [aberto, abrir] = useState(""),
    [limite, expandir] = useState(30);
  const [simulacao, carregar] = useState<Map<string, number>>(),
    [producao, definirProducao] =
      useState<Awaited<ReturnType<typeof producaoIfc>>>(),
    [aviso, avisar] = useState("");
  const [colorir, definirCor] = useState("original");
  const origens = useMemo(
    () =>
      Array.from(
        new Set(itens.flatMap((e) => (e.origem ? [e.origem] : []))),
      ).sort(),
    [itens],
  );
  const disponiveis = useMemo(
    () =>
      itens.filter(
        (e) =>
          (!origem || e.origem === origem) &&
          (!disciplina || perfis.get(e)?.disciplina === disciplina),
      ),
    [itens, origem, disciplina, perfis],
  );
  const locais = Array.from(new Set(disponiveis.map((e) => e.local))).sort();
  const niveis = Array.from(
    new Set(disponiveis.flatMap((e) => (e.nivel ? [e.nivel] : []))),
  ).sort(
    (a, b) => parseFloat(a.replace(",", ".")) - parseFloat(b.replace(",", ".")),
  );
  const indice = useMemo(
    () =>
      itens.map((e) => ({
        e,
        texto: normalizar(
          [
            e.nome,
            e.tipo,
            e.classe,
            classe(e.classe),
            e.local,
            e.origem,
            e.guid,
            ...e.materiais,
            ...e.campos.map((c) => c.nome + " " + c.valor),
          ].join(" "),
        ),
      })),
    [itens],
  );
  const [categoria, categorizar] = useState("");
  const classes = useMemo(
    () =>
      Array.from(new Set(disponiveis.map((e) => e.classe))).sort((a, b) =>
        classe(a).localeCompare(classe(b), "pt-BR"),
      ),
    [disponiveis],
  );

  const campos = useMemo(() => medidas(itens), [itens]);
  const opcoes = useMemo(() => {
    const op = new Map<Servico, string>([["elemento", "Contar elementos"]]);
    if (itens.some((e) => e.caixas.length))
      op.set("caixa42", "Somar caixas 4×2 associadas");
    if (itens.some((e) => e.faces))
      op.set("reboco", "Estimar reboco por camada");
    for (const [id, c] of Array.from(campos).sort((a, b) =>
      a[1].nome.localeCompare(b[1].nome, "pt-BR"),
    ))
      op.set(id, c.nome + " (" + c.unidade + ") · " + c.conjunto);
    return op;
  }, [campos, itens]);
  useEffect(() => {
    if (!obra || !visivel || !sha) return;
    let valido = true;
    const t = setTimeout(() => {
      definirProducao(undefined);
      void producaoIfc(obra, sha)
        .catch(() => null)
        .then((r) => {
          if (valido) definirProducao(r);
        });
    }, 100);
    return () => {
      valido = false;
      clearTimeout(t);
    };
  }, [obra, sha, visivel]);
  const oficiais = useMemo(() => {
    const mapa = new Map<string, number>();
    const validos = new Set(itens.filter((e) => !e.colide).map((e) => e.guid));
    function unidade(u: string) {
      return u
        .toLowerCase()
        .trim()
        .replace(/^un(id(ade)?s?|d)?\.?$/, "un")
        .replace("²", "2")
        .replace("³", "3");
    }
    for (const p of producao?.registros ?? []) {
      const un =
        p.servico === "elemento" || p.servico === "caixa42"
          ? "un"
          : p.servico === "reboco"
            ? "m²"
            : campos.get(p.servico as Servico)?.unidade;
      if (validos.has(p.guid) && un && unidade(un) === unidade(p.unidade))
        mapa.set(p.servico + "/" + p.guid, p.quantidade);
    }
    return mapa;
  }, [itens, campos, producao]);
  const valores = simulacao ?? oficiais;
  const fonteExecucao = !obra
    ? "Produção restrita à gestão."
    : producao === null
      ? "Falha ao consultar produção."
      : !producao
        ? "Consultando produção…"
        : "Somente tarefas concluídas e aprovadas, por serviço e revisão." +
          (producao.ambiguas
            ? ` ${producao.ambiguas} parcelas ambíguas fora da soma.`
            : "");
  const campo = campos.get(servico);
  const termos = normalizar(busca).trim().split(/\s+/);
  const candidatos = indice
    .filter(
      ({ e, texto }) =>
        (!disciplina || perfis.get(e)?.disciplina === disciplina) &&
        (!origem || origem === e.origem) &&
        (!local ||
          local === e.local ||
          (e.nivel && local === "cota:" + e.nivel)) &&
        (!categoria || categoria === e.classe) &&
        termos.every((t) => texto.includes(t)) &&
        (servico === "caixa42"
          ? e.caixas.length
          : servico === "reboco"
            ? e.faces
            : true),
    )
    .map((x) => x.e);
  const linhas = eletrica
    ? recortar(
        candidatos.flatMap((e) => linhasEletricas(perfis.get(e)!, eletrica)),
        caminho,
      )
    : [];
  const filtrados = eletrica
    ? Array.from(new Set(linhas.map((l) => l.e)))
    : campo
      ? candidatos.filter((e) =>
          e.campos.some((c) => chaveCampo(c) === servico),
        )
      : candidatos;
  const grupos = new Map<string, Elemento[]>();
  for (const e of filtrados) {
    const chave =
      agrupar === "local"
        ? (e.nivel ?? e.local)
        : agrupar === "origem"
          ? (e.origem ?? "Sem origem")
          : agrupar === "tipo"
            ? e.classe === "IfcReinforcingBar"
              ? grupoArmadura(e)
              : e.tipo
            : grupo(e, servico);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(e);
  }
  const base = aberto ? (grupos.get(aberto) ?? []) : filtrados;
  const lista = marcados ?? base;
  function distribuir(modo: string) {
    const mapa = new Map<Elemento, string>();
    const legenda = new Map<string, { cor: string; n: number }>();
    if (modo === "unica") for (const e of base) mapa.set(e, "#008775");
    else if (modo !== "original")
      for (const e of base) {
        const chave =
          modo === "tipo"
            ? e.tipo
            : modo === "origem"
              ? (e.origem ?? "Sem origem")
              : modo === "nivel"
                ? (e.nivel ?? e.local)
                : grupo(e, servico);
        const nome =
          legenda.has(chave) || legenda.size < paleta.length - 1
            ? chave
            : "Demais categorias";
        const faixa = legenda.get(nome) ?? { cor: paleta[legenda.size], n: 0 };
        faixa.n++;
        legenda.set(nome, faixa);
        mapa.set(e, faixa.cor);
      }
    return { mapa, legenda };
  }
  const { mapa, legenda } = distribuir(colorir);
  const selecionados = new Set(marcados);
  const total = resumo(lista, servico, valores);
  const un = servico === "reboco" ? "m²" : (campo?.unidade ?? "un.");
  function limpar() {
    abrir("");
    expandir(30);
    selecionar();
  }
  function ramo(q: ConsultaEletrica | "", d: string) {
    consultar(q);
    disciplinar(d);
    navegar([]);
    mudar("elemento");
    categorizar("");
    buscar("");
    situar("");
    isolar("");
    agruparPor("classe");
    definirCor("original");
    limpar();
  }
  function limparTudo() {
    ramo("", "");
    reiniciar((n) => n + 1);
  }
  const trilha: { nome: string; voltar: () => void }[] = [];
  if (disciplina)
    trilha.push({ nome: disciplina, voltar: () => ramo("", disciplina) });
  if (eletrica)
    trilha.push({
      nome: consultasEletricas[eletrica],
      voltar: () => {
        navegar([]);
        limpar();
      },
    });
  caminho.forEach((nome, i) =>
    trilha.push({
      nome,
      voltar: () => {
        navegar(caminho.slice(0, i + 1));
        limpar();
      },
    }),
  );
  const filtros: [string, () => void][] = [
    [origem, () => isolar("")],
    [categoria && classe(categoria), () => categorizar("")],
    [local.replace(/^cota:/, ""), () => situar("")],
    [busca, () => buscar("")],
    [
      servico === "elemento" ? "" : (opcoes.get(servico) ?? ""),
      () => mudar("elemento"),
    ],
    [aberto, () => abrir("")],
    [marcados ? "Seleção (" + marcados.length + ")" : "", () => selecionar()],
  ];
  for (const [nome, remover] of filtros)
    if (nome)
      trilha.push({
        nome: nome + " ×",
        voltar: () => {
          remover();
          limpar();
        },
      });
  const escopo = new Set(lista);
  function ferramentas(grupo: Elemento[], individual = false) {
    const fios =
      grupo.every((e) => e.classe === "IfcCableCarrierSegment") &&
      grupo.some((e) => perfis.get(e)?.cabos.length);
    const rota = !individual && eletrica === "circuito" && caminho.length >= 2;
    if (!grupo.length || !grupo.some((e) => e.id !== undefined)) return null;
    const quadro = rota
      ? Array.from(perfis.values()).filter(
          (p) =>
            p.quadro && p.nome === caminho[0] && p.e.origem === grupo[0].origem,
        )
      : [];
    const id = quadro.length === 1 ? chave(quadro[0].e.exp, caminho[1]) : "";
    const linhas =
      quadro.length === 1
        ? cargas(quadro[0], Array.from(perfis.values()), revisao)
        : [];
    const fases = Object.fromEntries(linhas.map((l) => [l.nome, l.fase]));
    function alternarCamada(tecla: "etiquetas" | "fios" | "rota") {
      const config: Camada = {
        fases,
        modo: extra?.modo,
        registrar: id
          ? (idas, ramais) => {
              registrarRamais(ramais);
              revisar((r) => {
                const novo = { ...r };
                for (const [nome, rota] of idas) {
                  const k = chave(quadro[0].e.exp, nome);
                  if (JSON.stringify(r[k]?.rota) !== JSON.stringify(rota))
                    novo[k] = { ...r[k], rota, revisto: false };
                }
                return novo;
              });
            }
          : undefined,
        etiquetas: !!extra?.etiquetas && !extra.dadosIfc,
        fios: !!extra?.fios,
        rota: !!extra?.rota,
        consulta: individual ? "" : eletrica,
        caminho: individual ? [] : caminho,
      };
      config[tecla] = !config[tecla];
      ilustrar(
        grupo,
        config.fios || config.etiquetas || config.rota ? config : undefined,
      );
    }
    return (
      <div className="camadas">
        <div>
          <button
            aria-pressed={!!extra?.etiquetas && !extra.dadosIfc}
            onClick={() => alternarCamada("etiquetas")}
          >
            Etiquetas
          </button>
          {fios && (
            <button
              aria-pressed={!!extra?.fios}
              onClick={() => alternarCamada("fios")}
            >
              Filamentos
            </button>
          )}
          {rota && (
            <button
              aria-pressed={!!extra?.rota}
              onClick={() => alternarCamada("rota")}
            >
              Estimar percurso
            </button>
          )}
        </div>
        {extra?.rota && rota && (
          <select
            aria-label="Filamentos do percurso"
            value={extra.modo ?? "rota"}
            onChange={(e) =>
              ilustrar(grupo, {
                ...extra,
                fases,
                modo: e.target.value as Camada["modo"],
                etiquetas: true,
              })
            }
          >
            <option value="rota">Eixo do percurso</option>
            <option value="circuito">Filamentos candidatos do circuito</option>
            <option value="todos">Todos os filamentos dos condutos</option>
          </select>
        )}
        {nota && (
          <p
            data-testid="nota-camada"
            className={extra?.rota ? "alerta" : "legenda"}
          >
            {nota}
          </p>
        )}
        {extra?.rota && (
          <p className="legenda">
            {extra.modo && extra.modo !== "rota"
              ? "Cores do IFC · etiquetas com circuitos candidatos por fase e percurso. Um traço por especificação. "
              : "Laranja · "}
            Proximidade até 12 cm entre trechos, 20 cm nos terminais e ao menos
            um cabo compatível por junção. Priorização pela continuidade, vias
            estimadas e circuitos do quadro. Ressalvas indicam lacunas ou
            demanda incompatível. Sem vínculo confirmado. Não usar para medição
            ou execução.
          </p>
        )}
        {extra?.fios && (
          <p className="legenda">
            Um filamento por especificação associada. A posição interna e o
            diâmetro são ilustrativos.
          </p>
        )}
      </div>
    );
  }
  const servicoItem =
    atual &&
    ((campo && previsto(atual, servico) === undefined) ||
      (servico === "caixa42" && !atual.caixas.length) ||
      (servico === "reboco" && !atual.faces))
      ? "elemento"
      : servico;
  const valorItem = atual
    ? valores.get(servicoItem + "/" + atual.guid)
    : undefined;

  const fora = atual?.id !== undefined && bloqueados.has(atual.id);
  const etiquetas: ControleEtiquetas = {
    ativas: !!extra?.dadosIfc,
    medida: extra?.dadosIfc?.medida,
    exibir: (lista, ativar, medida) =>
      ilustrar(
        lista,
        ativar
          ? {
              etiquetas: true,
              dadosIfc: { medida },
              fios: false,
              rota: false,
              consulta: "",
              caminho: [],
            }
          : undefined,
        levantamento ? undefined : mapa,
      ),
  };
  const isoladasNaVista = useMemo(() => new Set(isoladas), [isoladas]);
  const controle: ControleGrupo = {
    destacar: (grupo) =>
      destacar(grupo, false, levantamento ? undefined : mapa),
    isolar: (grupo) => restringir(grupo, levantamento ? undefined : mapa),
    isoladas,
    isoladasNaVista,
    sair: sairIsolamento,
    usar: usarGrupo,
    temSelecao,
  };
  const usarMedida = simulacao
    ? undefined
    : (s: Servico) => (marcados ? usarGrupo(marcados, s) : quantificar(s));
  if (levantamento)
    return (
      <PainelQuantidades
        {...levantamento}
        controle={controle}
        obra={obra}
        sessao={escopoLocal}
        sha={sha}
        etiquetas={etiquetas}
        producao={oficiais}
        fonteExecucao={fonteExecucao}
        filtro={lista}
        modelo={itens}
        fechar={fechar}
        destacar={(lista) => destacar(lista, true)}
      />
    );
  return (
    <aside className="consulta vidro" aria-label="Consulta da obra">
      <header>
        {(atual || aberto) && (
          <button
            aria-label="Voltar"
            onClick={() => (atual ? selecionar() : limpar())}
          >
            <ArrowLeft />
          </button>
        )}
        <h2>{atual ? "Componente" : "Explorar elementos"}</h2>
        <button className="limpar-filtros" onClick={limparTudo}>
          Limpar filtros
        </button>
        <button onClick={fechar} aria-label="Recolher consulta">
          <X />
        </button>
      </header>
      {!atual && (
        <label className="busca">
          <Search />
          <input
            aria-label="Filtrar elementos"
            type="search"
            value={busca}
            placeholder="Tipo, material, medida, GUID…"
            onChange={(e) => {
              buscar(e.target.value);
              limpar();
            }}
          />
        </label>
      )}
      <div
        className="rolagem"
        key={atual?.exp ?? JSON.stringify([aberto, eletrica, caminho, versao])}
      >
        {simulacao && (
          <div className="alerta">
            Simulação local · não inclui produção das tarefas.{" "}
            <button onClick={() => carregar(undefined)}>
              Sair da simulação
            </button>
          </div>
        )}
        {integrarSelecao &&
          atual &&
          !fora &&
          !atual.colide &&
          atual.id !== undefined && (
            <button
              className="adicionar-ifc"
              onClick={() => integrarSelecao(atual ? [atual] : lista)}
            >
              Incluir na seleção · {atual ? 1 : lista.length}
            </button>
          )}
        {atual ? (
          <>
            <small>{classe(atual.classe)}</small>
            <h3>{atual.nome}</h3>
            <p>
              {atual.origem} · {atual.local}{" "}
              {atual.cota !== undefined &&
                " · " + atual.cota.toLocaleString("pt-BR") + " m"}
            </p>
            {fora ? (
              <p className="alerta">
                Peça fora da vista. Confira o pavimento, os filtros ou use
                Restaurar.
              </p>
            ) : (
              atual.id !== undefined && (
                <div className="acoes-peca">
                  <button onClick={() => destacar([atual], true)}>
                    <Focus /> Enquadrar
                  </button>
                  <button onClick={() => isolarPeca(atual)}>
                    <ScanLine /> Isolar
                  </button>
                  <button onClick={() => ocultarPeca(atual)}>
                    <EyeOff /> Ocultar
                  </button>
                </div>
              )
            )}
            {atual.id === undefined && !atual.colide && (
              <p>Elemento sem representação localizada na prévia.</p>
            )}
            {atual.colide && (
              <p className="alerta">
                Ocorrência #{atual.exp} ·{" "}
                {atual.guid ? "GlobalId repetido" : "GlobalId ausente"}. Vínculo
                bloqueado.
              </p>
            )}
            <p>{atual.tipo}</p>
            {ferramentas([atual], true)}
            {perfis.has(atual) && <DadosEletricos p={perfis.get(atual)!} />}
            {campo && servicoItem === servico && (
              <p>
                {campo.nome} · {numero(previsto(atual, servico)!)} {un} ·{" "}
                {campo.conjunto}
              </p>
            )}
            {atual.faces > 0 && (
              <p>
                Reboco estimado ·{" "}
                {atual.area == null
                  ? "área ausente"
                  : numero(atual.area * atual.faces) + " m²"}{" "}
                · {atual.faces} {atual.faces === 1 ? "camada" : "camadas"}
                {atual.fonte ? " · " + atual.fonte : ""}
              </p>
            )}
            {atual.caixas.map((c, i) => (
              <p key={i}>
                {c.nome} · {c.valor} un.
              </p>
            ))}
            <p>
              {simulacao ? "Simulado" : "Executado"} (
              {servicoItem === "elemento"
                ? "peça"
                : servicoItem === "reboco"
                  ? "reboco"
                  : (campo?.nome ?? "caixa 4×2")}
              ) ·{" "}
              {valorItem === undefined
                ? "sem dados"
                : numero(valorItem) +
                  " " +
                  (servicoItem === "elemento" ? "un." : un)}
            </p>
            {atual.materiais.length > 0 && (
              <details open>
                <summary>Materiais e camadas</summary>
                {atual.materiais.map((m, i) => (
                  <p key={i}>
                    {i + 1} · {m}
                  </p>
                ))}
              </details>
            )}
            {Array.from(new Set(atual.campos.map((c) => c.conjunto))).map(
              (g) => (
                <details
                  key={g}
                  open={/identifica|quantities|cotas|associados/i.test(g)}
                >
                  <summary>{g}</summary>
                  {atual.campos
                    .filter((c) => c.conjunto === g)
                    .map((c, i) => (
                      <div className="campo" key={i}>
                        <span>{c.nome}</span>
                        <b>
                          {typeof c.valor === "number"
                            ? numero(c.valor)
                            : c.valor}{" "}
                          {c.unidade}
                        </b>
                      </div>
                    ))}
                </details>
              ),
            )}
            <p>
              GlobalId
              <br />
              <code>{atual.guid}</code>
            </p>
            <button onClick={() => selecionar()}>Limpar seleção</button>
          </>
        ) : (
          <>
            {trilha.length > 0 && (
              <nav className="trilha" aria-label="Filtros aplicados">
                <small>Filtros aplicados</small>
                <div>
                  {trilha.map(({ nome, voltar }, i) => (
                    <span key={i}>
                      {i > 0 && " › "}
                      <button onClick={voltar}>{nome}</button>
                    </span>
                  ))}
                </div>
                {eletrica && (
                  <button
                    onClick={() => {
                      if (caminho.length) {
                        navegar(caminho.slice(0, -1));
                        limpar();
                      } else ramo("", disciplina);
                    }}
                  >
                    ← Voltar um nível
                  </button>
                )}
              </nav>
            )}
            <PerguntasObra
              itens={itens}
              perfis={perfis}
              eletricas={opcoesEletricas}
              selecionar={(disc, pergunta, eletrica) => {
                ramo(eletrica ?? "", disc);
                if (pergunta) {
                  mudar(pergunta.servico);
                  categorizar(pergunta.classe);
                  agruparPor("tipo");
                }
                reiniciar((n) => n + 1);
              }}
            />
            {eletrica && ferramentas(lista)}
            {eletrica && visivel && !!lista.length && (
              <details>
                <summary>Estatísticas das propriedades IFC</summary>
                <EstatisticasGrupo
                  controle={controle}
                  usarMedida={usarMedida}
                  catalogo={campos}
                  itens={lista}
                  regra={servico}
                  escopo={marcados ? "Seleção" : aberto || "Filtro"}
                />
              </details>
            )}
            {(eletrica === "circuito" || eletrica === "quadro") &&
              caminho.length > 0 &&
              lista.length > 0 && (
                <Composicao
                  key={JSON.stringify([
                    eletrica,
                    caminho,
                    lista.map((e) => e.exp),
                  ])}
                  ramais={ramais}
                  atualizarFases={(fases) => {
                    if (
                      extra?.rota &&
                      extra.modo &&
                      extra.modo !== "rota" &&
                      JSON.stringify(extra.fases) !== JSON.stringify(fases)
                    )
                      ilustrar(lista, { ...extra, fases });
                  }}
                  revisao={revisao}
                  mudar={editarCarga}
                  dps={dps}
                  alternarDps={(k, v) => alterarDps((a) => ({ ...a, [k]: v }))}
                  perfis={perfis}
                  grupo={lista}
                  caminho={caminho}
                  percurso={extra?.rota ? percurso : []}
                  focar={(e) => destacar([e], true)}
                />
              )}
            {eletrica && (
              <PainelEletrico
                consulta={eletrica}
                caminho={caminho}
                linhas={linhas.filter((l) => escopo.has(l.e))}
                selecionar={selecionar}
                perfis={perfis}
                navegar={(c) => {
                  navegar(c);
                  limpar();
                }}
                destacar={() => destacar(lista, false, mapa)}
                isolar={() => restringir(lista)}
              />
            )}
            <details className="bloco-filtro">
              <summary>Filtros e consultas salvas</summary>
              <select
                aria-label="Disciplina"
                value={disciplina}
                onChange={(e) => ramo("", e.target.value)}
              >
                <option value="">Todas as disciplinas</option>
                {disciplinas.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <Catalogo
                key={versao}
                sha={sha ? escopoLocal + ":" + sha : ""}
                opcoes={opcoes}
                filtro={{
                  servico,
                  busca,
                  local,
                  classe: categoria,
                  origem,
                  disciplina,
                  eletrica,
                  caminho,
                }}
                aplicar={(f) => {
                  mudar(f.servico);
                  disciplinar(f.disciplina);
                  consultar(
                    Object.hasOwn(consultasEletricas, f.eletrica)
                      ? (f.eletrica as ConsultaEletrica)
                      : "",
                  );
                  navegar(f.caminho);
                  buscar(f.busca);
                  situar(f.local);
                  isolar(f.origem);
                  categorizar(f.classe);
                  limpar();
                }}
              />
              {origens.length > 1 && (
                <select
                  aria-label="Origem IFC"
                  value={origem}
                  onChange={(e) => {
                    isolar(e.target.value);
                    categorizar("");
                    situar("");
                    limpar();
                  }}
                >
                  <option value="">Todas as origens IFC</option>
                  {origens.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Classe IFC"
                value={categoria}
                onChange={(e) => {
                  categorizar(e.target.value);
                  limpar();
                }}
              >
                <option value="">Todas as classes</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {classe(c)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Edifício e pavimento"
                value={local}
                onChange={(e) => {
                  situar(e.target.value);
                  limpar();
                }}
              >
                <option value="">Todos os pavimentos</option>
                {niveis.length > 0 && (
                  <optgroup label="Cotas próximas · até 12 cm">
                    {niveis.map((n) => (
                      <option key={n} value={"cota:" + n}>
                        {n.split(" / ")[0]}
                        {n.includes(" / ") ? " · ver níveis" : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Nomes originais">
                  {locais.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </optgroup>
              </select>
              {local.startsWith("cota:") && (
                <details>
                  <summary>Níveis originais nesta faixa</summary>
                  {Array.from(
                    new Set(
                      disponiveis
                        .filter((e) => "cota:" + e.nivel === local)
                        .map(
                          (e) =>
                            e.origem +
                            " · " +
                            e.local +
                            " · " +
                            e.cota?.toLocaleString("pt-BR") +
                            " m",
                        ),
                    ),
                  ).map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                </details>
              )}
              {aberto && <h3>{aberto}</h3>}
              <select
                aria-label="Agrupar por"
                value={agrupar}
                onChange={(e) => {
                  agruparPor(e.target.value);
                  limpar();
                }}
              >
                <option value="classe">
                  {campo || servico === "elemento"
                    ? "Por classe"
                    : "Por material"}
                </option>
                <option value="tipo">Por tipo de componente</option>
                <option value="local">Por pavimento</option>
                {origens.length > 1 && (
                  <option value="origem">Por origem IFC</option>
                )}
              </select>
            </details>
            {marcados && (
              <div className="selecao">
                <b aria-live="polite">
                  {marcados.length} de {base.length} na seleção
                  {total.medidos > 0 && (
                    <span style={{ display: "block" }}>
                      {numero(total.total)} {un}
                      {total.medidos < lista.length ? " · parcial" : ""}
                    </span>
                  )}
                </b>
                <button onClick={() => alternar()} disabled={!marcados.length}>
                  Limpar
                </button>
                <button
                  onClick={() => {
                    selecionar();
                    destacar(base, false, mapa);
                  }}
                >
                  Sair
                </button>
              </div>
            )}
            <AcoesGrupo controle={controle} itens={lista} regra={servico} />
            <div className="totais">
              <div>
                <small>
                  {eletrica
                    ? "Componentes"
                    : marcados
                      ? "Seleção"
                      : servico === "reboco"
                        ? "Estimativa"
                        : campo &&
                            categoria &&
                            !aberto &&
                            total.medidos < candidatos.length
                          ? "Projeto parcial"
                          : "Projeto"}
                </small>
                <strong data-testid="previsto">
                  {total.medidos ? numero(total.total) + " " + un : "Sem dados"}
                </strong>
              </div>
              <div>
                <small>{simulacao ? "Simulado" : "Executado"}</small>
                <strong data-testid="executado">
                  {total.informados
                    ? numero(total.executado) + " " + un
                    : "Sem dados"}
                </strong>
              </div>
            </div>
            {visivel && lista.length > 0 && !eletrica && (
              <EstatisticasGrupo
                controle={controle}
                usarMedida={usarMedida}
                catalogo={campos}
                itens={lista}
                regra={servico}
                escopo={marcados ? "Seleção" : aberto || "Filtro"}
                etiquetas={
                  lista.some((e) => e.id !== undefined && !bloqueados.has(e.id))
                    ? etiquetas
                    : undefined
                }
              />
            )}
            <MemoriaQuantidade
              itens={lista}
              regra={servico}
              escopo={marcados ? "Seleção" : aberto || "Filtro"}
              campo={campo}
              unidade={un}
              total={total}
              valores={valores}
              fonte={fonteExecucao}
              simulacao={!!simulacao}
            />
            {!marcados &&
              !simulacao &&
              total.medidos > 0 &&
              trilha.length > 0 && (
                <button
                  className="adicionar-ifc"
                  onClick={() => quantificar(servico)}
                >
                  Levar filtro a Quantitativos · {numero(total.total)} {un}
                </button>
              )}
            {marcados && (
              <p className="legenda">
                Marque ou desmarque na lista ou no modelo. Os totais e o JSON
                consideram só a seleção.
              </p>
            )}
            {campo &&
              categoria &&
              !marcados &&
              !aberto &&
              candidatos.length > 0 && (
                <p
                  className={
                    total.medidos < candidatos.length ? "alerta" : "legenda"
                  }
                >
                  {total.medidos < candidatos.length
                    ? "Soma parcial"
                    : "Cobertura completa"}{" "}
                  · {total.medidos} de {candidatos.length} na classe filtrada
                  com medida única.
                </p>
              )}
            {total.total > 0 && (un === "m³" || servico === "reboco") && (
              <EstimarInsumos
                key={servico + categoria}
                total={total.total}
                area={servico === "reboco"}
                parcial={
                  total.medidos <
                  (campo && categoria && !aberto && !marcados
                    ? candidatos.length
                    : lista.length)
                }
              />
            )}
            {lista.some((e) => e.colide) && (
              <details className="alerta identidades">
                <summary>
                  {lista.filter((e) => e.colide).length} elementos sem
                  identidade única
                </summary>
                <p>
                  Excluídos dos apontamentos. Selecione uma ocorrência para
                  conferir as propriedades. Corrija o GlobalId no arquivo de
                  origem e publique uma nova revisão.
                </p>
                <button
                  disabled={!lista.some((e) => e.colide && e.id !== undefined)}
                  onClick={() => {
                    const lote = lista.filter(
                      (e) => e.colide && e.id !== undefined,
                    );
                    destacar(
                      lote,
                      true,
                      new Map(lote.map((e) => [e, "#dc4800"])),
                    );
                  }}
                >
                  Localizar pendências no 3D
                </button>
                {lista
                  .filter((e) => e.colide)
                  .sort((a, b) => a.guid.localeCompare(b.guid))
                  .map((e) => (
                    <button
                      key={e.exp}
                      onClick={() => {
                        selecionar(e);
                        if (e.id !== undefined)
                          destacar([e], true, new Map([[e, "#dc4800"]]));
                      }}
                    >
                      <b>
                        {e.id === undefined
                          ? "Sem geometria · "
                          : "Localizar · "}
                        #{e.exp} · {e.nome}
                      </b>
                      <span>
                        {e.origem} · {classe(e.classe)} · {e.local}
                      </span>
                      <code>{e.guid || "Sem GlobalId"}</code>
                    </button>
                  ))}
              </details>
            )}
            {total.medidos < lista.length && (
              <p className="alerta">
                {lista.length - total.medidos}{" "}
                {campo
                  ? "com propriedade repetida · soma parcial."
                  : "sem área aplicável · estimativa parcial."}
              </p>
            )}
            {!eletrica &&
              lista.some((e) => perfis.get(e)?.disciplina === "Elétrica") && (
                <details>
                  <summary>Camadas elétricas</summary>
                  {ferramentas(lista)}
                </details>
              )}
            <details className="bloco-filtro">
              <summary>Estilo do destaque</summary>
              <select
                aria-label="Cores do destaque"
                value={colorir}
                onChange={(e) => {
                  const modo = e.target.value;
                  definirCor(modo);
                  destacar(
                    lista.length ? lista : base,
                    false,
                    distribuir(modo).mapa,
                  );
                }}
              >
                <option value="original">Preservar cores do IFC</option>
                <option value="unica">Destaque em uma cor</option>
                <option value="grupo">
                  {campo || servico === "elemento"
                    ? "Cores por classe"
                    : "Cores por material"}
                </option>
                <option value="tipo">Cores por tipo de componente</option>
                <option value="nivel">Cores por pavimento</option>
                {origens.length > 1 && (
                  <option value="origem">Cores por origem IFC</option>
                )}
              </select>
              {legenda.size > 0 && (
                <div className="legenda-cores" aria-label="Legenda do grupo">
                  <small>Elementos no grupo</small>
                  {Array.from(legenda, ([nome, f]) => (
                    <div key={nome}>
                      <i style={{ backgroundColor: f.cor }} />
                      <span>{nome}</span>
                      <b>{f.n}</b>
                    </div>
                  ))}
                </div>
              )}
            </details>
            {cobertura && (
              <p className="legenda" data-testid="cobertura">
                {cobertura}
              </p>
            )}
            <div className="linha">
              <b data-testid="contagem">
                {numero(lista.length)}{" "}
                {lista.length === 1 ? "elemento" : "elementos"}
              </b>
            </div>
            {integrarSelecao &&
              lista.length > 0 &&
              lista.length <= 500 &&
              lista.every((e) => !e.colide && e.id !== undefined) && (
                <button
                  className="adicionar-ifc"
                  onClick={() => integrarSelecao(lista)}
                >
                  Incluir na seleção · {lista.length}
                </button>
              )}
            {lista.length > 1 && (
              <button
                className="multiplos"
                disabled={!lista.some((e) => e.id !== undefined)}
                onClick={() => destacar(lista, true, mapa)}
              >
                <Focus />
                Enquadrar grupo
              </button>
            )}
            {!marcados && base.length > 1 && (
              <button
                className="multiplos"
                onClick={() => {
                  expandir(30);
                  iniciar(base, mapa);
                }}
              >
                Selecionar vários
              </button>
            )}
            {!base.length && (
              <p>
                Sem correspondências. Confira os filtros e as propriedades
                disponíveis nesta disciplina.
              </p>
            )}
            <ul>
              {!marcados && !aberto && grupos.size > 0
                ? Array.from(grupos)
                    .sort((a, b) => b[1].length - a[1].length)
                    .map(([nome, it]) => {
                      const dados = resumo(it, servico, valores);
                      return (
                        <li key={nome} className="grupo-consulta">
                          <button
                            onClick={() => {
                              selecionar();
                              abrir(nome);
                              expandir(30);
                            }}
                          >
                            <span>
                              {nome}
                              {dados.informados > 0 && (
                                <small>
                                  {simulacao ? "Simulado" : "Executado"} ·{" "}
                                  {numero(dados.executado)} {un} (
                                  {dados.informados}/{it.length})
                                </small>
                              )}
                            </span>
                            <b>
                              {dados.medidos
                                ? numero(dados.total) + " " + un
                                : "—"}
                            </b>
                            <ChevronRight />
                          </button>
                          {it.some((e) => e.id !== undefined) && (
                            <BotaoIsolar
                              nome={nome}
                              ativo={
                                it.length === isoladasNaVista.size &&
                                it.every((e) => isoladasNaVista.has(e))
                              }
                              isolar={() => controle.isolar(it)}
                              sair={controle.sair}
                            />
                          )}
                        </li>
                      );
                    })
                : base.slice(0, limite).map((e) => (
                    <li key={e.exp}>
                      <button
                        aria-pressed={
                          marcados ? selecionados.has(e) : undefined
                        }
                        disabled={
                          !!marcados &&
                          !selecionados.has(e) &&
                          e.id !== undefined &&
                          bloqueados.has(e.id)
                        }
                        onClick={() => (marcados ? alternar(e) : selecionar(e))}
                      >
                        {marcados && (
                          <b aria-hidden>{selecionados.has(e) ? "☑" : "☐"}</b>
                        )}
                        <span>
                          {e.nome}
                          <small>
                            {e.id !== undefined &&
                              bloqueados.has(e.id) &&
                              "Fora da vista · "}
                            {e.origem} · {e.local} · #{e.exp}
                          </small>
                        </span>
                        {marcados ? (
                          <b>
                            {previsto(e, servico) === undefined
                              ? "—"
                              : numero(previsto(e, servico)!) + " " + un}
                          </b>
                        ) : (
                          <ChevronRight />
                        )}
                      </button>
                    </li>
                  ))}
            </ul>
            {(aberto || marcados) && limite < base.length && (
              <button onClick={() => expandir((n) => n + 30)}>
                Mostrar mais
              </button>
            )}
            <details>
              <summary>Simular com arquivo JSON</summary>
              <p>
                {eletrica && (
                  <b>
                    Este JSON mede componentes em unidades. Metragens e
                    potências são dados de projeto.{" "}
                  </b>
                )}
                Baixe o modelo do filtro e preencha quantidades acumuladas por
                GUID. Marque aprovado somente para produção conferida. A leitura
                substitui o arquivo anterior e não grava no Painel.
              </p>
              <button
                disabled={
                  !sha ||
                  !lista.some(
                    (e) =>
                      !e.colide &&
                      (!campo || previsto(e, servico) !== undefined),
                  )
                }
                onClick={() => baixar(lista, servico, sha)}
              >
                <Download />
                Modelo JSON
              </button>
              <label className="arquivo">
                <Upload />
                Ler JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const f = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    if (!f) return;
                    try {
                      if (f.size > 16000000)
                        throw Error("Arquivo muito grande.");
                      const dados = conferirExecucao(
                        JSON.parse(await f.text()),
                        sha,
                        itens,
                      );
                      carregar(dados);
                      avisar(
                        dados.size + " registros marcados como aprovados.",
                      );
                    } catch (err) {
                      avisar(
                        err instanceof SyntaxError
                          ? "JSON inválido."
                          : err instanceof Error
                            ? err.message
                            : "Falha de leitura.",
                      );
                    }
                  }}
                />
              </label>
              <p>{aviso}</p>
            </details>
          </>
        )}
      </div>
    </aside>
  );
}
