"use client";

import "./planta-ifc.css";
import "./espaco-ifc.css";

import {
  ajustarEnquadramento,
  nucleoDaObra,
} from "@/features/bim/enquadramento";
import {
  gruposPorRede,
  semEstilo,
  type Rede,
} from "@/features/bim/cores-modelo";
import { prepararPaleta } from "@/features/bim/paleta-redes";
import { prepararSnap } from "@/features/bim/captura-ifc";
import {
  foraDaVista,
  idsParaIsolar,
  orientacoes,
  primeiroVisivel,
  type Orientacao,
  type RecorteCena,
} from "@/features/bim/vista-modelo";
import type { MapaPlanta } from "@/features/bim/tarefas-existentes";
import type { CenaPlanta, Captura } from "@/features/bim/camada-planta";
import { SelecaoObra } from "@/features/bim/selecao-obra";
import {
  recuperarSelecao,
  unirSelecao,
  type Escolhida,
  type EquipeIfc,
  type Retomada,
  type OrigemPdf,
} from "@/features/bim/selecao-integrada";
import { erroArquivoIfc, hashIfc } from "@/features/bim/arquivo-ifc";
import { guardarCacheIfc, lerCacheIfc } from "@/features/bim/cache-ifc";
import {
  desempacotarIfc,
  type EntradaIfc,
  type LeituraIfc,
} from "@/features/bim/derivado-ifc";
import { useMemo, useEffect, useEffectEvent, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import type { Servico } from "@/features/bim/execucao";
import {
  LodMode,
  RenderedFaces,
  FragmentsModels,
  type SpatialTreeItem,
} from "@thatopen/fragments";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { PanelsTopLeft, Calculator, X, ChevronsUpDown } from "lucide-react";
import {
  BarraSelecao,
  ComandosIfc,
  ListaSelecao,
  type Painel,
  type Vista,
  type Interacao,
} from "@/features/bim/comandos-ifc";
import { AreaIfc, type Retangulo } from "@/features/bim/area-ifc";
import { nomesEscopo, type EscopoPecas } from "@/features/bim/escopo-trabalho";
import { RelatorioImportacao } from "@/features/bim/relatorio-importacao";
import type { Relatorio } from "@/features/bim/relatorio";
import type { Elemento } from "@/features/bim/quantitativos";
import Consulta, { type Cores } from "@/features/bim/consulta";
import { camadaEletrica, type Camada } from "@/features/bim/camada-eletrica";
import { navegacao, type Modo } from "@/features/bim/navegacao";

const PlantaIfc = dynamic(() => import("@/features/bim/planta-ifc"), {
  ssr: false,
});

const PainelOrcamento = dynamic(
  () => import("@/features/bim/painel-orcamento"),
  {
    ssr: false,
    loading: () => (
      <div className="consulta vidro" role="status">
        <header>Abrindo orçamento…</header>
      </div>
    ),
  },
);

export default function Visualizador({
  somenteModelo,
  arquivos,
  compatibilizar,
  equipe = [],
  retomar,
  plantas,
  obra,
  podeOrcar,
  arquivo,
  escopo,
}: {
  somenteModelo?: boolean;
  arquivos: React.ReactNode;
  compatibilizar: (sha: string) => React.ReactNode;
  equipe?: EquipeIfc;
  retomar?: Retomada;
  plantas?: { id: string; nome: string }[];
  obra: { id: string; nome: string };
  podeOrcar: boolean;
  arquivo: EntradaIfc;
  escopo: string;
}) {
  const captura = useRef<{ f: Captura; ponto: boolean; snap: boolean } | null>(
    null,
  );
  const [capturando, indicarCaptura] = useState(false);
  const [mascara, definirMascara] = useState<RecorteCena>({
    ocultos: new Set(),
  });
  const [bloqueados, bloquear] = useState<ReadonlySet<number>>(new Set());
  const [folha, registrarMapa] = useState<MapaPlanta>();
  const [ambiente, integrar] = useState<CenaPlanta>();
  const [grupo, definirGrupo] = useState<Escolhida[]>([]);
  const [tarefa, definirTarefa] = useState<Retomada>();
  const [verPeca, mirar] = useState<Escolhida>();
  const [vista, ver] = useState<Vista>("3d");
  const [carregouPlanta, carregarPlanta] = useState(false);
  const [alinhado, alinhar] = useState(false);
  const [interacao, interagir] = useState<Interacao>("inspecionar");
  const [busca, buscar] = useState("");
  const [regra, definirRegra] = useState<Servico>("elemento");
  const [conjunto, escolherConjunto] = useState<EscopoPecas>("selecao");
  const [anterior, memorizar] = useState<{
    grupo: Escolhida[];
    tarefa?: Retomada;
  }>();
  const [corte, recortar] = useState(100);
  const [expandido, expandir] = useState(false);
  const arrastePainel = useRef<number | null>(null);
  const [aparencia, mostrarAparencia] = useState({
    integral: true,
    colorir: false,
    redes: [] as Rede[],
  });
  const comandos = useRef<{
    enquadrar: (tudo: boolean) => void;
    aparencia: (integral: boolean, colorir: boolean) => void;
    paraIsolar: (itens: Elemento[]) => Set<number>;
    alterarVista: (r: Partial<RecorteCena>) => void;
    lembrar: () => void;
    anterior: () => void;
    corte: (p: number) => void;
    area: (r: Retangulo) => void;
  }>(null);

  const [itens, listar] = useState<Elemento[]>([]);
  const pedidoOrcamento = useSearchParams().get("orcamento") || undefined;
  const [orcamento, escolherOrcamento] = useState(pedidoOrcamento);
  const [recorte, orcar] = useState<{
    escopo: EscopoPecas;
    itens?: Elemento[];
    servico: Servico;
  } | null>(
    podeOrcar && pedidoOrcamento
      ? { servico: "elemento", escopo: "modelo" }
      : null,
  );
  const [sha, identificar] = useState("");
  const [apontado, apontar] = useState<Elemento>();
  const [recolhido, recolher] = useState(false);
  const orcamentoAberto = useEffectEvent(() => recorte);
  const [atual, selecionar] = useState<Elemento>();
  const [painel, exibir] = useState<Painel | undefined>(
      recorte ? "orcamento" : undefined,
    ),
    [livre, ocultar] = useState(false),
    [ajuda, explicar] = useState(false);
  const capturarPlanta = useEffectEvent(() =>
    vista !== "3d" &&
    !livre &&
    (captura.current?.ponto || (!recorte && !painel))
      ? captura.current
      : null,
  );
  const varias = useEffectEvent(() => interacao === "varias" && !recorte);
  const alternarNaCena = useEffectEvent((e: Elemento) => alternarPeca(e));
  const incluirArea = useEffectEvent((lista: Elemento[]) => {
    if (recorte || interacao !== "varias" || livre) return;
    if (!lista.length) avisar("Nenhuma peça identificada nesta área.");
    else adicionar(lista.map((item) => ({ item })));
  });
  const [modo, mudar] = useState<Modo>("orbita"),
    [aviso, avisar] = useState("");
  const nav = useRef<ReturnType<typeof navegacao> | null>(null);
  const coresAtuais = useRef<Cores>(new Map());
  const [extra, ativar] = useState<Camada>();
  const anotacoes = useRef<Camada | undefined>(undefined);
  const [percurso, setPercurso] = useState<Elemento[]>([]);
  const [legenda, legendar] = useState("");
  const [cobertura, registrar] = useState("");
  const acao = useRef<
    (itens: Elemento[], foco?: boolean, cores?: Cores, opcoes?: Camada) => void
  >(() => {});
  const [marcados, marcar] = useState<Elemento[]>();
  const sessao = useRef<{
    ids: Set<number>;
    alternar: (e?: Elemento) => void;
  } | null>(null);
  const restaurarTarefa = useEffectEvent(
    (hash: string, elementos: Elemento[]) => {
      if (!retomar) return;
      try {
        const lista = recuperarSelecao(retomar.ancora, hash, elementos);
        definirGrupo(lista);
        orcar(null);
        definirTarefa(retomar);
        exibir("tarefas");
        acao.current(
          lista.map((p) => p.item),
          true,
        );
      } catch (erro) {
        avisar((erro as Error).message);
      }
    },
  );
  function iniciar(base: Elemento[], cores: Cores = new Map()) {
    coresAtuais.current = cores;
    const conjunto = new Set<Elemento>();
    sessao.current = {
      ids: new Set(base.flatMap((e) => (e.id === undefined ? [] : [e.id]))),
      alternar(e) {
        if (!e) conjunto.clear();
        else if (!conjunto.delete(e)) conjunto.add(e);
        const grupo = Array.from(conjunto);
        marcar(grupo);
        avisar("");
        acao.current(
          grupo.length || anotacoes.current ? grupo : base,
          false,
          coresAtuais.current,
          anotacoes.current,
        );
      },
    };
    sessao.current.alternar();
  }
  const [relatorio, relatar] = useState<Relatorio>();
  const quadro = useRef<HTMLDivElement>(null);
  const [falha, falhou] = useState(false);
  const [estado, mostrar] = useState("Abrindo modelo…");

  useEffect(() => {
    const alvo = quadro.current!;
    const cancelar = new AbortController();
    const { signal } = cancelar;
    let limpar = () => {};

    async function converter(bytes: Uint8Array<ArrayBuffer>) {
      const leitor = new Worker(new URL("./leitor.ts", import.meta.url));
      try {
        return await new Promise<LeituraIfc | { pacote: ArrayBuffer }>(
          (resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), {
              once: true,
            });
            leitor.onmessage = ({ data }) => {
              if (signal.aborted) return;
              if (data.etapa) mostrar(data.etapa);
              else if (data.erro) reject(Error("Falha no leitor"));
              else resolve(data);
            };
            leitor.onerror = () => reject(Error("Worker indisponivel"));
            leitor.postMessage(bytes, [bytes.buffer]);
          },
        );
      } finally {
        leitor.terminate();
      }
    }

    async function abrir() {
      let hash: string;
      let leitura: LeituraIfc;
      let pacote: ArrayBuffer | undefined;
      let reutilizado = false;
      if ("derivado" in arquivo) {
        hash = arquivo.hash;
        leitura = arquivo.derivado;
        reutilizado = true;
      } else {
        const erro = await erroArquivoIfc(arquivo.original);
        signal.throwIfAborted();
        if (erro) {
          falhou(true);
          mostrar(erro);
          return;
        }
        const bytes = new Uint8Array(
          arquivo.bytes?.byteLength
            ? arquivo.bytes
            : await arquivo.original.arrayBuffer(),
        );
        signal.throwIfAborted();
        hash = arquivo.hash ?? (await hashIfc(bytes.buffer));
        // A nuvem ja consultou o cache antes de baixar o original.
        const existente = arquivo.segredo
          ? undefined
          : await lerCacheIfc(escopo, hash);
        signal.throwIfAborted();
        if (existente) {
          leitura = existente;
          reutilizado = true;
        } else {
          const resultado = await converter(bytes);
          signal.throwIfAborted();
          if ("pacote" in resultado) {
            pacote = resultado.pacote;
            leitura = desempacotarIfc(pacote);
          } else leitura = resultado;
        }
      }
      // Evita criar uma cena descartada na remontagem do Strict Mode.
      await Promise.resolve();
      signal.throwIfAborted();
      identificar(hash);
      mostrar(reutilizado ? "Restaurando geometria…" : "Preparando cena…");
      const { meta, dados } = leitura;
      let inventario = leitura.itens;
      const bytesConvertidos = dados.byteLength;
      if (!bytesConvertidos) throw new Error("Conversao vazia");
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setClearColor(0xe6eef2);
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
      const cena = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 1000);
      const controles = new OrbitControls(camera, renderer.domElement);
      controles.zoomToCursor = true;
      const luz = new THREE.DirectionalLight(0xffffff, 2);
      luz.position.set(4, 8, 2);
      cena.add(luz, new THREE.AmbientLight(0xffffff, 1.5));
      const motor = new FragmentsModels("/ifc-v1/worker.min.mjs", {
        maxWorkers: 2,
      });
      let paleta: Awaited<ReturnType<typeof prepararPaleta>>;
      // Prioridade de profundidade estavel para materiais coplanares.
      motor.models.materials.list.onItemSet.add(({ value }) => {
        if (
          !(value instanceof THREE.MeshLambertMaterial) ||
          value.polygonOffset
        )
          return;
        paleta?.instalar(value);
        const rgb = value.color.getHex();
        value.polygonOffset = true;
        value.polygonOffsetUnits =
          1 + ((rgb ^ (rgb >>> 8) ^ (rgb >>> 16)) % 11);
      });
      // O worker ainda pode estar lendo o modelo quando o usuario troca o IFC.
      const operacoes = new Set<Promise<unknown>>();
      function acompanhar<T>(tarefa: Promise<T>) {
        operacoes.add(tarefa);
        return tarefa.finally(() => operacoes.delete(tarefa));
      }
      let pendente = Promise.resolve();
      let camada: ReturnType<typeof camadaEletrica> | undefined;
      let redesenhar = true;
      let prontoParaAtualizar = false;
      let integral = true;
      const atualizar = () => {
        redesenhar = true;
        if (signal.aborted || !prontoParaAtualizar) return;
        void acompanhar(motor.update(true))
          .then(() => {
            redesenhar = true;
          })
          .catch(() => {
            if (!signal.aborted) avisar("Falha ao atualizar a câmera.");
          });
      };
      let reajustar: (() => void) | undefined;
      const moverCamera = () => {
        reajustar = undefined;
        atualizar();
      };
      const tamanho = new ResizeObserver(() => {
        const { clientWidth: w, clientHeight: h } = alvo;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        reajustar?.();
        atualizar();
      });
      limpar = () => {
        camada?.destruir();
        camada = undefined;
        tamanho.disconnect();
        controles.removeEventListener("change", moverCamera);
        controles.dispose();
        renderer.setAnimationLoop(null);
        renderer.domElement.remove();
        paleta?.dispose();
        paleta = undefined;
        renderer.dispose();
        renderer.forceContextLoss();
        void Promise.allSettled([inicializacao, pendente, ...operacoes]).then(
          () => motor.dispose(),
        );
      };
      const modelo = await motor.load(reutilizado ? dados.slice() : dados, {
        modelId: "laboratorio",
        camera,
      });
      signal.throwIfAborted();
      if (modelo.box.isEmpty()) throw new Error("Geometria vazia");
      const raio = modelo.box.getSize(new THREE.Vector3()).length();
      const geometria = new Set(await modelo.getItemsIdsWithGeometry());
      const [caixas, materiais] = await Promise.all([
        modelo.getBoxes([...geometria]),
        modelo.getMaterials(),
        modelo.setLodMode(LodMode.ALL_VISIBLE),
      ]);
      signal.throwIfAborted();
      const principal = nucleoDaObra(caixas);
      const inicioVista = new THREE.Vector3(0.52, 0.55, 1);
      const enquadrar = (lista: THREE.Box3[], direcao: THREE.Vector3) => {
        const ajustar = () => {
          const { posicao, alvo: centro } = ajustarEnquadramento(
            lista,
            direcao,
            camera.fov,
            camera.aspect,
          );
          camera.position.copy(posicao);
          controles.target.copy(centro);
          controles.update();
          reajustar = ajustar;
        };
        ajustar();
      };
      camera.aspect = (alvo.clientWidth || 1) / (alvo.clientHeight || 1);
      camera.updateProjectionMatrix();
      enquadrar(principal.length ? principal : [modelo.box], inicioVista);
      modelo.useCamera(camera);
      cena.add(modelo.object);
      alvo.append(renderer.domElement);
      tamanho.observe(alvo);
      controles.addEventListener("change", moverCamera);
      const mover = navegacao(
        camera,
        controles,
        modelo,
        signal,
        atualizar,
        (m, a) => {
          mudar(m);
          avisar(a);
        },
      );
      nav.current = mover;
      let vistaAnterior:
        | { posicao: THREE.Vector3; alvo: THREE.Vector3 }
        | undefined;
      const lembrar = () => {
        vistaAnterior = {
          posicao: camera.position.clone(),
          alvo: controles.target.clone(),
        };
      };
      let clique = 0;
      let versao = 0;
      let recorteCena: RecorteCena = { ocultos: new Set() };
      let fora: ReadonlySet<number> = new Set();
      let aplicado: ReadonlySet<number> = fora;
      let enquadramento = 0;
      let colorir = false;
      let destaquesAtuais: Parameters<typeof acao.current> = [[]];
      comandos.current = {
        enquadrar: (tudo) =>
          orientar("Isométrica", tudo ? "tudo" : "principal"),
        aparencia(detalhe, paleta) {
          integral = detalhe;
          colorir = paleta;
          mostrarAparencia((antes) => ({ ...antes, integral, colorir }));
          const [grupo, , cores, opcoes] = destaquesAtuais;
          acao.current(grupo, false, cores, opcoes);
        },
        paraIsolar: (lista) =>
          idsParaIsolar(lista, geometria, porId, recorteCena),
        alterarVista(patch) {
          ++enquadramento;
          recorteCena = { ...recorteCena, ...patch };
          fora = foraDaVista(geometria, porId, recorteCena);
          bloquear(fora);
          definirMascara(recorteCena);
          snap.limpar();
          acao.current([]);
        },
        lembrar,
        anterior() {
          ++enquadramento;
          const v = vistaAnterior;
          if (!v) {
            avisar("Ainda não há uma vista anterior.");
            return;
          }
          lembrar();
          mover.definir("orbita");
          camera.position.copy(v.posicao);
          controles.target.copy(v.alvo);
          controles.update();
          atualizar();
        },
        corte(percentual) {
          ++clique;
          snap.limpar();
          const { min, max } = modelo.box;
          const y = min.y + ((max.y - min.y) * percentual) / 100;
          renderer.clippingPlanes =
            percentual === 100
              ? []
              : [new THREE.Plane(new THREE.Vector3(0, -1, 0), y)];
          modelo.useClippingPlanes(renderer.clippingPlanes);
          atualizar();
        },
        area(r) {
          const pedido = ++clique;
          void acompanhar(
            pendente.then(() =>
              signal.aborted || pedido !== clique
                ? null
                : modelo.rectangleRaycast({
                    camera,
                    dom: renderer.domElement,
                    topLeft: new THREE.Vector2(r.x, r.y),
                    bottomRight: new THREE.Vector2(r.direita, r.base),
                    fullyIncluded: false,
                  }),
            ),
          )
            .then((hit) => {
              if (!signal.aborted && pedido === clique)
                incluirArea(
                  (hit?.localIds ?? []).flatMap((id) =>
                    fora.has(id) ? [] : (porId.get(id) ?? []),
                  ),
                );
            })
            .catch(() => {
              if (!signal.aborted)
                avisar("Não foi possível selecionar a área. Use a lista.");
            });
        },
      };

      renderer.setAnimationLoop((tempo) => {
        mover.quadro(tempo);
        // Mais precisao longe da obra sem cortar o interior ao caminhar.
        const perto = Math.max(
          0.05,
          modelo.box.distanceToPoint(camera.position) * 0.25,
        );
        if (Math.abs(camera.near - perto) > perto * 0.02) {
          camera.near = perto;
          camera.far = Math.max(1000, perto * 5 + raio * 2);
          camera.updateProjectionMatrix();
        }
        // A geometria completa e cara. Sem movimento ou mudanca de materiais,
        // manter o frame ja exibido em vez de redesenhar a obra continuamente.
        if (redesenhar && prontoParaAtualizar) {
          renderer.render(cena, camera);
          redesenhar = false;
        }
        camada?.atualizar(tempo);
      });
      if (!inventario.length) {
        const arvore = await modelo.getSpatialStructure();
        const entradas: { id: number; classe: string; caminho: string }[] = [];
        function visitar(no: SpatialTreeItem, pais: string[]) {
          const classe = no.category ?? pais.at(-1) ?? "IFC";
          if (no.localId !== null && !no.children?.length)
            entradas.push({
              id: no.localId,
              classe: classe === "IFCWALL" ? "IfcWall" : classe,
              caminho: (no.category ? pais : pais.slice(0, -1)).join(" / "),
            });
          for (const filho of no.children ?? [])
            visitar(filho, no.category ? [...pais, classe] : pais);
        }
        visitar(arvore, []);
        const unicas = Array.from(
          new Map(entradas.map((e) => [e.id, e])).values(),
        );
        const ids = unicas.map((e) => e.id);
        const guids = await modelo.getGuidsByLocalIds(ids);
        const props = await modelo.getItemsData(ids);
        signal.throwIfAborted();
        inventario = unicas.flatMap((entrada, i) => {
          const nome = props[i]?.Name;
          const guid = guids[i];
          return guid
            ? [
                {
                  ...entrada,
                  exp: entrada.id,
                  local: entrada.caminho,
                  tipo: entrada.classe,
                  campos: [],
                  materiais: [],
                  caixas: [],
                  faces: 0,
                  colide: false,
                  guid,
                  nome:
                    nome && "value" in nome
                      ? String(nome.value)
                      : entrada.classe,
                },
              ]
            : [];
        });
      } else {
        const ids = await modelo.getLocalIdsByGuids(
          inventario.map((e) => e.guid),
        );
        inventario.forEach((e, i) => {
          if (!e.colide && ids[i] != null) e.id = ids[i];
        });
      }
      signal.throwIfAborted();
      const elementos = inventario.sort((a, b) =>
        a.nome.localeCompare(b.nome, "pt-BR"),
      );
      const pendencias = elementos.filter(
        (e) => e.colide || e.id === undefined || !geometria.has(e.id),
      );
      // O ExpressID identifica a ocorrencia nesta revisao, nunca substitui o GlobalId na tarefa.
      if (pendencias.length) {
        const guids = await modelo.getGuidsByLocalIds(
          pendencias.map((e) => e.exp),
        );
        const usados = new Set(
          elementos.flatMap((e) => (e.id === undefined ? [] : [e.id])),
        );
        pendencias.forEach((e, i) => {
          if (geometria.has(e.exp) && !usados.has(e.exp) && guids[i] === e.guid)
            e.id = e.exp;
          else if (e.id !== undefined && !geometria.has(e.id)) delete e.id;
        });
      }
      signal.throwIfAborted();
      const porId = new Map(
        elementos.filter((e) => e.id !== undefined).map((e) => [e.id!, e]),
      );
      camada = camadaEletrica(modelo, cena, alvo, camera, elementos);
      listar(elementos);
      motor.setGhostOpacity(0.12);
      const visiveis = new Set(
        elementos
          .filter((e) => e.id !== undefined && geometria.has(e.id))
          .map((e) => e.exp),
      );
      const semGeometria = meta.representados.filter(
        (id) => !visiveis.has(id),
      ).length;
      const avisos: Relatorio["avisos"] = [];
      if (!meta.niveis) avisos.push("SEM_NIVEIS");
      if (!meta.crs) avisos.push("SEM_CRS_PROJETADO");
      if (!meta.metros) avisos.push("UNIDADE");
      if (semGeometria) avisos.push("SEM_GEOMETRIA");
      if (elementos.some((e) => e.colide)) avisos.push("GUID_INVALIDO");
      relatar({
        schema: meta.schema,
        metros: meta.metros,
        niveis: meta.niveis,
        crs: meta.crs,
        total: elementos.length,
        geometrias: visiveis.size,
        semGeometria,
        avisos,
      });
      const lotes = gruposPorRede(porId.values());
      // Alguns exportadores descrevem as bases como planos genericos. Nao
      // alterar visibilidade, classe, selecao ou quantitativos dessas pecas.
      const contexto: number[] = [];
      if (lotes.size) {
        let indice = 0;
        for (const id of geometria) {
          const b = caixas[indice++];
          const classe = porId.get(id)?.classe;
          if (!classe || !b || b.isEmpty()) continue;
          const base =
            /^(IfcCovering|IfcBuildingElementProxy)$/i.test(classe) &&
            (b.max.x - b.min.x) * (b.max.z - b.min.z) > 55 &&
            b.max.y - b.min.y < 1.5;
          if (base || /^(IfcSlab|IfcWall|IfcWallStandardCase)$/i.test(classe))
            contexto.push(id);
        }
      }
      const paletaInicial = await prepararPaleta(modelo, lotes);
      if (signal.aborted) {
        paletaInicial?.dispose();
        return;
      }
      paleta = paletaInicial;
      if (paleta)
        for (const material of motor.models.materials.list.values()) {
          if (material instanceof THREE.MeshLambertMaterial)
            paleta.instalar(material);
        }
      colorir = !!paleta && semEstilo(materiais);
      mostrarAparencia({
        integral,
        colorir,
        redes: paleta ? [...lotes.keys()].sort() : [],
      });
      let completo = true;
      let destaquePersonalizado = false;
      async function aplicarPaleta(comSelecao: boolean) {
        if (destaquePersonalizado) {
          await modelo.resetHighlight();
          destaquePersonalizado = false;
        }
        if (paleta) paleta.ativa.value = colorir;
        if (!comSelecao && colorir && contexto.length)
          await modelo.setGhostItems(contexto);
      }
      await aplicarPaleta(false);
      signal.throwIfAborted();
      const dom = renderer.domElement;
      const snap = prepararSnap(
        modelo,
        camera,
        renderer,
        signal,
        () => fora,
        () => !!captura.current?.snap,
        acompanhar,
      );
      acao.current = (grupo, foco = false, cores = new Map(), opcoes) => {
        destaquesAtuais = [grupo, false, cores, opcoes];
        clique++;
        if (foco) {
          ++enquadramento;
          lembrar();
        }
        const excluidos = fora;
        const destaques = grupo.filter(
          (item) =>
            item.id !== undefined &&
            geometria.has(item.id) &&
            !excluidos.has(item.id),
        );
        anotacoes.current = opcoes?.dadosIfc ? opcoes : undefined;
        ativar(opcoes);
        legendar("");
        setPercurso([]);

        if (grupo.length) avisar("");
        registrar(grupo.length ? "Preparando destaque completo…" : "");
        const porCor = new Map<string, number[]>();
        for (const item of destaques) {
          if (item.id === undefined || !geometria.has(item.id)) continue;
          const cor = cores.get(item);
          if (!cor) continue;
          if (!porCor.has(cor)) porCor.set(cor, []);
          porCor.get(cor)!.push(item.id);
        }
        const pedido = ++versao;
        const ids = destaques.map((e) => e.id!);
        pendente = pendente
          .then(async () => {
            if (signal.aborted || versao !== pedido) return;
            camada?.limpar();
            modelo.clearGhost();
            await aplicarPaleta(ids.length > 0);
            if (aplicado !== excluidos) {
              const exibir = [...aplicado].filter((id) => !excluidos.has(id));
              const esconder = [...excluidos].filter((id) => !aplicado.has(id));
              if (exibir.length) await modelo.setVisible(exibir, true);
              if (esconder.length) await modelo.setVisible(esconder, false);
              aplicado = excluidos;
            }
            const manterPecas = integral || ids.length > 0 || !!excluidos.size;
            if (completo !== manterPecas) {
              await modelo.setLodMode(
                manterPecas ? LodMode.ALL_VISIBLE : LodMode.DEFAULT,
              );
              completo = manterPecas;
            }
            if (ids.length && !signal.aborted && pedido === versao) {
              await modelo.setGhostItems(opcoes?.fios ? [] : ids, true);
              if (signal.aborted || pedido !== versao) return;
              let ordem = 0;
              for (const [cor, lote] of porCor) {
                if (signal.aborted || pedido !== versao) return;
                if (opcoes?.fios) continue;
                destaquePersonalizado = true;
                await modelo.highlight(lote, {
                  color: new THREE.Color(cor),
                  renderedFaces: RenderedFaces.TWO,
                  transparent: false,
                  opacity: 1,
                  polygonOffsetUnits: -2 - ordem++,
                });
              }
            }
            if (pedido !== versao) return;
            if (ids.length && !signal.aborted && foco) {
              const caixas = await modelo.getBoxes(ids);
              if (signal.aborted || pedido !== versao) return;
              const visiveis = caixas.filter((c) => !c.isEmpty());
              if (visiveis.length) {
                mover.definir("orbita");
                enquadrar(visiveis, inicioVista);
              }
            }
            if (opcoes && camada && !signal.aborted && pedido === versao) {
              const nota = await camada.desenhar(
                destaques,
                opcoes,
                () => !signal.aborted && pedido === versao,
              );
              if (!signal.aborted && pedido === versao) {
                legendar(nota.aviso);
                setPercurso(nota.percurso);
              }
            }
            if (!signal.aborted) {
              await motor.update(true);
              redesenhar = true;
            }
            if (!signal.aborted && pedido === versao && grupo.length) {
              const n = ids.length;
              registrar(
                n +
                  " de " +
                  grupo.length +
                  " com geometria localizada" +
                  (n < grupo.length
                    ? " · confira a visibilidade, os filtros e as representações."
                    : "."),
              );
            }
          })
          .catch(() => {
            if (!signal.aborted && pedido === versao) {
              registrar("");
              avisar("Falha ao destacar o elemento.");
            }
          });
      };
      function orientar(vista: Orientacao, modo?: "principal" | "tudo") {
        lembrar();
        const pedido = ++enquadramento;
        const ids = fora.size
          ? [...geometria].filter((id) => !fora.has(id))
          : undefined;
        if (ids && !ids.length) {
          avisar(
            "Nenhuma peça visível neste recorte. Confira o pavimento e os filtros.",
          );
          return;
        }
        void acompanhar(
          ids
            ? modelo.getBoxes(ids)
            : Promise.resolve(modo === "tudo" ? caixas : principal),
        )
          .then((lista) => {
            if (signal.aborted || pedido !== enquadramento) return;
            const utilizaveis = lista.filter((b) => !b.isEmpty());
            if (!utilizaveis.length) return;
            mover.definir("orbita");
            const direcao = modo
              ? inicioVista
              : new THREE.Vector3(...orientacoes[vista]);
            const enquadradas =
              ids && modo !== "tudo" ? nucleoDaObra(utilizaveis) : utilizaveis;
            enquadrar(enquadradas, direcao);
            atualizar();
            snap.limpar();
            if (captura.current?.ponto) dom.style.cursor = "crosshair";
          })
          .catch(() => {
            if (!signal.aborted)
              avisar("Não foi possível enquadrar esta vista.");
          });
      }
      integrar({
        cena,
        orientar,
        filtrarPlanta(nivel, simbolos) {
          if (
            signal.aborted ||
            ((recorteCena.nivel ?? "") === nivel &&
              recorteCena.simbolos === simbolos)
          )
            return;
          const mudou = recorteCena.nivel !== nivel;
          comandos.current?.alterarVista({ nivel, simbolos });
          if (mudou && nivel) orientar("Superior");
        },
        capturar(f, ponto = false, encaixar = false) {
          if (ponto) {
            mover.definir("orbita");
            interagir("inspecionar");
            indicarCaptura(true);
            dom.style.cursor = "crosshair";
            controles.enablePan = false;
            controles.enableRotate = false;
          }
          captura.current = { f, ponto, snap: ponto && encaixar };
          return () => {
            if (captura.current?.f !== f) return;
            captura.current = null;
            if (ponto) {
              snap.limpar();
              indicarCaptura(false);
              dom.style.cursor = "grab";
              controles.enablePan = true;
              controles.enableRotate = true;
            }
          };
        },
        selecionar: (item) => acao.current(item ? [item] : []),
        centros: async (ids) => {
          const caixas = await acompanhar(modelo.getBoxes(ids));
          signal.throwIfAborted();
          return caixas.map((c) => {
            if (c.isEmpty()) return undefined;
            const { x, y, z } = c.getCenter(new THREE.Vector3());
            return { x, y: -z, z: y };
          });
        },
      });
      const inicio = new THREE.Vector2();
      let consumido = false;
      const atingir = async (
        mouse: THREE.Vector2,
        pedido: number,
        lote?: Set<number>,
      ) => {
        await pendente;
        if (signal.aborted || pedido !== clique) return;
        const hits = await modelo.raycastAll({ camera, mouse, dom });
        return primeiroVisivel(hits, fora, renderer.clippingPlanes, lote);
      };
      dom.addEventListener(
        "pointerdown",
        (e) => {
          if (!e.isPrimary) return;
          consumido = false;
          inicio.set(e.clientX, e.clientY);
        },
        { signal },
      );
      // A captura de referencia tem precedencia sobre a inspecao e a orbita.
      dom.addEventListener(
        "pointerup",
        (e) => {
          const pegar = capturarPlanta();
          if (!pegar?.ponto || e.button !== 0 || !e.isPrimary) return;
          consumido = true;
          const mouse = new THREE.Vector2(e.clientX, e.clientY);
          if (inicio.distanceTo(mouse) > 8) {
            avisar("Clique sem arrastar na referência do IFC.");
            return;
          }
          const pedido = ++clique;
          const valido = () =>
            !signal.aborted && pedido === clique && capturarPlanta() === pegar;
          const registrarPonto = async () => {
            await pendente;
            if (!valido()) return;
            const v =
              pegar.snap && !e.altKey
                ? await snap.buscar(mouse).catch(() => undefined)
                : undefined;
            const hit = v?.hit ?? (await atingir(mouse, pedido));
            if (!valido()) return;
            avisar("");
            pegar.f(hit?.point, hit ? porId.get(hit.localId) : undefined);
          };
          void acompanhar(registrarPonto()).catch(() => {
            if (valido()) pegar.f();
          });
        },
        { signal, capture: true },
      );
      dom.addEventListener(
        "click",
        (e) => {
          const mouse = new THREE.Vector2(e.clientX, e.clientY);
          if (consumido || inicio.distanceTo(mouse) > 4) return;
          const pedido = ++clique;
          const pegar = capturarPlanta();
          if (pegar?.ponto) return;
          const revisao = orcamentoAberto();
          const lote = revisao || pegar ? null : sessao.current;
          acompanhar(atingir(mouse, pedido, lote?.ids))
            .then((hit) => {
              if (
                signal.aborted ||
                pedido !== clique ||
                capturarPlanta() !== pegar ||
                orcamentoAberto() !== revisao
              )
                return;
              const item = hit ? porId.get(hit.localId) : undefined;
              if (pegar) {
                pegar.f(hit?.point, item);
                return;
              }
              if (lote) {
                if (sessao.current !== lote) return;
                if (item) lote.alternar(item);
                else
                  avisar(
                    "Clique numa peça visível do grupo ou marque pela lista.",
                  );
                return;
              }
              if (revisao) {
                if (item && revisao.itens && !revisao.itens.includes(item)) {
                  avisar("Peça fora da seleção em conferência.");
                  return;
                }
                apontar(item);
                acao.current(item ? [item] : []);
                if (item) {
                  recolher(false);
                  ocultar(false);
                }
                return;
              }
              if (sessao.current) return;
              if (hit && !item) {
                avisar(
                  `Geometria #${hit.localId} fora do inventário. Confira a classe e o GlobalId no IFC de origem. A seleção foi mantida.`,
                );
                return;
              }
              if (varias()) {
                if (item) alternarNaCena(item);
                return;
              }
              selecionar(item);
              acao.current(item ? [item] : []);
              if (item) {
                exibir("consulta");
                ocultar(false);
              }
              avisar("");
            })
            .catch(() => {
              if (!signal.aborted && pedido === clique)
                avisar("Falha ao selecionar.");
            });
        },
        { signal },
      );
      mostrar("Montando geometria completa…");
      await motor.update(true);
      prontoParaAtualizar = true;
      redesenhar = true;
      if (!signal.aborted) {
        mostrar(
          "Modelo aberto · " +
            bytesConvertidos +
            " bytes em Fragments" +
            (reutilizado ? " · cache" : ""),
        );
        restaurarTarefa(hash, elementos);
        if (pacote) void guardarCacheIfc(escopo, hash, pacote, arquivo.segredo);
      }
    }

    const inicializacao = abrir();
    inicializacao.catch(() => {
      if (signal.aborted) return;
      limpar();
      limpar = () => {};
      falhou(true);
      mostrar("Falha ao abrir o modelo.");
    });
    return () => {
      cancelar.abort();
      limpar();
    };
  }, [arquivo, escopo]);

  const pronto = estado.startsWith("Modelo aberto");
  function desfazerSelecao() {
    if (!anterior) return;
    if (anterior.grupo.some((p) => bloqueados.has(p.item.id!))) {
      avisar("Restaure a visibilidade antes de recuperar a seleção.");
      return;
    }
    aplicarGrupo(anterior.grupo);
    definirTarefa(anterior.tarefa);
    memorizar(undefined);
  }
  function aplicarGrupo(lista: Escolhida[]) {
    memorizar({ grupo, tarefa });
    escolherConjunto("selecao");
    if (!lista.length) {
      interagir("inspecionar");
      coresAtuais.current.clear();
    }
    definirGrupo(lista);
    mirar(undefined);
    definirTarefa(undefined);
    sessao.current = null;
    marcar(undefined);
    selecionar(undefined);
    if (painel === "consulta" || (!lista.length && painel === "lista"))
      exibir(undefined);
    acao.current(
      lista.map((p) => p.item),
      false,
      undefined,
      painel === "quantidades" && lista.length ? anotacoes.current : undefined,
    );
    avisar("");
  }
  function idsVisiveis(itens: Elemento[]) {
    return itens.flatMap((e) =>
      e.id !== undefined && !bloqueados.has(e.id) ? [e.id] : [],
    );
  }
  function sairIsolamento() {
    comandos.current?.alterarVista({ isolados: undefined });
    acao.current(selecionadas);
    avisar("");
  }
  function restaurar() {
    comandos.current?.alterarVista({ isolados: undefined, ocultos: new Set() });
    acao.current(grupo.map((p) => p.item));
    avisar("");
  }
  function isolarPecas(itens: Elemento[], foco = false, cores?: Cores) {
    const ids = comandos.current?.paraIsolar(itens);
    if (!ids?.size) {
      avisar(
        "Nenhuma geometria deste grupo está disponível na vista. Confira os filtros e as peças ocultas.",
      );
      return;
    }
    comandos.current?.alterarVista({ isolados: ids });
    if (!foco && painel === "consulta") abrir();
    acao.current(itens, foco, cores, foco ? extra : undefined);
  }
  function usarGrupo(itens: Elemento[], servico?: Servico) {
    try {
      const referencias = new Map(grupo.map((p) => [p.item, p]));
      const lista = unirSelecao(
        [],
        itens.map((item) => referencias.get(item) ?? { item }),
      );
      aplicarGrupo(lista);
      if (servico) definirRegra(servico);
      exibir("quantidades");
    } catch (erro) {
      avisar((erro as Error).message);
    }
  }
  function esconderPecas(itens: Elemento[]) {
    const ids = idsVisiveis(itens);
    if (!ids.length) {
      avisar("Nenhuma peça visível para ocultar.");
      return;
    }
    const ocultos = new Set([...mascara.ocultos, ...ids]);
    comandos.current?.alterarVista({ ocultos });
    const restantes = grupo.filter(({ item }) => !ocultos.has(item.id!));
    if (restantes.length !== grupo.length) aplicarGrupo(restantes);
    else if (painel === "consulta") abrir();
  }
  function adicionar(novas: Escolhida[]) {
    if (
      novas.some((p) => p.item.id !== undefined && bloqueados.has(p.item.id))
    ) {
      avisar("Há peças ocultas. Restaure a visibilidade antes de incluí-las.");
      return;
    }
    try {
      aplicarGrupo(unirSelecao(grupo, novas));
    } catch (err) {
      avisar((err as Error).message);
    }
  }
  function alternarPeca(item: Elemento, pdf?: OrigemPdf) {
    if (grupo.some((p) => p.item === item))
      aplicarGrupo(grupo.filter((p) => p.item !== item));
    else adicionar([{ item, pdf }]);
  }
  function escolher(item?: Elemento) {
    sessao.current = null;
    marcar(undefined);
    if (modo !== "andar") avisar("");
    selecionar(item);
    acao.current(item ? [item] : grupo.map((p) => p.item));
  }
  function abrir(p?: Painel) {
    if (recorte && p !== "orcamento") {
      orcar(null);
      apontar(undefined);
      recolher(false);
      acao.current(grupo.map((x) => x.item));
    }
    if (painel === "consulta" && p !== "consulta") escolher();
    explicar(false);
    expandir(false);
    exibir(p);
    if (p === "orcamento" && recorte) recolher(false);
    if (p === "consulta") {
      interagir("inspecionar");
      selecionar(undefined);
    }
  }
  function trocarVista(v: Vista) {
    if (v === "sobrepor" && !alinhado) {
      avisar("Confirme o alinhamento em Lado a lado antes de sobrepor.");
      v = "lado";
    } else avisar("");
    if (v !== "3d") {
      carregarPlanta(true);
      nav.current?.definir("orbita");
    }
    ver(v);
    interagir("inspecionar");
    if (painel) abrir();
  }
  function mudarInteracao(i: Interacao) {
    sessao.current = null;
    marcar(undefined);
    interagir(i);
    if (i !== "inspecionar") {
      nav.current?.definir("orbita");
      if (painel === "consulta" || recorte) abrir();
    }
  }
  useEffect(() => {
    function sair(e: KeyboardEvent) {
      if (e.key === "Escape") {
        ocultar(false);
        interagir("inspecionar");
        explicar(false);
        expandir(false);
      }
    }
    window.addEventListener("keydown", sair);
    return () => window.removeEventListener("keydown", sair);
  }, []);

  const comPainel = !!painel && !recolhido && !livre;
  const selecionadas = grupo.map((x) => x.item);
  const isoladas = useMemo(() => {
    const ids = mascara.isolados;
    return (
      ids &&
      itens.filter(
        (e) => e.id !== undefined && ids.has(e.id) && !bloqueados.has(e.id),
      )
    );
  }, [itens, mascara.isolados, bloqueados]);
  const isolada =
    !!mascara.isolados &&
    selecionadas.length === mascara.isolados.size &&
    selecionadas.every((e) => mascara.isolados?.has(e.id!));
  const mostrarPlanta = vista !== "3d" && !livre;
  const vistaAtiva = vista === "sobrepor" && !alinhado ? "lado" : vista;
  const botaoFechar = (
    <button aria-label="Recolher painel" onClick={() => abrir()}>
      <X />
    </button>
  );
  return (
    <div
      className="espaco-ifc"
      data-painel={comPainel}
      data-amplo={expandido}
      data-vista={mostrarPlanta ? vistaAtiva : "3d"}
      data-livre={livre || !pronto}
      data-campo={!!tarefa?.campo?.responsavel && painel === "tarefas"}
    >
      <div ref={quadro} className="cena">
        {capturando && !livre && (
          <div role="status" className="captura-ifc">
            Clique no ponto correspondente no IFC
          </div>
        )}
      </div>
      <div role="status" className={pronto ? "sr" : "centro vidro"}>
        {estado}
        {falha && <div className="troca-arquivo">{arquivos}</div>}
      </div>
      {pronto && !livre && (
        <>
          <ComandosIfc
            somenteModelo={somenteModelo}
            obra={obra}
            arquivo={arquivo.name}
            sha={sha}
            gerir={podeOrcar}
            conferindo={!!recorte}
            recuperar={
              !recorte && !grupo.length && anterior?.grupo.length
                ? desfazerSelecao
                : undefined
            }
            capturando={capturando}
            restaurar={
              mascara.ocultos.size || mascara.isolados ? restaurar : undefined
            }
            origem={mascara.origem ?? ""}
            grupo={grupo}
            painel={recolhido ? undefined : painel}
            abrir={abrir}
            vista={vistaAtiva}
            ver={trocarVista}
            alinhado={alinhado}
            modo={modo}
            navegar={(m) => nav.current?.definir(m)}
            orientar={(v) => ambiente?.orientar(v)}
            geral={(tudo) => comandos.current?.enquadrar(tudo)}
            aparencia={aparencia}
            configurar={(detalhe, paleta) =>
              comandos.current?.aparencia(detalhe, paleta)
            }
            anterior={() => comandos.current?.anterior()}
            corte={corte}
            recortar={(n) => {
              recortar(n);
              comandos.current?.corte(n);
            }}
            interacao={interacao}
            interagir={mudarInteracao}
            busca={busca}
            limpa={() => {
              explicar(false);
              ocultar(true);
            }}
            atalhos={() => explicar(!ajuda)}
          />
          {interacao === "area" && !recorte && (
            <AreaIfc
              concluir={(r) => {
                interagir("varias");
                if (r) comandos.current?.area(r);
              }}
            />
          )}
          {comPainel && (
            <button
              className="tamanho-painel"
              aria-label={expandido ? "Reduzir painel" : "Expandir painel"}
              onPointerDown={(e) => {
                if (!e.isPrimary) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                arrastePainel.current = e.clientY;
              }}
              onPointerCancel={() => {
                arrastePainel.current = null;
              }}
              onPointerUp={(e) => {
                if (!e.isPrimary || arrastePainel.current === null) return;
                const delta = e.clientY - arrastePainel.current;
                arrastePainel.current = null;
                if (delta < -35) expandir(true);
                else if (delta > 35) {
                  if (expandido) expandir(false);
                  else abrir();
                } else expandir(!expandido);
              }}
              onClick={(e) => {
                if (!e.detail) expandir(!expandido);
              }}
            >
              <ChevronsUpDown />
            </button>
          )}
          {!recorte && grupo.length > 0 && (
            <BarraSelecao
              grupo={grupo}
              abrir={abrir}
              isolada={isolada}
              podeDesfazer={!!anterior}
              desfazer={desfazerSelecao}
              enquadrar={() => acao.current(selecionadas, true)}
              isolar={() =>
                isolada ? sairIsolamento() : isolarPecas(selecionadas)
              }
              ocultar={() => esconderPecas(selecionadas)}
              limpar={() => aplicarGrupo([])}
            />
          )}
          {painel === "lista" && (
            <ListaSelecao
              grupo={grupo}
              fechar={() => abrir()}
              focar={(v) => {
                mirar({ ...v });
                acao.current([v.item], true);
              }}
              remover={(v) => alternarPeca(v.item)}
              voltarTarefa={!!tarefa}
              planejar={
                podeOrcar || tarefa ? () => abrir("tarefas") : undefined
              }
            />
          )}
          {painel === "modelos" && (
            <aside className="consulta vidro trabalho">
              <header>
                <h2>Modelos</h2>
                {botaoFechar}
              </header>
              <div className="rolagem">
                <h3>{arquivo.name}</h3>
                <small>Revisão · {sha.slice(0, 10)}</small>
                {arquivos}
                {relatorio && <RelatorioImportacao dados={relatorio} />}
              </div>
            </aside>
          )}
          {painel === "compatibilizar" && (
            <aside className="consulta vidro trabalho">
              <header>
                <h2>Compatibilizar</h2>
                {botaoFechar}
              </header>
              <div className="rolagem">{compatibilizar(sha)}</div>
            </aside>
          )}
        </>
      )}
      {pronto && (painel === "tarefas" || grupo.length > 0) && (
        <div hidden={livre || painel !== "tarefas"}>
          <SelecaoObra
            plantas={plantas ?? []}
            folha={folha}
            grupo={grupo}
            tarefa={tarefa}
            equipe={equipe}
            gerir={podeOrcar}
            usuario={escopo.split(":")[0]}
            obra={obra.id}
            sha={sha}
            modelo={arquivo.name}
            aoCriar={(v) => {
              definirTarefa(v);
              avisar("Tarefa vinculada à seleção atual.");
            }}
            destacar={(lista) => acao.current(lista, true)}
            fechar={() => abrir()}
            selecionar={() => {
              abrir();
              mudarInteracao("varias");
            }}
            lista={() => abrir("lista")}
          />
        </div>
      )}
      {pronto && carregouPlanta && ambiente && (
        <div hidden={!mostrarPlanta}>
          <PlantaIfc
            bloqueados={bloqueados}
            registrarMapa={registrarMapa}
            multipla={interacao === "varias"}
            multiplicar={(b) => mudarInteracao(b ? "varias" : "inspecionar")}
            modoVista={mostrarPlanta ? vistaAtiva : "3d"}
            alinhar={alinhar}
            selecao={{
              selecionadas: new Map(grupo.map((p) => [p.item, p.pdf])),
              alternarPeca,
              verPeca,
            }}
            plantas={plantas ?? []}
            ambiente={ambiente}
            itens={itens}
            escopo={escopo + ":" + sha}
            modelo={sha}
            fechar={() => trocarVista("3d")}
          />
        </div>
      )}
      {pronto && podeOrcar && recorte && (
        <div hidden={livre || recolhido}>
          <PainelOrcamento
            plantas={plantas ?? []}
            obra={obra}
            escopo={escopo}
            tarefaCriada={tarefa}
            sha={sha}
            modelo={arquivo.name}
            inicial={orcamento}
            inventario={itens}
            itens={recorte.itens ?? itens}
            escopoPecas={nomesEscopo[recorte.escopo]}
            servico={recorte.servico}
            cobertura={cobertura}
            apontado={apontado}
            voltarAoGrupo={() => {
              apontar(undefined);
              acao.current([]);
            }}
            minimizar={() => recolher(true)}
            localizar={(grupo) => {
              if (window.matchMedia("(max-width: 850px)").matches)
                recolher(true);
              acao.current(grupo, true);
            }}
            fechar={() => abrir()}
            rever={() => {
              escolherConjunto(recorte.escopo);
              definirRegra(recorte.servico);
              abrir("quantidades");
            }}
          />
        </div>
      )}
      {recorte && recolhido && !livre && (
        <button className="vidro reabrir-orc" onClick={() => recolher(false)}>
          <Calculator /> Retomar conferência
        </button>
      )}
      <div
        hidden={
          livre ||
          !["consulta", "quantidades", "orcamento"].includes(painel ?? "") ||
          !!recorte
        }
      >
        <Consulta
          obra={podeOrcar ? obra.id : undefined}
          visivel={
            !livre &&
            (painel === "consulta" ||
              painel === "quantidades" ||
              (painel === "orcamento" && !recorte))
          }
          quantificar={(servico) => {
            definirRegra(servico);
            escolherConjunto("filtro");
            abrir("quantidades");
          }}
          integrarSelecao={(lista) =>
            adicionar(lista.map((item) => ({ item })))
          }
          busca={busca}
          buscar={buscar}
          levantamento={
            painel === "quantidades" || (painel === "orcamento" && !recorte)
              ? {
                  grupo,
                  escopo: conjunto,
                  escolher: escolherConjunto,
                  regra,
                  definir: definirRegra,
                  explorar: () => abrir("consulta"),
                  destino:
                    painel === "orcamento" ? "Orçamento" : "Quantitativos",
                  orcamento,
                  escolherOrcamento,
                  conferir: podeOrcar
                    ? (lista, servico, escopo) => {
                        abrir("orcamento");
                        orcar({
                          itens: escopo === "modelo" ? undefined : lista,
                          servico,
                          escopo,
                        });
                        mudarInteracao("inspecionar");
                      }
                    : undefined,
                }
              : undefined
          }
          key={sha}
          itens={itens}
          escopo={escopo}
          sha={sha}
          atual={atual}
          selecionar={escolher}
          marcados={marcados}
          iniciar={iniciar}
          alternar={(e) => sessao.current?.alternar(e)}
          origem={mascara.origem ?? ""}
          bloqueados={bloqueados}
          ocultarPeca={(e) => esconderPecas([e])}
          isolarPeca={(e) => isolarPecas([e])}
          extra={extra}
          legenda={legenda}
          percurso={percurso}
          ilustrar={(grupo, o, cores) => acao.current(grupo, false, cores, o)}
          cobertura={cobertura}
          restringir={(grupo, cores) => isolarPecas(grupo, true, cores)}
          isoladas={isoladas}
          sairIsolamento={sairIsolamento}
          usarGrupo={usarGrupo}
          temSelecao={!!grupo.length}
          isolar={(origem) => comandos.current?.alterarVista({ origem })}
          destacar={(itens, foco, cores) => {
            if (cores) coresAtuais.current = cores;
            acao.current(itens, foco, cores, extra);
          }}
          fechar={() => {
            abrir();
          }}
        />
      </div>
      {livre && legenda && <div className="aviso vidro">{legenda}</div>}
      {livre ? (
        <button
          className="restaurar vidro"
          aria-label="Exibir controles"
          onClick={() => ocultar(false)}
        >
          <PanelsTopLeft />
        </button>
      ) : (
        <>
          {ajuda && (
            <div className="ajuda vidro">
              <h2>Navegar no modelo</h2>
              <p>
                <b>/</b> explorar elementos · <b>Esc</b> sair de tela limpa ou
                seleção por área
              </p>
              <p>
                <b>W A S D</b> mover · <b>Shift</b> acelerar
              </p>
              <p>
                <b>Q / E</b> girar à esquerda e à direita · <b>R / F</b> subir e
                descer em voo
              </p>
              <p>
                Arraste para olhar ao redor. Caminhar ativa gravidade e
                colisões. Clique em um piso para começar. Suba degraus andando e
                use <b>Espaço</b> para pular.
              </p>
              <p>
                <b>Esc</b> voltar à órbita · arquivos lidos localmente
              </p>
            </div>
          )}
        </>
      )}
      {aviso && !ajuda && !livre && (
        <div className="aviso vidro" role="alert">
          {aviso}
        </div>
      )}
    </div>
  );
}
