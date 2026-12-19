import { EscolherCampo, EscolherValor } from "./propriedades-explorador";
import {
  atende,
  chavePropriedade,
  tituloPropriedade,
  textoPropriedade,
  type Condicao,
  type Propriedade,
} from "./propriedades-ifc";
import { rede, consultaRede } from "./rede-elemento";
import { classe } from "./nome-classe";
import { Botao } from "@/components/ui/botao";
import {
  atributos,
  facetasRede,
  preFiltrar,
  refinar,
  titulos,
  type Chave,
  type Recorte,
} from "./filtros-explorador";
import {
  Topo,
  LinhaMenu,
  BuscaExplorar,
  FiltrosAtivos,
  SemResultado,
  PainelFiltros,
  Escolhas,
  iconeGrupo,
  paginas,
  type Pagina,
  num,
  type Ativo,
} from "./explorador-ifc";
import { tubo, rotuloDn, somarTubos, tubos } from "@/features/bim/tubos-dn";
import { Materiais, FichaTubo } from "@/features/bim/lista-tubos";
import { type ControleGrupo } from "@/features/bim/acoes-grupo";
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
import { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import {
  ChevronRight,
  ChartNoAxesCombined,
  ListChecks,
  Layers3,
  FileSpreadsheet,
  Bookmark,
  Paintbrush,
  Calculator,
  FolderSearch,
  FlaskConical,
  SquareMousePointer,
  ChevronDown,
  Check,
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
import { Catalogo, type Filtro } from "@/features/bim/catalogo";
const numero = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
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
  const opcoesEletricas = useMemo(
    () =>
      (Object.keys(consultasEletricas) as ConsultaEletrica[]).filter((q) =>
        Array.from(perfis.values()).some((p) => linhasEletricas(p, q).length),
      ),
    [perfis],
  );
  const [agrupar, agruparPor] =
    useState<NonNullable<Filtro["agrupar"]>>("classe");
  const [local, situar] = useState(""),
    [servico, mudar] = useState<Servico>("elemento");
  const [aberto, abrir] = useState(""),
    [limite, expandir] = useState(30);
  const [simulacao, carregar] = useState<Map<string, number>>(),
    [producao, definirProducao] =
      useState<Awaited<ReturnType<typeof producaoIfc>>>(),
    [aviso, avisar] = useState("");
  const [colorir, definirCor] = useState("original");
  const [pagina, paginaPara] = useState<Pagina>("lista");
  const [faceta, abrirFaceta] = useState<Chave>();
  const [propriedades, filtrarPropriedades] = useState<Condicao[]>([]);
  const [propriedade, escolherCampo] = useState<Propriedade>();
  const [consultaCampo, buscarCampo] = useState("");
  const [outros, alterarOutros] = useState<Recorte>({});
  const [previa, lembrarPagina] = useState<Pagina>("lista");
  const rolagem = useRef<HTMLDivElement>(null);
  const topo = useRef<HTMLElement>(null);
  const posicoes = useRef(new Map<string, number>());
  const retorno = useRef(new Map<string, string>());
  const [rastro, guardarRastro] = useState<
    { chave: Chave; valor: string; modo: string }[]
  >([]);
  const [origens, temTubos, temCotas, temMateriais] = useMemo(
    () =>
      [
        new Set(itens.map((e) => e.origem)).size,
        itens.some((e) => !!tubo(e)),
        itens.some((e) => !!e.nivel),
        itens.some((e) => !!e.materiais.length),
      ] as const,
    [itens],
  );
  const indice = useMemo(
    () =>
      itens.map((e) => ({
        e,
        campos: atributos(e, perfis.get(e)!.disciplina),
        texto: normalizar(
          [
            e.nome,
            "#" + e.exp,
            rede(e).sistema,
            rede(e).comercial,
            rede(e).material,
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
    [itens, perfis],
  );
  const [categoria, categorizar] = useState("");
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
  const parametros = consultaRede(busca);
  const ficha = atual ? tubo(atual) : undefined;
  const f: Recorte = {
    ...outros,
    classe: categoria,
    origem,
    disciplina,
    ...(local.startsWith("cota:") ? { nivel: local.slice(5) } : { local }),
  };
  if (parametros.dn !== undefined) f.dn = parametros.rotulo;
  const consultaveis = useMemo(
    () =>
      preFiltrar(indice, consultaRede(busca).resto)
        .filter(({ e }) => !propriedades.length || atende(e, propriedades))
        .filter(({ e }) =>
          servico === "caixa42"
            ? e.caixas.length
            : servico === "reboco"
              ? e.faces
              : true,
        ),
    [indice, busca, servico, propriedades],
  );
  const candidatos = refinar(consultaveis, f).map((l) => l.e);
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
  const modo = agrupar;
  const grupos = new Map<string, Elemento[]>();
  if (modo !== "pecas" && (!marcados || aberto))
    for (const e of filtrados) {
      const chave =
        modo === "sistema"
          ? rede(e).sistema ||
            (rede(e).relevante ? "Sem sistema informado" : "Outras peças")
          : modo === "dn"
            ? rede(e).dn || "Outras peças"
            : modo === "local"
              ? e.local || "Sem pavimento"
              : modo === "origem"
                ? e.origem || "Sem origem"
                : modo === "tipo"
                  ? e.classe === "IfcReinforcingBar"
                    ? grupoArmadura(e)
                    : e.tipo || "Sem tipo"
                  : grupo(e, servico);
      if (!grupos.has(chave)) grupos.set(chave, []);
      grupos.get(chave)!.push(e);
    }
  const base = aberto ? (grupos.get(aberto) ?? []) : filtrados;
  const lista = marcados ?? base;
  const filtrarTubos = temTubos && lista.some(tubo);
  const temDn = lista.some((e) => rede(e).dns.length > 0);
  const somenteTubos = filtrarTubos && lista.every(tubo);
  const metros = somenteTubos ? somarTubos(tubos(lista)) : undefined;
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
  const total =
    pagina === "analise" || servico !== "elemento"
      ? resumo(lista, servico, valores)
      : {
          total: lista.length,
          medidos: lista.length,
          informados: 0,
          executado: 0,
        };
  const un = servico === "reboco" ? "m²" : (campo?.unidade ?? "un.");
  function limpar() {
    abrir("");
    expandir(30);
    guardarRastro([]);
    selecionar();
  }
  function ramo(q: ConsultaEletrica | "", d: string) {
    alterarOutros({});
    filtrarPropriedades([]);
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
  const aplicados = (Object.keys(titulos) as Chave[]).filter((k) => f[k]);
  const kAtual = atual
    ? "ficha:" + atual.exp
    : pagina === "filtros" && faceta
      ? "filtrar:" + faceta
      : pagina +
        "-" +
        (marcados ? "selecionando" : "") +
        JSON.stringify([
          f,
          propriedades,
          agrupar,
          busca,
          aberto,
          servico,
          eletrica,
          caminho,
        ]);
  const identificador =
    pagina === "lista" || atual ? kAtual : pagina + ":" + (faceta ?? "");
  const anteriores = useRef("");
  useLayoutEffect(() => {
    if (!visivel || levantamento || !rolagem.current) {
      anteriores.current = "";
      return;
    }
    const el = rolagem.current;
    el.scrollTop = posicoes.current.get(identificador) ?? 0;
    const alvo = retorno.current.get(identificador);
    const voltar = alvo
      ? Array.from(
          topo.current?.querySelectorAll<HTMLElement>("[data-acao]") ?? [],
        ).find((b) => b.dataset.acao === alvo)
      : undefined;
    if (
      anteriores.current &&
      document.activeElement !== topo.current?.querySelector(".ex-buscar input")
    )
      (voltar ?? topo.current?.querySelector<HTMLElement>("h2"))?.focus({
        preventScroll: true,
      });
    anteriores.current = identificador;
  }, [visivel, identificador, levantamento]);
  function ir(p: Pagina, k?: Chave) {
    if (pagina === "lista" && p !== "lista") lembrarPagina("lista");
    else if (pagina === "mais" && p !== "lista") lembrarPagina("mais");
    abrirFaceta(k);
    paginaPara(p);
  }
  function resultados() {
    ir("lista");
  }
  function preencher(k: Chave, v: string) {
    if (k === "local" || k === "nivel")
      situar(v && k === "nivel" ? "cota:" + v : v);
    else if (k === "classe") categorizar(v);
    else if (k === "disciplina") {
      disciplinar(v);
      consultar("");
      navegar([]);
    } else if (k === "origem") isolar(v);
    else {
      alterarOutros((a) => ({ ...a, [k]: v || undefined }));
      if (k === "dn" && parametros.dn !== undefined)
        buscar(parametros.resto.trim());
    }
  }
  function criterio(k: Chave, v: string) {
    preencher(k, v);
    limpar();
    if (k === "classe")
      agruparPor(
        !v ? "classe" : v === "IfcPipeSegment" && !f.dn ? "dn" : "tipo",
      );
    if (
      (k === "dn" || k === "combinacao") &&
      (agrupar === "dn" || agrupar === "classe")
    )
      agruparPor(
        !categoria
          ? "classe"
          : v
            ? "tipo"
            : categoria === "IfcPipeSegment"
              ? "dn"
              : "classe",
      );
    ir("filtros");
  }
  function abrirGrupo(nome: string, l: Elemento[]) {
    const e = l[0];
    const chave: Chave =
      modo === "sistema"
        ? "sistema"
        : modo === "local"
          ? "local"
          : modo === "dn"
            ? somenteTubos
              ? "dn"
              : "combinacao"
            : modo === "tipo"
              ? "tipo"
              : modo === "origem"
                ? "origem"
                : "classe";
    const obter = (x: Elemento) =>
      atributos(x, perfis.get(x)!.disciplina)[chave];
    const valor = obter(e);
    selecionar();
    expandir(30);
    if (
      !valor ||
      f[chave] ||
      (chave === "sistema" &&
        (rede(e).sistemas.length > 1 ||
          filtrados.some(
            (x) =>
              rede(x).sistemas.length > 1 && rede(x).sistemas.includes(valor),
          ))) ||
      l.some((x) => obter(x) !== valor) ||
      filtrados.filter((x) => obter(x) === valor).length !== l.length
    ) {
      abrir(nome);
      return;
    }
    preencher(chave, valor);
    guardarRastro([...rastro, { chave, valor, modo }]);
    agruparPor(
      chave === "classe" && valor === "IfcPipeSegment" && !f.dn
        ? "dn"
        : (chave === "dn" || chave === "combinacao" || chave === "classe") &&
            !f.tipo
          ? "tipo"
          : "pecas",
    );
  }
  function voltar() {
    if (atual) {
      selecionar();
      return;
    }
    if (pagina === "valores") {
      ir("propriedades");
      return;
    }
    if (pagina === "propriedades") {
      ir("filtros");
      return;
    }
    if (faceta) {
      ir("filtros");
      return;
    }
    if (pagina !== "lista") {
      ir(pagina === "mais" || pagina === "filtros" ? "lista" : previa);
      return;
    }
    if (marcados) {
      selecionar();
      destacar(base, false, mapa);
      return;
    }
    if (aberto) {
      abrir("");
      return;
    }
    if (rastro.length) {
      const ultimo = rastro[rastro.length - 1];
      preencher(ultimo.chave, "");
      agruparPor(ultimo.modo as typeof agrupar);
      guardarRastro(rastro.slice(0, -1));
      return;
    }
    if (eletrica && caminho.length) {
      navegar(caminho.slice(0, -1));
      return;
    }
    fechar();
  }
  const trilha: Ativo[] = aplicados
    .filter((k) => k !== "dn" || parametros.dn === undefined)
    .map((k) => ({
      nome:
        k === "classe"
          ? classe(f[k]!)
          : k === "combinacao"
            ? `Só ${f[k]}`
            : f[k]!,
      remover: () => {
        preencher(k, "");
        limpar();
        if (k === "classe" || k === "dn" || k === "combinacao")
          agruparPor("classe");
      },
    }));
  for (const c of propriedades) {
    trilha.push({
      nome: `${tituloPropriedade(c)}: ${textoPropriedade(c.valor)}${c.conjunto ? " · " + c.conjunto : ""}`,
      remover: () => {
        filtrarPropriedades((a) => a.filter((x) => x !== c));
        limpar();
      },
    });
  }
  if (eletrica)
    trilha.push({
      nome: consultasEletricas[eletrica],
      remover: () => {
        consultar("");
        navegar([]);
        limpar();
      },
    });
  caminho.forEach((nome, i) =>
    trilha.push({
      nome,
      remover: () => {
        navegar(caminho.slice(0, i));
        limpar();
      },
    }),
  );
  if (servico !== "elemento")
    trilha.push({
      nome: opcoes.get(servico) ?? servico,
      remover: () => {
        mudar("elemento");
        limpar();
      },
    });
  if (aberto) trilha.push({ nome: aberto, remover: limpar });
  const temFiltros = !!(busca || trilha.length);
  const chaves: Chave[] = [
    "classe",
    "local",
    "tipo",
    "disciplina",
    ...(temCotas ? ["nivel" as const] : []),
    ...(origens > 1 ? ["origem" as const] : []),
    ...(temMateriais ? ["material" as const] : []),
  ];
  if (pagina === "filtros") {
    chaves.push(...facetasRede(filtrados, f));
    if (!temMateriais && filtrados.some((e) => rede(e).material))
      chaves.push("material");
  }
  const agruparLista = !marcados && !aberto && grupos.size > 1;
  const exibirGrupos = agruparLista;
  const podeIncluir =
    !!integrarSelecao &&
    lista.length > 0 &&
    lista.length <= 500 &&
    lista.every(
      (e) => !e.colide && e.id !== undefined && !bloqueados.has(e.id),
    );
  const semGeometria = !lista.some((e) => e.id !== undefined);
  const foraVista = lista.filter(
    (e) => e.id === undefined || bloqueados.has(e.id),
  ).length;
  function realcar() {
    if (somenteTubos && colorir === "original") destacarTubos(lista);
    else destacar(lista, true, mapa);
  }
  const verQuantidades = () => {
    resultados();
    quantificar(servico);
  };
  const titulo = atual
    ? "Componente"
    : faceta
      ? titulos[faceta]
      : pagina === "valores" && propriedade
        ? tituloPropriedade(propriedade)
        : pagina === "lista" && marcados
          ? "Selecionar peças"
          : paginas[pagina];
  const podeVoltar = !!(
    atual ||
    marcados ||
    pagina !== "lista" ||
    aberto ||
    rastro.length ||
    caminho.length
  );
  useEffect(() => {
    if (!visivel || levantamento) return;
    const buscarAgora = () => {
      abrirFaceta(undefined);
      paginaPara("lista");
      requestAnimationFrame(() =>
        topo.current
          ?.querySelector<HTMLInputElement>(".ex-buscar input")
          ?.focus(),
      );
    };
    window.addEventListener("bim:buscar", buscarAgora);
    return () => window.removeEventListener("bim:buscar", buscarAgora);
  }, [visivel, levantamento]);
  const escopo = new Set(eletrica ? lista : []);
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
  function destacarTubos(l: Elemento[]) {
    destacar(l, true, new Map(l.map((e) => [e, "#c12488"])));
  }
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
        criterios={[busca.trim(), ...trilha.map((t) => t.nome)]
          .filter(Boolean)
          .join(" · ")}
        bloqueados={bloqueados}
        modelo={itens}
        fechar={fechar}
        destacarTubos={destacarTubos}
        destacar={(lista) => destacar(lista, true)}
      />
    );
  const ordenados = exibirGrupos
    ? Array.from(grupos).sort(([a, x], [b, y]) =>
        modo === "dn" || modo === "local"
          ? a.localeCompare(b, "pt-BR", { numeric: true })
          : y.length - x.length || a.localeCompare(b, "pt-BR"),
      )
    : [];
  const n = lista.length;
  const nResultados = num(n) + (n === 1 ? " elemento" : " elementos");
  const isolado =
    !!isoladas &&
    isoladas.length === n &&
    lista.every((e) => isoladasNaVista.has(e));
  const resumoAtivo = !!marcados || temFiltros || n !== itens.length;
  const agrupamentos = [
    ["classe", servico === "reboco" ? "Material" : "Classe"],
    ["tipo", "Tipo"],
    ["local", "Pavimento"],
    ...(lista.some((e) => rede(e).sistema) ? [["sistema", "Sistema"]] : []),
    ...(temDn ? [["dn", "DN"]] : []),
    ...(origens > 1 ? [["origem", "Origem"]] : []),
    ["pecas", "Peças"],
  ];
  const coluna = !atual && pagina === "lista";
  const listaAtiva = coluna && !marcados;
  const loteAtual = marcados ? base : lista;
  const botaoLimpar =
    pagina === "filtros" && !faceta && temFiltros ? limparTudo : undefined;
  function memorizar(el: HTMLElement) {
    if (rolagem.current)
      posicoes.current.set(identificador, rolagem.current.scrollTop);
    const id = el.closest<HTMLElement>("[data-acao]")?.dataset.acao;
    if (id) retorno.current.set(identificador, id);
    for (const guardar of [posicoes.current, retorno.current])
      if (guardar.size > 60) guardar.delete(guardar.keys().next().value!);
  }
  return (
    <aside
      className="consulta vidro ex-painel"
      ref={topo}
      aria-label="Consulta da obra"
      onKeyDown={(ev) => {
        if (
          ev.key !== "Escape" ||
          ev.target instanceof HTMLSelectElement ||
          (ev.target instanceof HTMLInputElement && ev.target.value)
        )
          return;
        ev.stopPropagation();
        ev.preventDefault();
        voltar();
      }}
      onClickCapture={(ev) => memorizar(ev.target as HTMLElement)}
    >
      <Topo
        titulo={titulo}
        voltar={podeVoltar ? voltar : undefined}
        fechar={fechar}
        mais={coluna ? () => ir("mais") : undefined}
        limpar={botaoLimpar}
      />
      {listaAtiva && (
        <BuscaExplorar
          busca={busca}
          buscar={(texto) => {
            buscar(texto);
            limpar();
            if (consultaRede(texto).dn !== undefined) {
              if (outros.dn) alterarOutros({ ...outros, dn: undefined });
              if (
                categoria &&
                !parametros.dn &&
                (agrupar === "classe" || agrupar === "dn")
              )
                agruparPor("tipo");
            } else if (parametros.dn && !categoria && agrupar === "tipo")
              agruparPor("classe");
          }}
          filtros={() => ir("filtros")}
          n={trilha.length}
        />
      )}
      <div
        className="rolagem ex-rolagem"
        ref={rolagem}
        key={atual ? "ficha" : pagina + (faceta ?? "")}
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
            {!ficha && <FichaRede e={atual} />}
            {ficha && (
              <FichaTubo
                t={ficha}
                mesmo={() => {
                  ramo("", "");
                  resultados();
                  buscar(rotuloDn(ficha));
                  categorizar("IfcPipeSegment");
                  agruparPor("local");
                  const lote = itens.filter((e) => tubo(e)?.dn === ficha.dn);
                  destacarTubos(lote);
                }}
              />
            )}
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
          </>
        ) : (
          <>
            {pagina === "propriedades" && (
              <EscolherCampo
                itens={filtrados}
                inicial={consultaCampo}
                abrir={(campo, termo) => {
                  buscarCampo(termo);
                  escolherCampo(campo);
                  ir("valores");
                }}
              />
            )}
            {pagina === "valores" && propriedade && (
              <EscolherValor
                itens={filtrados}
                campo={propriedade}
                definir={(c) => {
                  filtrarPropriedades((a) => [
                    ...a.filter(
                      (x) => chavePropriedade(x) !== chavePropriedade(c),
                    ),
                    c,
                  ]);
                  limpar();
                  ir("filtros");
                }}
              />
            )}
            {pagina === "filtros" && (
              <PainelFiltros
                dados={consultaveis}
                f={f}
                chaves={chaves}
                k={faceta}
                abrir={abrirFaceta}
                classe={classe}
                definir={criterio}
                extras={
                  (propriedades.length > 0 ||
                    (filtrados.length > 1 &&
                      filtrados.some((e) => e.campos.length))) && (
                    <section className="ex-secao">
                      <h3>Dados do arquivo</h3>
                      {propriedades.length > 0 && (
                        <FiltrosAtivos
                          itens={propriedades.map((c) => ({
                            nome: `${tituloPropriedade(c)}: ${textoPropriedade(c.valor)}`,
                            remover: () => {
                              filtrarPropriedades((a) =>
                                a.filter((x) => x !== c),
                              );
                              limpar();
                            },
                          }))}
                          limpar={() => {
                            filtrarPropriedades([]);
                            limpar();
                          }}
                        />
                      )}
                      {filtrados.length > 1 && (
                        <LinhaMenu
                          id="propriedades"
                          titulo="Propriedades do modelo"
                          acao={() => {
                            buscarCampo("");
                            ir("propriedades");
                          }}
                        />
                      )}
                    </section>
                  )
                }
                rodape={
                  <p className="ex-nota">
                    Os números consideram os demais filtros e a busca. Pavimento
                    usa o nome do projeto. A cota reúne níveis próximos (até 12
                    cm).
                  </p>
                }
              />
            )}
            {pagina === "mais" && (
              <>
                <section className="ex-secao">
                  <h3>
                    {marcados ? "Seleção" : temFiltros ? "Resultado" : "Modelo"}{" "}
                    · {nResultados}
                  </h3>
                  {filtrarTubos && !somenteTubos && (
                    <LinhaMenu
                      titulo="Materiais dos tubos"
                      acao={() => ir("materiais")}
                      Icone={FileSpreadsheet}
                      id="materiais"
                    />
                  )}
                  {n > 0 && (
                    <LinhaMenu
                      titulo="Analisar propriedades"
                      acao={() => ir("analise")}
                      Icone={ChartNoAxesCombined}
                      id="analise"
                    />
                  )}
                  {!marcados && !eletrica && (
                    <LinhaMenu
                      titulo="Regra de cálculo"
                      dado={opcoes.get(servico)}
                      acao={() => ir("regra")}
                      Icone={Calculator}
                      id="regra"
                    />
                  )}
                  {!marcados && base.length > 1 && (
                    <LinhaMenu
                      titulo="Selecionar várias peças"
                      acao={() => {
                        expandir(30);
                        iniciar(base, mapa);
                        resultados();
                      }}
                      Icone={SquareMousePointer}
                    />
                  )}
                  {podeIncluir && (
                    <LinhaMenu
                      titulo={`Incluir ${num(n)} na seleção de trabalho`}
                      acao={() => integrarSelecao?.(lista)}
                      Icone={ListChecks}
                    />
                  )}
                  {isoladas &&
                    isoladas.length > 0 &&
                    isoladas.length <= 500 &&
                    !isoladas.some((e) => e.colide) && (
                      <LinhaMenu
                        titulo={
                          temSelecao
                            ? "Substituir seleção pelas peças isoladas"
                            : "Usar peças isoladas como seleção"
                        }
                        dado={num(isoladas.length) + " peças"}
                        acao={() => usarGrupo(isoladas, servico)}
                      />
                    )}
                  {n > 0 && (
                    <LinhaMenu
                      titulo="Cores do destaque"
                      acao={() => ir("estilo")}
                      Icone={Paintbrush}
                      id="estilo"
                    />
                  )}
                </section>
                {!marcados && (
                  <section className="ex-secao">
                    <h3>Consultas</h3>
                    <LinhaMenu
                      titulo="Consultas salvas"
                      acao={() => ir("salvas")}
                      Icone={Bookmark}
                      id="salvas"
                    />
                    <LinhaMenu
                      titulo="Consultas por disciplina"
                      acao={() => ir("tipicas")}
                      Icone={FolderSearch}
                      id="tipicas"
                    />
                  </section>
                )}
                <section className="ex-secao">
                  <h3>Ferramentas</h3>
                  <LinhaMenu
                    titulo="Simular com arquivo JSON"
                    acao={() => ir("simular")}
                    Icone={FlaskConical}
                    id="simular"
                  />
                </section>
              </>
            )}
            {pagina === "regra" && (
              <Escolhas
                rotulo="Regras"
                valor={servico}
                op={Array.from(opcoes, ([id, nome]) => ({ id, nome, n: -1 }))}
                escolher={(id) => {
                  mudar((id || "elemento") as Servico);
                  limpar();
                  resultados();
                }}
              />
            )}
            {pagina === "materiais" && (
              <Materiais
                bloqueados={bloqueados}
                contexto={
                  marcados
                    ? "Seleção"
                    : [busca.trim(), ...trilha.map((t) => t.nome)]
                        .filter(Boolean)
                        .join(" · ") || "Modelo"
                }
                itens={lista}
                sha={sha}
                destacar={destacarTubos}
                isolar={(l) => restringir(l)}
                sair={sairIsolamento}
                isoladas={isoladas}
                filtrarDn={
                  marcados
                    ? undefined
                    : (dn) => {
                        categorizar("IfcPipeSegment");
                        criterio("dn", dn);
                        resultados();
                      }
                }
              />
            )}
            {pagina === "tipicas" && (
              <>
                <p className="ex-nota">
                  Escolha uma consulta para substituir os filtros do resultado
                  atual.
                </p>
                <PerguntasObra
                  itens={itens}
                  perfis={perfis}
                  eletricas={opcoesEletricas}
                  selecionar={(disc, pergunta, eletrica) => {
                    resultados();
                    ramo(eletrica ?? "", disc);
                    if (pergunta) {
                      mudar(pergunta.servico);
                      categorizar(pergunta.classe);
                      agruparPor("tipo");
                    }
                    reiniciar((n) => n + 1);
                  }}
                />
              </>
            )}
            {pagina === "salvas" && (
              <>
                <Catalogo
                  key={versao}
                  sha={sha ? escopoLocal + ":" + sha : ""}
                  opcoes={opcoes}
                  filtro={{
                    redes: true,
                    criterios: outros,
                    propriedades,
                    agrupar,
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
                    alterarOutros(f.criterios ?? {});
                    filtrarPropriedades(f.propriedades ?? []);
                    agruparPor(f.agrupar ?? "classe");
                    resultados();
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
              </>
            )}
            {pagina === "simular" && (
              <div>
                {" "}
                <p>
                  {eletrica && (
                    <b>
                      Este JSON mede componentes em unidades. Metragens e
                      potências são dados de projeto.{" "}
                    </b>
                  )}
                  Baixe o modelo do filtro e preencha quantidades acumuladas por
                  GUID. Marque aprovado somente para produção conferida. A
                  leitura substitui o arquivo anterior e não grava no Painel.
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
                <p role="status">{aviso}</p>
              </div>
            )}
            {pagina === "estilo" && (
              <>
                {" "}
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
                  {origens > 1 && (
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
              </>
            )}
            {pagina === "analise" && (
              <>
                {" "}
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
                      {total.medidos
                        ? numero(total.total) + " " + un
                        : "Sem dados"}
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
                      lista.some(
                        (e) => e.id !== undefined && !bloqueados.has(e.id),
                      )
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
                      · {total.medidos} de {candidatos.length} na classe
                      filtrada com medida única.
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
                      disabled={
                        !lista.some((e) => e.colide && e.id !== undefined)
                      }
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
                  lista.some(
                    (e) => perfis.get(e)?.disciplina === "Elétrica",
                  ) && (
                    <details>
                      <summary>Camadas elétricas</summary>
                      {ferramentas(lista)}
                    </details>
                  )}
              </>
            )}
            {coluna && (
              <>
                {!marcados && (
                  <FiltrosAtivos itens={trilha} limpar={limparTudo} />
                )}
                {isoladas && (
                  <div className="ex-nota ex-isolado">
                    <span>{num(isoladas.length)} no isolamento</span>
                    {!isolado && (
                      <button className="ex-link" onClick={sairIsolamento}>
                        Sair do isolamento
                      </button>
                    )}
                  </div>
                )}
                {marcados && (
                  <div className="ex-nota ex-isolado">
                    <span>
                      {num(n)} de {num(base.length)} selecionados
                    </span>
                    <button
                      className="ex-link"
                      disabled={!n}
                      onClick={() => alternar()}
                    >
                      Desmarcar
                    </button>
                  </div>
                )}
                <div className="ex-contagem">
                  <div role="status" aria-live="polite">
                    <b data-testid="contagem">{nResultados}</b>
                    {metros?.metros !== undefined ? (
                      <small>
                        {num(metros.metros)} m de projeto
                        {metros.medidos < n ? " · parcial" : ""}
                      </small>
                    ) : (
                      servico !== "elemento" &&
                      total.medidos > 0 && (
                        <small>
                          {numero(total.total)} {un}
                          {total.medidos < n ? " · parcial" : ""}
                        </small>
                      )
                    )}
                  </div>
                  {!marcados && !aberto && n > 1 && (
                    <label>
                      <select
                        aria-label="Agrupar por"
                        value={exibirGrupos ? modo : "pecas"}
                        onChange={(ev) => {
                          agruparPor(ev.target.value as typeof agrupar);
                          limpar();
                        }}
                      >
                        {agrupamentos.map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <ChevronDown />
                    </label>
                  )}
                </div>
                {f.dn && !categoria && !somenteTubos && n > 0 && (
                  <p className="ex-nota">
                    DN em qualquer entrada ou saída. Para somar metros, escolha
                    a classe Tubulações.
                  </p>
                )}
                {foraVista > 0 && (
                  <p className="ex-nota">
                    {num(foraVista)} fora da vista ou sem geometria. A contagem
                    inclui essas peças.
                  </p>
                )}
                {somenteTubos && (
                  <button
                    className="ex-acesso"
                    data-acao="materiais"
                    onClick={() => ir("materiais")}
                  >
                    <FileSpreadsheet />
                    Materiais dos tubos <ChevronRight />
                  </button>
                )}
                {!base.length && <SemResultado limpar={limparTudo} />}
                {eletrica && base.length > 0 && (
                  <>
                    {" "}
                    {ferramentas(lista)}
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
                              JSON.stringify(extra.fases) !==
                                JSON.stringify(fases)
                            )
                              ilustrar(lista, { ...extra, fases });
                          }}
                          revisao={revisao}
                          mudar={editarCarga}
                          dps={dps}
                          alternarDps={(k, v) =>
                            alterarDps((a) => ({ ...a, [k]: v }))
                          }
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
                  </>
                )}
                <ul className="ex-itens" aria-label="Resultados">
                  {exibirGrupos
                    ? ordenados.slice(0, limite).map(([nome, l]) => {
                        const Icone = iconeGrupo(l[0].classe, modo);
                        return (
                          <li key={nome}>
                            <button
                              className="ex-linha"
                              data-acao={"grupo:" + nome}
                              onClick={() => abrirGrupo(nome, l)}
                            >
                              <Icone aria-hidden />
                              <span>{nome}</span>
                              <b>{num(l.length)}</b>
                              <ChevronRight aria-hidden />
                            </button>
                          </li>
                        );
                      })
                    : loteAtual.slice(0, limite).map((e) => {
                        const t = tubo(e),
                          r = rede(e);
                        const bloqueado =
                          e.id !== undefined && bloqueados.has(e.id);
                        return (
                          <li key={e.exp}>
                            <button
                              className="ex-linha"
                              data-acao={"peca:" + e.exp}
                              aria-pressed={
                                marcados ? selecionados.has(e) : undefined
                              }
                              disabled={
                                !!marcados && !selecionados.has(e) && bloqueado
                              }
                              onClick={() =>
                                marcados ? alternar(e) : selecionar(e)
                              }
                            >
                              <span>
                                {r.dn && <b>{r.dn} · </b>}
                                {t ? e.tipo || e.nome : e.nome || e.tipo}
                                <small>
                                  {bloqueado
                                    ? "Fora da vista · "
                                    : e.id === undefined
                                      ? "Sem geometria · "
                                      : ""}
                                  {!t && r.sistema && `${r.sistema} · `}
                                  {r.comercial && `${r.comercial} · `}
                                  {e.local} · #{e.exp}
                                  {t?.comprimento !== undefined
                                    ? " · " + num(t.comprimento) + " m"
                                    : ""}
                                </small>
                              </span>
                              {marcados ? (
                                selecionados.has(e) ? (
                                  <Check />
                                ) : (
                                  <span className="ex-caixa" />
                                )
                              ) : (
                                <ChevronRight />
                              )}
                            </button>
                          </li>
                        );
                      })}
                </ul>
                {limite < (exibirGrupos ? grupos.size : base.length) && (
                  <button
                    className="ex-link"
                    onClick={() => expandir((n) => n + 30)}
                  >
                    Mostrar mais
                  </button>
                )}
                {cobertura && (
                  <p className="ex-nota" data-testid="cobertura">
                    {cobertura}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </div>
      {!atual && pagina === "filtros" && !faceta && (
        <footer className="ex-rodape">
          <Botao className="ex-principal" onClick={resultados}>
            Ver {nResultados}
          </Botao>
        </footer>
      )}
      {coluna && resumoAtivo && n > 0 && (
        <footer className="ex-rodape">
          <Botao
            className="ex-principal"
            disabled={semGeometria}
            onClick={realcar}
          >
            <Layers3 />
            Destacar
          </Botao>
          <Botao
            variante="contorno"
            disabled={!isolado && semGeometria}
            onClick={isolado ? sairIsolamento : () => restringir(lista, mapa)}
          >
            {isolado ? "Sair do isolamento" : "Isolar"}
          </Botao>
          {!marcados && !simulacao && (
            <Botao
              variante="contorno"
              onClick={verQuantidades}
              className="ex-quantificar"
              title="Levar filtro a Quantitativos"
              aria-label="Levar filtro a Quantitativos"
            >
              <Calculator />
              Quantificar
            </Botao>
          )}
        </footer>
      )}
    </aside>
  );
}

function FichaRede({ e }: { e: Elemento }) {
  const r = rede(e);
  if (!r.relevante) return null;
  return (
    <section className="ficha-dn">
      <b>{[r.dn, r.sistema].filter(Boolean).join(" · ")}</b>
      {r.comercial && <p>Bitola comercial: {r.comercial}</p>}
      {r.material && <p>{r.material}</p>}
      {r.fonte && <p>{r.fonte}</p>}
      {r.dns.length > 1 && (
        <p>Bitolas distintas da peça, sem indicar ordem ou número de saídas.</p>
      )}
      {r.origemSistema && <p>Campo de origem: {r.origemSistema}</p>}
      {r.aviso && <p className="alerta">Conferir: {r.aviso}</p>}
    </section>
  );
}
