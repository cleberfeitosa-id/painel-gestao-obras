"use client";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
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

type Fonte = { hash: string; nome: string; doc: pdfjs.PDFDocumentProxy };
type Pagina = {
  tela: HTMLCanvasElement;
  pagina: pdfjs.PDFPageProxy;
  vista: ReturnType<pdfjs.PDFPageProxy["getViewport"]>;
};
type Contexto = {
  selecao: SelecaoPlanta;
  modelo: string;
  ambiente: CenaPlanta;
  itens: Elemento[];
  escopo: string;
};
const nivelDe = (e: Elemento) =>
  e.nivel || (e.cota !== undefined ? e.local : "");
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
      definir({ hash, nome: f instanceof File ? f.name : f.nome, doc });
    } catch {
      avisar("Confira o PDF e o acesso à planta. Use até 50 MiB e sem senha.");
    } finally {
      if (pedido === sequencia.current) carregar(false);
    }
  }
  return (
    <section
      className="consulta vidro planta-ifc"
      aria-label="Alinhamento da planta"
    >
      <header>
        <Layers />
        <h2>Planta 2D</h2>
        <button onClick={ctx.ambiente.topo}>Vista superior</button>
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
        <select value={nivel} onChange={(e) => escolher(e.target.value)}>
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
  const [confirmado, confirmar] = useState(false);
  const [zoom, ampliar] = useState(1);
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
  const [multipla, multiplicar] = useState(false);
  const [indice, focar] = useState(-1);
  const [lendo, ler] = useState(false);
  const quadro = useRef<HTMLDivElement>(null);
  const camada = useRef<ReturnType<typeof projetarPagina> | null>(null);
  const [proposta, propor] = useState<ReturnType<typeof proporRegistro>>();
  const ajuste = useMemo(() => {
    if (proposta) return proposta.resultado;
    if (pares.length < 2) return;
    try {
      return conferirAlinhamento(pares);
    } catch {
      return null;
    }
  }, [pares, proposta]);
  const ativo = confirmado && !!ajuste?.valido && !!nivel;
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
    camada.current?.configurar(visivel, opacidade, atraves);
  }, [ajuste, opacidade, visivel, atraves]);
  useEffect(() => {
    const pontos = pares.map((p) => p.ifc);
    if (simbolos[indice] && ajuste)
      pontos.push(
        transformar(ajuste.pdfParaIfc, { ...simbolos[indice].ancora, z: 0 }),
      );
    return marcarNaCena(ambiente.cena, pontos);
  }, [ambiente, pares, indice, simbolos, ajuste]);
  const aoClicar = useEffectEvent((item: Elemento, p: PontoPdf) => {
    projetar(undefined);
    filtrar("");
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
    return ambiente.capturar((p, item) => {
      if (!p) {
        avisar("Clique sobre uma superfície do modelo.");
        return;
      }
      if (pendente) {
        if (nivel && (!item || nivelDe(item) !== nivel)) {
          avisar("Escolha uma peça do pavimento selecionado.");
          return;
        }
        registrar([
          ...pares,
          {
            pdf: pendente,
            ifc: { x: p.x, y: -p.z, z: pares[0]?.ifc.z ?? p.y },
          },
        ]);
        marcar(undefined);
        avisar("");
        mostrar(true);
      } else if (ativo && item) {
        aoClicar(item, { x: p.x, y: -p.z });
      } else avisar("Marque primeiro um ponto no PDF.");
    });
  }, [ambiente, pendente, pares, pareceres, ativo, nivel]);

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
        ambiente.topo();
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
    else if (pendente) marcar(undefined);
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
    focar(i);
    ambiente.selecionar(pareceres[i]?.item);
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
          {confirmado
            ? "Alinhamento conferido"
            : proposta
              ? "Prévia pelas luminárias"
              : pendente
                ? "Agora clique no IFC"
                : pares.length === 3
                  ? "Marque o ponto de controle"
                  : "Marque no PDF e no IFC"}
        </b>
        <button
          aria-label="Reduzir PDF"
          disabled={zoom === 1}
          onClick={() => ampliar(zoom / 2)}
        >
          <Minus />
        </button>
        {zoom}×
        <button
          aria-label="Ampliar PDF"
          disabled={zoom === 32}
          onClick={() => ampliar(zoom * 2)}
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
          ) : !simbolos.length ? (
            <small>Clique em uma peça no IFC</small>
          ) : (
            multipla && <small>Clique no PDF ou IFC</small>
          )}
        </div>
      )}
      <div className="janela-pdf">
        <div
          className="pagina-pdf"
          style={{ width: zoom * 100 + "%" }}
          onClick={(e) => {
            if (confirmado || proposta || lendo || pares.length >= 24) return;
            const r = e.currentTarget.getBoundingClientRect();
            const [x, y] = vista.convertToPdfPoint(
              ((e.clientX - r.left) / r.width) * vista.width,
              ((e.clientY - r.top) / r.height) * vista.height,
            );
            marcar({ x, y });
            avisar("");
          }}
        >
          <div ref={quadro} />
          {pares.map(({ pdf }, i) => (
            <i key={i} style={posicao(pdf)}>
              {i + 1}
            </i>
          ))}
          {pendente && <i style={posicao(pendente)}>+</i>}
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
      <div className="linha">
        <small>
          {proposta
            ? proposta.pares.length -
              proposta.resultado.nControle +
              " luminárias · " +
              proposta.resultado.nControle +
              " controles"
            : pares.length + " pares · cota pelo primeiro clique IFC"}
        </small>
        <button
          disabled={lendo || (!proposta && !pares.length && !pendente)}
          onClick={desfazer}
        >
          <Undo2 />
          {confirmado ? "Revisar" : "Desfazer"}
        </button>
      </div>
      {!!nivel && !proposta && !pares.length && !pendente && (
        <label className="arquivo primario">
          {lendo ? "Calculando…" : "Sugerir por luminárias · HVU-4"}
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
      )}
      {!confirmado && !proposta && (
        <p>
          Use três pontos afastados e fora de linha. O quarto par confere o
          ajuste. Ao acrescentar pares, só o último fica fora do cálculo.
        </p>
      )}
      {pares.length > 0 && !confirmado && !pendente && (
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
      {ajuste === null && (
        <p role="alert">
          Referências inválidas ou repetidas. Desfaça o último par.
        </p>
      )}
      {ajuste && (
        <>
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
          <div className="diagnostico" data-valido={ajuste.valido}>
            <b>
              {ajuste.valido ? "Dentro da tolerância" : "Prévia"} ·{" "}
              {ajuste.controle === undefined
                ? "sem controle"
                : "controle " + centimetros(ajuste.controle)}
            </b>
            <p>
              RMS {centimetros(ajuste.rms)} · máximo{" "}
              {centimetros(ajuste.maximo)}
            </p>
            <details>
              <summary>Resíduos e critérios</summary>
              <p>Pico dos controles · {centimetros(ajuste.picoControle)}</p>
              {ajuste.erros.map((e, i) => (
                <p key={i}>
                  Par {i + 1} · {centimetros(e)}
                </p>
              ))}
              <p>
                Distância ≥ 2 m e afastamento da linha &gt; 30 cm. RMS e
                controle até 4 cm, máximo do ajuste até 8 cm.
              </p>
            </details>
          </div>
          {!confirmado && (
            <button
              className="primario"
              disabled={!ajuste.valido || !!pendente}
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
              O plano livre permite apenas a prévia. Escolha um pavimento antes
              de alinhar para conferir símbolos.
            </p>
          )}
        </>
      )}
      {ativo && (
        <>
          {!proposta && (
            <label className="arquivo primario">
              {lendo ? "Conferindo…" : "Ler símbolos · HVU-4"}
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
                      ver(
                        proximo
                          ? pareceres.findIndex((r) => r.estado === proximo)
                          : -1,
                      );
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
                      <option key={i} value={i}>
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
        </>
      )}
      {aviso && <p role="status">{aviso}</p>}
    </>
  );
}
