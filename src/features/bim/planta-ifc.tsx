"use client";
import { extrairVerticesVetoriaisPdf } from "@/components/compatibilizacao/vetores-pdf";
import { nivelDe } from "@/features/bim/vista-modelo";
import { VistasModelo } from "@/features/bim/comandos-ifc";
import { indiceVertices } from "@/features/bim/snap-planta";
import {
  useLayoutEffect,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Minus,
  Plus,
  Undo2,
  X,
} from "lucide-react";
import { z } from "zod";
import type {
  OrigemPdf,
  SelecaoPlanta,
} from "@/features/bim/selecao-integrada";
import { pdfjs } from "@/components/plantas/pdfjs";
import { renovarUrlPlanta } from "@/app/(protegido)/obras/[id]/plantas/acoes";
import { proporRegistro } from "@/features/bim/referencias-hvu";
import { hashIfc } from "@/features/bim/arquivo-ifc";
import {
  conferirAlinhamento,
  transformar,
  type Controle,
} from "@/features/bim/alinhamento";
import {
  marcarNaCena,
  projetarPagina,
  type CenaPlanta,
} from "@/features/bim/camada-planta";
import {
  lerSimbolos,
  compararSimbolos,
  familiaEletrica,
  type Simbolo,
  type Parecer,
} from "@/features/bim/simbolos-planta";
import type { Elemento } from "@/features/bim/quantitativos";
import type { PontoPdf } from "@/lib/supabase/database.types";

import type { MapaPlanta } from "@/features/bim/tarefas-existentes";
type Fonte = {
  id?: string;
  hash: string;
  nome: string;
  doc: pdfjs.PDFDocumentProxy;
};
type Pagina = {
  tela: HTMLCanvasElement;
  pagina: pdfjs.PDFPageProxy;
  vista: ReturnType<pdfjs.PDFPageProxy["getViewport"]>;
};
type Contexto = {
  bloqueados: ReadonlySet<number>;
  registrarMapa: (mapa?: MapaPlanta) => void;
  modoVista: string;
  alinhar: (ativo: boolean) => void;
  multipla: boolean;
  multiplicar: (b: boolean) => void;
  selecao: SelecaoPlanta;
  modelo: string;
  ambiente: CenaPlanta;
  itens: Elemento[];
  escopo: string;
};
const ponto = z.object({ x: z.number(), y: z.number() });
const registro = z
  .array(z.object({ pdf: ponto, ifc: ponto.extend({ z: z.number() }) }))
  .min(4)
  .max(24);

export default function PlantaIfc({
  fechar,
  plantas,
  ...ctx
}: Contexto & { plantas: { id: string; nome: string }[]; fechar: () => void }) {
  const [fonte, definir] = useState<Fonte>();
  const [n, paginar] = useState(1);
  const [erro, avisar] = useState("");
  const [ocupado, carregar] = useState(false);
  const sequencia = useRef(0);
  useEffect(
    () => () => {
      sequencia.current++;
    },
    [],
  );
  useEffect(
    () => () => {
      void fonte?.doc.destroy();
    },
    [fonte],
  );
  async function abrir(f: File | { nome: string; id: string }) {
    const pedido = ++sequencia.current;
    carregar(true);
    avisar("");
    try {
      let arquivo: Blob;
      if (f instanceof File) arquivo = f;
      else {
        const r = await renovarUrlPlanta(f.id);
        if (!("url" in r)) throw Error();
        const resposta = await fetch(r.url, { cache: "no-store" });
        if (!resposta.ok) throw Error();
        arquivo = await resposta.blob();
      }
      if (!arquivo.size || arquivo.size > 50 * 1024 ** 2) throw Error();
      const data = await arquivo.arrayBuffer();
      const hash = await hashIfc(data);
      if (pedido !== sequencia.current) return;
      const doc = await pdfjs.getDocument({ data, isEvalSupported: false })
        .promise;
      if (pedido !== sequencia.current) {
        void doc.destroy();
        return;
      }
      paginar(1);
      definir({
        id: f instanceof File ? undefined : f.id,
        hash,
        nome: f instanceof File ? f.name : f.nome,
        doc,
      });
    } catch {
      avisar("Confira o PDF e o acesso à planta. Use até 50 MiB e sem senha.");
    } finally {
      if (pedido === sequencia.current) carregar(false);
    }
  }
  return (
    <section className="consulta vidro planta-ifc" aria-label="Planta 2D">
      <header>
        <Layers />
        <h2>{ctx.modoVista === "sobrepor" ? "Sobreposição" : "Planta 2D"}</h2>
        {ctx.modoVista !== "planta" && (
          <VistasModelo orientar={ctx.ambiente.orientar} />
        )}
        <button aria-label="Fechar planta" onClick={fechar}>
          <X />
        </button>
      </header>
      <div className="rolagem-planta">
        <div className="linha">
          <label className="arquivo primario">
            {ocupado ? "Lendo…" : fonte ? "Trocar PDF" : "Abrir PDF"}
            <input
              type="file"
              accept="application/pdf,.pdf"
              disabled={ocupado}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void abrir(f);
              }}
            />
          </label>
          {plantas.length > 0 && (
            <select
              value=""
              disabled={ocupado}
              aria-label="Planta da obra"
              onChange={(e) => {
                const p = plantas.find((p) => p.id === e.target.value);
                if (p) void abrir(p);
              }}
            >
              <option value="">Plantas da obra</option>
              {plantas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          )}
        </div>
        {erro && <p role="alert">{erro}</p>}
        {!fonte ? (
          <p>
            Escolha uma planta do mesmo pavimento e revisão. O arquivo local
            fica neste navegador.
          </p>
        ) : (
          <>
            <div className="linha">
              <strong title={fonte.nome}>{fonte.nome}</strong>
              <button
                aria-label="Página anterior"
                disabled={n <= 1}
                onClick={() => paginar(n - 1)}
              >
                <ChevronLeft />
              </button>
              {n}/{fonte.doc.numPages}
              <button
                aria-label="Próxima página"
                disabled={n >= fonte.doc.numPages}
                onClick={() => paginar(n + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            <Folha key={fonte.hash + ":" + n} {...ctx} fonte={fonte} n={n} />
          </>
        )}
      </div>
    </section>
  );
}

function Folha({ n, fonte, ...ctx }: Contexto & { n: number; fonte: Fonte }) {
  const registrarMapa = ctx.registrarMapa;
  const [folha, exibir] = useState<Pagina>();
  const [erro, falhar] = useState(false);
  const [nivel, escolher] = useState("");
  const niveis = useMemo(
    () => [...new Set(ctx.itens.map(nivelDe).filter(Boolean))].sort(),
    [ctx.itens],
  );
  useEffect(() => {
    let ativa = true;
    let tarefa: pdfjs.RenderTask | undefined;
    async function render() {
      const pagina = await fonte.doc.getPage(n);
      if (!ativa) return;
      const base = pagina.getViewport({ scale: 1 });
      const vista = pagina.getViewport({
        scale: Math.min(5, 4096 / Math.max(base.width, base.height)),
      });
      const tela = document.createElement("canvas");
      tela.width = Math.ceil(vista.width);
      tela.height = Math.ceil(vista.height);
      tarefa = pagina.render({ canvas: tela, viewport: vista });
      await tarefa.promise;
      if (ativa) exibir({ tela, vista, pagina });
    }
    void render().catch(() => {
      if (ativa) falhar(true);
    });
    return () => {
      ativa = false;
      tarefa?.cancel();
    };
  }, [fonte, n]);
  useEffect(() => {
    if (!folha || !fonte.id) return;
    const v = folha.pagina.getViewport({ scale: 1 });
    registrarMapa({
      planta: fonte.id,
      pagina: n,
      hash: fonte.hash,
      converter(x, y) {
        const [u, t] = v.convertToViewportPoint(x, y);
        return { x: u, y: v.height - t };
      },
    });
    return () => registrarMapa();
  }, [folha, fonte, n, registrarMapa]);
  if (!folha)
    return (
      <p role="status">
        {erro ? "Falha ao desenhar a página." : "Preparando a página…"}
      </p>
    );
  const chave = ["planta-v1", ctx.escopo, fonte.hash, n, nivel].join(":");
  return (
    <>
      <label className="linha">
        Pavimento
        <select
          aria-label="Pavimento"
          value={nivel}
          onChange={(e) => escolher(e.target.value)}
        >
          <option value="">Plano livre · só visual</option>
          {niveis.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <Registro
        key={chave}
        {...ctx}
        folha={folha}
        nivel={nivel}
        chave={chave}
        hash={fonte.hash}
      />
    </>
  );
}

function restaurar(chave: string) {
  try {
    const pares = registro.parse(
      JSON.parse(localStorage.getItem(chave) ?? "null"),
    );
    if (conferirAlinhamento(pares).valido) return pares;
  } catch {}
  return [];
}
function centimetros(m: number) {
  return (
    (100 * m).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " cm"
  );
}

function Registro({
  modoVista,
  bloqueados,
  alinhar,
  multipla,
  multiplicar,
  ambiente,
  folha,
  nivel,
  chave,
  hash,
  modelo,
  selecao,
  itens,
}: Contexto & { folha: Pagina; nivel: string; chave: string; hash: string }) {
  const { tela, vista, pagina } = folha;
  const [pares, registrar] = useState<Controle[]>(() => restaurar(chave));
  const [pendente, marcar] = useState<PontoPdf>();
  const [revisando, revisarPar] = useState<number>();
  function cancelarCaptura() {
    marcar(undefined);
    revisarPar(undefined);
    avisar("");
  }
  const [confirmado, confirmar] = useState(false);
  const [zoom, ampliar] = useState(1);
  const janela = useRef<HTMLDivElement>(null);
  const ancora = useRef<{ x: number; y: number; u: number; v: number } | null>(
    null,
  );
  const [snap, ativarSnap] = useState(true);
  const [vertice, realcar] = useState<PontoPdf>();
  const [vertices, guardar] = useState<PontoPdf[]>();
  const maisProximo = useMemo(() => indiceVertices(vertices ?? []), [vertices]);
  const base = useMemo(() => pagina.getViewport({ scale: 1 }), [pagina]);
  const [opacidade, dosar] = useState(55);
  const [visivel, mostrar] = useState(true);
  const [atraves, raioX] = useState(true);
  const [aviso, avisar] = useState("");
  const [simbolos, detectar] = useState<Simbolo[]>([]);
  const [pareceres, avaliar] = useState<Parecer[]>([]);
  const [filtro, filtrar] = useState("");
  const contagem = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const r of pareceres)
      mapa.set(r.estado, (mapa.get(r.estado) ?? 0) + 1);
    return [...mapa.entries()].sort((a, b) => a[1] - b[1]);
  }, [pareceres]);
  const noModelo = modoVista === "lado" || modoVista === "sobrepor";
  const importavel =
    pagina.rotate === 0 && pagina.view.join() === "0,0,2384,1684";
  const podePropor = useMemo(() => {
    if (!importavel || !nivel) return false;
    // O ensaio automatico exige ao menos 12 pares de luminarias distintas.
    let luminarias = 0;
    for (const e of itens) {
      if (
        e.id !== undefined &&
        !e.colide &&
        nivelDe(e) === nivel &&
        familiaEletrica(e) === "Iluminação" &&
        ++luminarias >= 12
      )
        return true;
    }
    return false;
  }, [importavel, nivel, itens]);
  const idsFiltrados = useMemo(
    () =>
      filtro
        ? new Set(
            pareceres.flatMap((p) =>
              p.estado === filtro && p.item?.id !== undefined
                ? [p.item.id]
                : [],
            ),
          )
        : undefined,
    [filtro, pareceres],
  );
  useLayoutEffect(() => {
    if (!noModelo) return;
    ambiente.filtrarPlanta(nivel, idsFiltrados);
  }, [ambiente, nivel, idsFiltrados, noModelo]);
  // Nao zerar o pavimento nem girar a camera quando so muda o filtro de simbolos.
  useLayoutEffect(() => {
    if (noModelo) return () => ambiente.filtrarPlanta("");
  }, [ambiente, noModelo]);
  const [ajustando, ajustar] = useState(false);
  const [indice, focar] = useState(-1);
  const [lendo, ler] = useState(false);
  const quadro = useRef<HTMLDivElement>(null);
  const camada = useRef<ReturnType<typeof projetarPagina> | null>(null);
  const [proposta, propor] = useState<ReturnType<typeof proporRegistro>>();
  const { ajuste, erroAjuste } = useMemo(() => {
    if (proposta) return { ajuste: proposta.resultado };
    if (pares.length < 2) return {};
    try {
      return { ajuste: conferirAlinhamento(pares) };
    } catch (erro) {
      return {
        erroAjuste:
          erro instanceof Error ? erro.message : "Revise as referências.",
      };
    }
  }, [pares, proposta]);
  const capturando = !!pendente || revisando !== undefined;
  const podeConfirmar = !!ajuste?.valido && !capturando && !lendo;
  const ativo = confirmado && !!ajuste?.valido && !!nivel;
  const editando = ajustando && modoVista === "lado";
  useEffect(() => {
    if (!editando || !snap || vertices) return;
    let vigente = true;
    void extrairVerticesVetoriaisPdf(pagina)
      .then((v) => {
        if (vigente) guardar(v);
      })
      .catch(() => {
        if (vigente) guardar([]);
      });
    return () => {
      vigente = false;
    };
  }, [editando, pagina, snap, vertices]);
  function pontoPagina(e: React.MouseEvent<HTMLDivElement>, soVertice = false) {
    const r = e.currentTarget.getBoundingClientRect();
    const alvo = {
      x: ((e.clientX - r.left) / r.width) * base.width,
      y: ((r.bottom - e.clientY) / r.height) * base.height,
    };
    const v =
      snap && !e.altKey
        ? maisProximo(alvo, (10 * base.width) / r.width)
        : undefined;
    if (soVertice && !v) return;
    const p = v ?? alvo;
    const [x, y] = base.convertToPdfPoint(p.x, base.height - p.y);
    return { x, y };
  }
  function aproximar(fator: number, x?: number, y?: number) {
    const el = janela.current,
      folha = quadro.current?.parentElement;
    if (!el || !folha) return;
    const r = el.getBoundingClientRect(),
      p = folha.getBoundingClientRect();
    x ??= r.left + el.clientWidth / 2;
    y ??= r.top + el.clientHeight / 2;
    ancora.current = {
      x,
      y,
      u: (x - p.left) / p.width,
      v: (y - p.top) / p.height,
    };
    ampliar((z) => Math.max(1, Math.min(32, z * fator)));
    realcar(undefined);
  }
  useLayoutEffect(() => {
    const el = janela.current,
      p = quadro.current?.parentElement?.getBoundingClientRect(),
      a = ancora.current;
    if (!el || !a || !p) return;
    el.scrollLeft += p.left + p.width * a.u - a.x;
    el.scrollTop += p.top + p.height * a.v - a.y;
    ancora.current = null;
  }, [zoom]);
  useEffect(() => {
    const el = janela.current!;
    const rodar = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 0 ? 1 : 16);
      aproximar(
        Math.exp(-Math.max(-150, Math.min(150, delta)) * 0.0025),
        e.clientX,
        e.clientY,
      );
    };
    el.addEventListener("wheel", rodar, { passive: false });
    return () => el.removeEventListener("wheel", rodar);
  }, []);

  useEffect(() => {
    alinhar(ativo);
    return () => alinhar(false);
  }, [ativo, alinhar]);
  const [projecao, projetar] = useState<{ item: Elemento; pdf: OrigemPdf }>();
  const mirado = selecao.verPeca;
  useEffect(() => {
    if (!mirado || !ativo) return;
    const i = pareceres.findIndex((p) => p.item === mirado.item);
    const pdf = mirado.pdf;
    const mesmaPagina = pdf?.hash === hash && pdf.pagina === pagina.pageNumber;
    const frame = requestAnimationFrame(() => {
      focar(i);
      filtrar("");
      projetar(i < 0 && mesmaPagina ? { item: mirado.item, pdf } : undefined);
      avisar(
        i < 0 && !mesmaPagina ? "Peça sem correspondência nesta página." : "",
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [mirado, pareceres, ativo, hash, pagina]);
  function alternarSimbolo(i: number) {
    const r = pareceres[i];
    if (r?.item?.id !== undefined && bloqueados.has(r.item.id)) {
      avisar("Peça oculta. Restaure a visibilidade antes de selecioná-la.");
      return;
    }
    if (!r?.item || r.estado !== "Conferir") {
      avisar(
        "Só pares individuais entram pelo PDF. Confira conjuntos diretamente no IFC.",
      );
      return;
    }
    selecao.alternarPeca(r.item, {
      hash,
      pagina: pagina.pageNumber,
      ...simbolos[i].pdf,
      origem: "simbolo",
    });
  }
  useEffect(() => {
    const alvo = quadro.current!;
    alvo.replaceChildren(tela);
    return () => {
      tela.remove();
    };
  }, [tela]);
  useEffect(() => {
    if (!ajuste) return;
    const area = proposta?.area;
    const [esq, topo] = area
      ? vista.convertToViewportPoint(area[0], area[3])
      : [0, 0];
    const [dir, base] = area
      ? vista.convertToViewportPoint(area[2], area[1])
      : [vista.width, vista.height];
    const cantos = [
      [esq, topo],
      [dir, topo],
      [dir, base],
      [esq, base],
    ].map(([u, v]) => {
      const [x, y] = vista.convertToPdfPoint(u, v);
      return { x, y };
    });
    const atual = projetarPagina(
      ambiente.cena,
      tela,
      cantos,
      ajuste.pdfParaIfc,
      [
        esq / vista.width,
        1 - topo / vista.height,
        dir / vista.width,
        1 - base / vista.height,
      ],
    );
    camada.current = atual;
    return () => {
      atual.destruir();
      camada.current = null;
    };
  }, [ajuste, ambiente, tela, vista, proposta]);
  useEffect(() => {
    camada.current?.configurar(
      visivel && modoVista === "sobrepor" && ativo,
      opacidade,
      atraves,
    );
  }, [ajuste, opacidade, visivel, atraves, modoVista, ativo, proposta]);
  useEffect(() => {
    if (modoVista === "3d") return;
    const pontos = editando ? pares.map((p) => p.ifc) : [];
    if (simbolos[indice] && ajuste)
      pontos.push(
        transformar(ajuste.pdfParaIfc, { ...simbolos[indice].ancora, z: 0 }),
      );
    return marcarNaCena(ambiente.cena, pontos);
  }, [ambiente, pares, indice, simbolos, ajuste, modoVista, editando]);
  const aoClicar = useEffectEvent((item: Elemento, p: PontoPdf) => {
    projetar(undefined);
    focar(-1);
    avisar("");
    if (!ajuste || nivelDe(item) !== nivel) {
      avisar("Escolha uma peça do pavimento selecionado.");
      return;
    }
    const i = pareceres.findIndex(
      (r) => r.item === item && r.estado === "Conferir",
    );
    if (i >= 0) {
      focar(i);
      if (multipla) alternarSimbolo(i);
      else ambiente.selecionar(item);
      return;
    }
    // O ponto atingido no IFC nao representa um simbolo detectado.
    const { x, y } = transformar(ajuste.ifcParaPdf, { ...p, z: 0 });
    const [u, v] = vista.convertToViewportPoint(x, y);
    if (u < 0 || v < 0 || u > vista.width || v > vista.height) {
      avisar("Ponto fora da página. Confira o alinhamento.");
      return;
    }
    const pdf: OrigemPdf = {
      x,
      y,
      hash,
      pagina: pagina.pageNumber,
      origem: "projecao",
    };
    projetar({ item, pdf });
    if (multipla) selecao.alternarPeca(item, pdf);
    else ambiente.selecionar(item);
  });
  useEffect(() => {
    if (!noModelo || (!(editando && pendente) && !ativo)) return;
    return ambiente.capturar(
      (p, item) => {
        if (!p) {
          avisar(
            "Ponto não encontrado. Clique na superfície visível ou aproxime o cursor de um vértice do IFC.",
          );
          return;
        }
        if (pendente && editando) {
          if (nivel && (!item || nivelDe(item) !== nivel)) {
            avisar("Escolha uma peça do pavimento selecionado.");
            return;
          }
          const par = {
            pdf: pendente,
            ifc: { x: p.x, y: -p.z, z: pares[0]?.ifc.z ?? p.y },
          };
          registrar(
            revisando === undefined
              ? [...pares, par]
              : pares.map((anterior, i) => (i === revisando ? par : anterior)),
          );
          cancelarCaptura();
          mostrar(true);
        } else if (ativo && item) {
          aoClicar(item, { x: p.x, y: -p.z });
        } else avisar("Marque primeiro um ponto no PDF.");
      },
      !!pendente && editando,
      snap,
    );
  }, [
    ambiente,
    pendente,
    revisando,
    pares,
    ativo,
    nivel,
    noModelo,
    editando,
    snap,
  ]);

  async function importar(f: File, automatico = false) {
    if ((!automatico && (!ativo || !ajuste)) || lendo) return;
    ler(true);
    avisar("");
    try {
      if (f.size > 20 * 1024 ** 2) throw Error();
      const json = JSON.parse(await f.text());
      const grupo = itens.flatMap((item) => {
        if (item.id === undefined || nivelDe(item) !== nivel) return [];
        const familia = familiaEletrica(item);
        return familia ? [{ item, familia, id: item.id }] : [];
      });
      const centros = grupo.length
        ? await ambiente.centros(grupo.map((g) => g.id))
        : [];
      const objetos = grupo.flatMap((g, i) =>
        centros[i] ? [{ ...g, centro: centros[i]! }] : [],
      );
      if (automatico) {
        const previa = proporRegistro(
          json,
          modelo,
          hash,
          pagina.pageNumber,
          pagina.view,
          pagina.rotate,
          objetos,
        );
        propor(previa);
        mostrar(true);
        ambiente.orientar("Superior");
        return;
      }
      if (!ajuste) return;
      const lista = lerSimbolos(
        json,
        hash,
        pagina.pageNumber,
        pagina.view,
        pagina.rotate,
        modelo,
      );
      avaliar(compararSimbolos(lista, objetos, ajuste.pdfParaIfc));
      filtrar("");
      detectar(lista);
      focar(-1);
      ambiente.selecionar();
      if (!objetos.length)
        avisar("Sem geometria elétrica compatível neste pavimento.");
    } catch {
      avisar(
        automatico
          ? "Confira vinculos.json, as revisões do IFC e PDF, a página e o pavimento do ensaio HVU-4."
          : "Confira base-local.json do HVU-4, o IFC, o PDF e a página.",
      );
    } finally {
      ler(false);
    }
  }
  function desfazer() {
    if (proposta && !confirmado) propor(undefined);
    else if (capturando) cancelarCaptura();
    else if (confirmado) {
      confirmar(false);
      projetar(undefined);
      multiplicar(false);
      filtrar("");
      detectar([]);
      avaliar([]);
      focar(-1);
      ambiente.selecionar();
    } else registrar(pares.slice(0, -1));
    avisar("");
  }
  function posicao(p: PontoPdf) {
    const [u, v] = vista.convertToViewportPoint(p.x, p.y);
    return {
      left: (u / vista.width) * 100 + "%",
      top: (v / vista.height) * 100 + "%",
    };
  }
  function ver(i: number) {
    const item = pareceres[i]?.item;
    if (item?.id !== undefined && bloqueados.has(item.id)) {
      avisar("Peça fora da vista. Confira os filtros e a visibilidade.");
      return;
    }
    focar(i);
    ambiente.selecionar(item);
    avisar("");
  }
  useEffect(() => {
    if (indice < 0 && !projecao) return;
    const marca = quadro.current?.parentElement?.querySelector(".escolhido");
    marca?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [indice, zoom, projecao]);
  return (
    <>
      <div className="linha">
        <b>
          {ativo
            ? "Alinhamento conferido"
            : !editando
              ? modoVista === "planta"
                ? "Leitura da planta"
                : "Comparação visual · sem alinhamento"
              : confirmado
                ? "Prévia em plano livre"
                : proposta
                  ? "Prévia pelas luminárias"
                  : revisando !== undefined
                    ? `Par ${revisando + 1} · clique no ${pendente ? "IFC" : "PDF"}`
                    : pendente
                      ? "Agora clique no IFC"
                      : ajuste?.valido
                        ? "Pronto para confirmar"
                        : pares.length >= 4
                          ? "Revise o alinhamento"
                          : pares.length === 3
                            ? "Marque o ponto de controle"
                            : "Marque no PDF e no IFC"}
        </b>
        <button
          aria-label="Reduzir PDF"
          disabled={zoom === 1}
          onClick={() => aproximar(0.5)}
        >
          <Minus />
        </button>
        {zoom.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}×
        <button
          aria-label="Ampliar PDF"
          disabled={zoom === 32}
          onClick={() => aproximar(2)}
        >
          <Plus />
        </button>
      </div>
      {ativo && (
        <div className="linha">
          <button
            aria-pressed={multipla}
            onClick={() => multiplicar(!multipla)}
          >
            Seleção múltipla
          </button>
          {!multipla &&
            indice >= 0 &&
            pareceres[indice]?.estado === "Conferir" && (
              <button onClick={() => alternarSimbolo(indice)}>
                {selecao.selecionadas.has(pareceres[indice].item!)
                  ? "Retirar"
                  : "Adicionar à seleção"}
              </button>
            )}
          {projecao && !multipla && (
            <button
              onClick={() => selecao.alternarPeca(projecao.item, projecao.pdf)}
            >
              {selecao.selecionadas.has(projecao.item)
                ? "Retirar peça IFC"
                : "Adicionar peça IFC"}
            </button>
          )}
          {projecao ? (
            <small>Ponto do IFC projetado · #{projecao.item.exp}</small>
          ) : modoVista === "planta" ? null : !simbolos.length ? (
            <small>Clique em uma peça no IFC</small>
          ) : (
            multipla && <small>Clique no PDF ou IFC</small>
          )}
        </div>
      )}
      {editando && !confirmado && (
        <div className="linha">
          <button aria-pressed={snap} onClick={() => ativarSnap(!snap)}>
            Snap PDF e IFC · {snap ? "ativo" : "livre"}
          </button>
          <small>
            {!snap
              ? "Ponto livre"
              : pendente
                ? "IFC · vértices e arestas · Alt para ignorar"
                : !vertices
                  ? "Lendo vértices…"
                  : vertices.length
                    ? "Vértices · Alt para ignorar"
                    : "PDF sem vetores · ponto livre"}
          </small>
        </div>
      )}
      {pendente && editando && aviso && (
        <p className="alerta" role="status">
          {aviso}
        </p>
      )}
      <div
        ref={janela}
        hidden={modoVista === "sobrepor"}
        className="janela-pdf"
      >
        <div
          className="pagina-pdf"
          onMouseMove={(e) => {
            if (editando && snap && !confirmado) realcar(pontoPagina(e, true));
          }}
          onMouseLeave={() => realcar(undefined)}
          style={{ width: zoom * 100 + "%" }}
          onClick={(e) => {
            if (
              !editando ||
              confirmado ||
              proposta ||
              lendo ||
              (pares.length >= 24 && revisando === undefined)
            )
              return;
            marcar(pontoPagina(e));
            realcar(undefined);
            avisar("");
          }}
        >
          <div ref={quadro} />
          {vertice && editando && snap && !confirmado && (
            <i
              style={{
                ...posicao(vertice),
                background: "transparent",
                border: "2px solid #049788",
                boxShadow: "0 0 0 1px white",
              }}
            />
          )}
          {editando &&
            pares.map(({ pdf }, i) => (
              <i key={i} data-revisando={i === revisando} style={posicao(pdf)}>
                {i + 1}
              </i>
            ))}
          {editando && pendente && <i style={posicao(pendente)}>+</i>}
          {ativo && projecao && (
            <i className="escolhido projecao-ifc" style={posicao(projecao.pdf)}>
              +
            </i>
          )}
          {ativo &&
            [...selecao.selecionadas].map(([e, pdf]) =>
              pdf?.origem === "projecao" &&
              pdf.hash === hash &&
              pdf.pagina === pagina.pageNumber &&
              projecao?.item !== e &&
              nivelDe(e) === nivel ? (
                <i key={e.guid} className="projecao-ifc" style={posicao(pdf)}>
                  ✓
                </i>
              ) : null,
            )}
          {simbolos.map(
            (s, i) =>
              (!filtro || pareceres[i].estado === filtro) && (
                <button
                  disabled={
                    pareceres[i].item?.id !== undefined &&
                    bloqueados.has(pareceres[i].item!.id!)
                  }
                  data-estado={pareceres[i].estado}
                  aria-pressed={
                    !!pareceres[i].item &&
                    selecao.selecionadas.has(pareceres[i].item!)
                  }
                  key={i}
                  className={"simbolo" + (i === indice ? " escolhido" : "")}
                  style={posicao(s.pdf)}
                  title={s.familia + " · " + (i + 1)}
                  onClick={() => {
                    projetar(undefined);
                    if (multipla) {
                      focar(i);
                      avisar("");
                      alternarSimbolo(i);
                    } else ver(i);
                  }}
                />
              ),
          )}
        </div>
      </div>
      {modoVista === "planta" && (
        <p>Para ajustar o alinhamento, use Lado a lado.</p>
      )}
      {modoVista === "lado" && (
        <details
          open={ajustando}
          onToggle={(e) => {
            ajustar(e.currentTarget.open);
            if (!e.currentTarget.open) cancelarCaptura();
          }}
        >
          <summary>Ajustar alinhamento</summary>
          <div className="linha">
            <small>
              {proposta
                ? proposta.pares.length -
                  proposta.resultado.nControle +
                  " luminárias · " +
                  proposta.resultado.nControle +
                  " controles"
                : (pares.length === 1 ? "1 par" : pares.length + " pares") +
                  " · cota pelo primeiro clique IFC"}
            </small>
            <button
              disabled={lendo || (!proposta && !pares.length && !pendente)}
              onClick={desfazer}
            >
              <Undo2 />
              {confirmado
                ? "Revisar"
                : capturando
                  ? "Cancelar marcação"
                  : "Desfazer"}
            </button>
          </div>
          {podePropor && !proposta && !pares.length && !pendente && (
            <details>
              <summary>Avançado · importar referências do HVU-4</summary>
              <p>
                Somente para o ensaio HVU-4. O arquivo vinculos.json propõe
                pares de luminárias desta prancha e revisão. Para alinhar
                manualmente, não é preciso importar nada.
              </p>
              <label className="arquivo primario">
                {lendo ? "Calculando…" : "Importar vinculos.json"}
                <input
                  type="file"
                  accept=".json"
                  disabled={lendo}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void importar(f, true);
                  }}
                />
              </label>
            </details>
          )}
          {!confirmado && !proposta && pares.length < 4 && (
            <p>
              Use três pares afastados e fora de linha. O quarto confere o
              ajuste sem participar dele.
            </p>
          )}
          <div
            className="diagnostico"
            data-valido={confirmado || podeConfirmar}
            role="status"
            id="diagnostico-alinhamento"
          >
            {capturando ? (
              <p>
                {revisando !== undefined
                  ? `Corrigindo o par ${revisando + 1}. `
                  : ""}
                Clique no{" "}
                {pendente ? "IFC para concluir o par" : "PDF e depois no IFC"}{" "}
                ou cancele a marcação.
              </p>
            ) : erroAjuste ? (
              <p>{erroAjuste}</p>
            ) : ajuste ? (
              <>
                <b>
                  {ajuste.valido
                    ? "Dentro da tolerância"
                    : "Ainda não é possível confirmar"}
                </b>
                {ajuste.bloqueios.map((texto) => (
                  <p key={texto}>{texto}</p>
                ))}
                <p>
                  Erro do ajuste (RMS) {centimetros(ajuste.rms)} · máximo{" "}
                  {centimetros(ajuste.maximo)}
                  {ajuste.controle !== undefined &&
                    ` · controle ${centimetros(ajuste.controle)}`}
                </p>
              </>
            ) : (
              <p>Faltam {4 - pares.length} pares para conferir.</p>
            )}
          </div>
          {ajuste && (
            <>
              {!confirmado && (
                <button
                  className="primario"
                  aria-describedby="diagnostico-alinhamento"
                  disabled={!podeConfirmar}
                  onClick={() => {
                    confirmar(true);
                    if (proposta) {
                      detectar(proposta.simbolos);
                      avaliar(
                        compararSimbolos(
                          proposta.simbolos,
                          proposta.objetos,
                          proposta.resultado.pdfParaIfc,
                        ),
                      );
                      avisar(
                        "Prévia aceita nesta sessão. Para repetir, abra o mesmo lote.",
                      );
                      return;
                    }
                    avisar("Referências guardadas neste navegador.");
                    try {
                      localStorage.setItem(chave, JSON.stringify(pares));
                    } catch {
                      avisar("Ajuste disponível só nesta sessão.");
                    }
                  }}
                >
                  {proposta
                    ? "Confirmar alinhamento desta sessão"
                    : "Confirmar e guardar alinhamento local"}
                </button>
              )}
              {confirmado && !nivel && (
                <p>
                  O plano livre permite apenas a prévia. Escolha um pavimento
                  antes de alinhar para conferir símbolos.
                </p>
              )}
            </>
          )}
          {!!(proposta || pares.length) && (
            <details
              className="pares-ifc"
              open={!podeConfirmar && !confirmado && pares.length >= 4}
            >
              <summary>
                {confirmado || proposta
                  ? "Conferir pares"
                  : "Conferir e corrigir pares"}
              </summary>
              <p>
                O último par manual é o controle. Limites: RMS e controle até 4
                cm, máximo do ajuste até 8 cm.
              </p>
              {proposta && (
                <p>
                  Pico dos controles:{" "}
                  {centimetros(proposta.resultado.picoControle)}
                </p>
              )}
              {(proposta?.pares ?? pares).map((par, i, lista) => (
                <div key={i} className="par-ifc">
                  <span>
                    <b>
                      {i + 1} ·{" "}
                      {i >=
                      lista.length -
                        (ajuste?.nControle ?? (lista.length >= 4 ? 1 : 0))
                        ? "Controle"
                        : "Ajuste"}
                    </b>{" "}
                    {ajuste ? centimetros(ajuste.erros[i]) : ""}
                  </span>
                  {!confirmado && !proposta && (
                    <>
                      <button
                        disabled={capturando}
                        aria-label={`Remarcar par ${i + 1}`}
                        onClick={() => {
                          revisarPar(i);
                          avisar("");
                          janela.current?.scrollIntoView({ block: "nearest" });
                        }}
                      >
                        Refazer par
                      </button>
                      <button
                        disabled={capturando}
                        aria-label={`Corrigir só IFC do par ${i + 1}`}
                        onClick={() => {
                          revisarPar(i);
                          marcar(par.pdf);
                          avisar("");
                        }}
                      >
                        Só IFC
                      </button>
                    </>
                  )}
                </div>
              ))}
            </details>
          )}
          {pares.length > 0 && !confirmado && !capturando && (
            <button
              onClick={() => {
                try {
                  localStorage.removeItem(chave);
                } catch {
                  avisar("Não foi possível remover o ajuste guardado.");
                  return;
                }
                registrar([]);
                avisar("Ajuste local removido.");
              }}
            >
              Limpar referências deste plano
            </button>
          )}
        </details>
      )}
      {modoVista === "sobrepor" && ativo && (
        <div className="linha">
          <button aria-pressed={visivel} onClick={() => mostrar(!visivel)}>
            Camada
          </button>
          <input
            type="range"
            aria-label="Opacidade da planta"
            value={opacidade}
            min="5"
            max="100"
            onChange={(e) => dosar(Number(e.target.value))}
          />
          {opacidade}%
          <button aria-pressed={atraves} onClick={() => raioX(!atraves)}>
            Raio X
          </button>
        </div>
      )}
      {ativo && importavel && (
        <details>
          <summary>
            Revisar divergências ·{" "}
            {pareceres.length
              ? pareceres.filter((r) => r.estado !== "Conferir").length
              : "ler símbolos"}
          </summary>
          {!proposta && (
            <>
              <p>
                Ensaio HVU-4: base-local.json contém os símbolos detectados para
                comparar com as peças desta revisão.
              </p>
              <label className="arquivo primario">
                {lendo ? "Conferindo…" : "Importar base-local.json"}
                <input
                  type="file"
                  accept=".json"
                  disabled={lendo}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void importar(f);
                  }}
                />
              </label>
            </>
          )}
          {simbolos.length > 0 && (
            <>
              <p>
                {simbolos.length} símbolos ·{" "}
                {pareceres.filter((r) => r.estado === "Conferir").length}{" "}
                sugestões individuais. Selecione um símbolo ou uma peça no
                modelo.
              </p>
              <div className="filtros">
                {contagem.map(([estado, total]) => (
                  <button
                    key={estado}
                    aria-pressed={filtro === estado}
                    onClick={() => {
                      const proximo = filtro === estado ? "" : estado;
                      filtrar(proximo);
                      projetar(undefined);
                      focar(-1);
                      avisar("");
                    }}
                  >
                    {estado} · {total}
                  </button>
                ))}
              </div>
              <select
                aria-label="Símbolo detectado"
                value={indice}
                onChange={(e) => ver(Number(e.target.value))}
              >
                <option value={-1}>Escolha uma ocorrência</option>
                {simbolos.map(
                  (s, i) =>
                    (!filtro || pareceres[i].estado === filtro) && (
                      <option
                        key={i}
                        value={i}
                        disabled={
                          pareceres[i].item?.id !== undefined &&
                          bloqueados.has(pareceres[i].item!.id!)
                        }
                      >
                        {i + 1} · {s.familia} · {pareceres[i].estado}
                      </option>
                    ),
                )}
              </select>
              {indice >= 0 && (
                <p>
                  {simbolos[indice].regra} · legenda {simbolos[indice].linha} ·{" "}
                  {simbolos[indice].qtd} un.{" "}
                  {pareceres[indice].item && (
                    <>
                      {" "}
                      · {pareceres[indice].item?.nome} ·{" "}
                      {centimetros(pareceres[indice].distancia!)} ·{" "}
                      {pareceres[indice].item?.guid}
                    </>
                  )}
                </p>
              )}
              <small>
                Centros geométricos em planta. Apenas conferência, sem criar
                vínculos ou somar quantidades.
              </small>
            </>
          )}
        </details>
      )}
      {aviso && !(pendente && editando) && <p role="status">{aviso}</p>}
    </>
  );
}
