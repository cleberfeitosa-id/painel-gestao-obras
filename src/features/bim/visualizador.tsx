"use client";

import "./planta-ifc.css";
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
import { useEffect, useEffectEvent, useRef, useState } from "react";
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

import {
  Orbit,
  Footprints,
  Plane,
  Maximize,
  HelpCircle,
  PanelsTopLeft,
  ChartNoAxesCombined,
  Calculator,
  Scan,
  Layers,
} from "lucide-react";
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
  equipe = [],
  retomar,
  plantas,
  obra,
  podeOrcar,
  arquivo,
  escopo,
}: {
  equipe?: EquipeIfc;
  retomar?: Retomada;
  plantas?: { id: string; nome: string }[];
  obra: { id: string; nome: string };
  podeOrcar: boolean;
  arquivo: EntradaIfc;
  escopo: string;
}) {
  const captura = useRef<Captura | null>(null);
  const [ambiente, integrar] = useState<CenaPlanta>();
  const [grupo, definirGrupo] = useState<Escolhida[]>([]);
  const [tarefa, definirTarefa] = useState<Retomada>();
  const [verPeca, mirar] = useState<Escolhida>();
  const [planta, mostrarPlanta] = useState(false);
  const [itens, listar] = useState<Elemento[]>([]);
  const pedidoOrcamento = useSearchParams().get("orcamento") || undefined;
  const [recorte, orcar] = useState<{
    itens?: Elemento[];
    servico: Servico;
  } | null>(podeOrcar && pedidoOrcamento ? { servico: "elemento" } : null);
  const [sha, identificar] = useState("");
  const plantaAberta = useEffectEvent(() => planta && !recorte);
  const [apontado, apontar] = useState<Elemento>();
  const [recolhido, recolher] = useState(false);
  const orcamentoAberto = useEffectEvent(() => recorte);
  const [atual, selecionar] = useState<Elemento>();
  const [painel, exibir] = useState(false),
    [livre, ocultar] = useState(false),
    [ajuda, explicar] = useState(false);
  const [modo, mudar] = useState<Modo>("orbita"),
    [aviso, avisar] = useState("");
  const nav = useRef<ReturnType<typeof navegacao> | null>(null);
  const [origem, filtrar] = useState("");
  const fonte = useRef("");
  const coresAtuais = useRef<Cores>(new Map());
  const [extra, ativar] = useState<Camada>();
  const [percurso, setPercurso] = useState<Elemento[]>([]);
  const [legenda, legendar] = useState("");
  const [cobertura, registrar] = useState("");
  const acao = useRef<
    (
      itens: Elemento[],
      foco?: boolean,
      cores?: Cores,
      soGrupo?: boolean,
      opcoes?: Camada,
      emRevisao?: boolean,
    ) => void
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
        definirTarefa(retomar);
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
        acao.current(grupo.length ? grupo : base, false, coresAtuais.current);
      },
    };
    sessao.current.alternar();
  }
  const [relatorio, relatar] = useState<Relatorio>();
  const quadro = useRef<HTMLDivElement>(null);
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
      const pontos = new THREE.Points(
        new THREE.BufferGeometry(),
        new THREE.PointsMaterial({
          vertexColors: true,
          size: 5,
          sizeAttenuation: false,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          opacity: 0.88,
        }),
      );
      pontos.visible = false;
      pontos.renderOrder = 1000;
      cena.add(pontos);
      const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 1000);
      const controles = new OrbitControls(camera, renderer.domElement);
      const luz = new THREE.DirectionalLight(0xffffff, 2);
      luz.position.set(4, 8, 2);
      cena.add(luz, new THREE.AmbientLight(0xffffff, 1.5));
      const motor = new FragmentsModels("/ifc-v1/worker.min.mjs", {
        maxWorkers: 2,
      });
      // Prioridade de profundidade estavel para materiais coplanares.
      motor.models.materials.list.onItemSet.add(({ value }) => {
        if (
          !(value instanceof THREE.MeshLambertMaterial) ||
          value.polygonOffset
        )
          return;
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
      const atualizar = () => {
        if (!signal.aborted)
          void acompanhar(motor.update(true)).catch(() => {
            if (!signal.aborted) avisar("Falha ao atualizar a câmera.");
          });
      };
      const tamanho = new ResizeObserver(() => {
        const { clientWidth: w, clientHeight: h } = alvo;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        atualizar();
      });
      limpar = () => {
        camada?.destruir();
        camada = undefined;
        tamanho.disconnect();
        controles.removeEventListener("change", atualizar);
        controles.dispose();
        renderer.setAnimationLoop(null);
        renderer.domElement.remove();
        pontos.geometry.dispose();
        pontos.material.dispose();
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
      modelo.box.getCenter(controles.target);
      const raio = modelo.box.getSize(new THREE.Vector3()).length();
      camera.position
        .copy(controles.target)
        .addScaledVector(new THREE.Vector3(0.8, 0.7, 1), raio);
      controles.update();
      modelo.useCamera(camera);
      cena.add(modelo.object);
      alvo.append(renderer.domElement);
      tamanho.observe(alvo);
      controles.addEventListener("change", atualizar);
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
        renderer.render(cena, camera);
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
      const porId = new Map(
        elementos.filter((e) => e.id !== undefined).map((e) => [e.id, e]),
      );
      camada = camadaEletrica(modelo, cena, alvo, camera, elementos);
      listar(elementos);
      motor.setGhostOpacity(0.12);
      const geometria = new Set(await modelo.getItemsIdsWithGeometry());
      signal.throwIfAborted();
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
      let versao = 0;
      let isolada = "";
      let completo = false;
      let restrito = false;
      acao.current = (
        grupo,
        foco = false,
        cores = new Map(),
        soGrupo = false,
        opcoes,
        emRevisao = false,
      ) => {
        ativar(opcoes);
        legendar("");
        setPercurso([]);
        const origemPedida = fonte.current;
        if (grupo.length) avisar("");
        registrar(grupo.length ? "Preparando destaque completo…" : "");
        const porCor = new Map<string, number[]>();
        for (const item of grupo) {
          if (item.id === undefined || !geometria.has(item.id)) continue;
          const cor = cores.get(item) ?? "#008775";
          if (!porCor.has(cor)) porCor.set(cor, []);
          porCor.get(cor)!.push(item.id);
        }
        const pedido = ++versao;
        const ids = grupo.flatMap((item) =>
          item.id === undefined || !geometria.has(item.id) ? [] : [item.id],
        );
        pendente = pendente
          .then(async () => {
            if (signal.aborted || versao !== pedido) return;
            camada?.limpar();
            pontos.visible = false;
            modelo.clearGhost();
            await modelo.resetHighlight();
            if (isolada !== origemPedida || restrito || soGrupo) {
              await modelo.resetVisible();
              if (soGrupo && ids.length) {
                const visiveis = new Set(ids);
                const ocultos = Array.from(geometria).filter(
                  (id) => !visiveis.has(id),
                );
                if (ocultos.length) await modelo.setVisible(ocultos, false);
              } else if (origemPedida) {
                const ocultos = Array.from(geometria).filter(
                  (id) => porId.get(id)?.origem !== origemPedida,
                );
                if (ocultos.length) await modelo.setVisible(ocultos, false);
              }
              restrito = soGrupo;
              isolada = origemPedida;
            }
            const integral = ids.length > 0 || !!origemPedida;
            if (completo !== integral) {
              await modelo.setLodMode(
                integral ? LodMode.ALL_VISIBLE : LodMode.DEFAULT,
              );
              completo = integral;
            }
            if (ids.length && !signal.aborted && pedido === versao) {
              await modelo.setGhostItems(opcoes?.fios ? [] : ids, true);
              if (signal.aborted || pedido !== versao) return;
              let ordem = 0;
              for (const [cor, lote] of porCor) {
                if (signal.aborted || pedido !== versao) return;
                if (opcoes?.fios) continue;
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
            if (ids.length && !signal.aborted && (foco || ids.length > 1)) {
              const caixas = await modelo.getBoxes(ids);
              if (signal.aborted || pedido !== versao) return;
              if (ids.length > 1 && !opcoes?.fios && !emRevisao) {
                const centros: THREE.Vector3[] = [];
                const rgb: number[] = [];
                caixas.forEach((c, i) => {
                  const e = porId.get(ids[i]);
                  if (!e || c.isEmpty()) return;
                  centros.push(c.getCenter(new THREE.Vector3()));
                  rgb.push(
                    ...new THREE.Color(cores.get(e) ?? "#008775").toArray(),
                  );
                });
                if (centros.length) {
                  pontos.geometry.dispose();
                  pontos.geometry = new THREE.BufferGeometry().setFromPoints(
                    centros,
                  );
                  pontos.geometry.setAttribute(
                    "color",
                    new THREE.Float32BufferAttribute(rgb, 3),
                  );
                  pontos.visible = true;
                }
              }
              if (foco) {
                const caixa = caixas.reduce(
                  (acc, c) => acc.union(c),
                  new THREE.Box3(),
                );
                if (!caixa.isEmpty() && !signal.aborted && pedido === versao) {
                  mover.definir("orbita");
                  caixa.getCenter(controles.target);
                  camera.position
                    .copy(controles.target)
                    .addScaledVector(
                      new THREE.Vector3(0.8, 0.6, 1),
                      Math.max(
                        0.6,
                        caixa.getSize(new THREE.Vector3()).length(),
                      ),
                    );
                  if (ids.length > 1) {
                    const distancia =
                      ((caixa.getSize(new THREE.Vector3()).length() * 0.56) /
                        Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) *
                      Math.max(1, 1 / camera.aspect);
                    camera.position
                      .sub(controles.target)
                      .setLength(Math.max(0.6, distancia))
                      .add(controles.target);
                    if (!emRevisao) ocultar(true);
                  }
                  controles.update();
                }
              }
            }
            if (opcoes && camada && !signal.aborted && pedido === versao) {
              const nota = await camada.desenhar(
                grupo,
                opcoes,
                () => !signal.aborted && pedido === versao,
              );
              if (!signal.aborted && pedido === versao) {
                legendar(nota.aviso);
                setPercurso(nota.percurso);
              }
            }
            if (!signal.aborted) await motor.update(true);
            if (!signal.aborted && pedido === versao && grupo.length) {
              const n = pontos.visible
                ? pontos.geometry.getAttribute("position").count
                : ids.length;
              registrar(
                n +
                  " de " +
                  grupo.length +
                  " com geometria localizada" +
                  (n < grupo.length
                    ? " · confira identidades ou representações ausentes."
                    : " · posições podem se sobrepor."),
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
      integrar({
        cena,
        capturar(f) {
          captura.current = f;
          return () => {
            if (captura.current === f) captura.current = null;
          };
        },
        selecionar: (item) => acao.current(item ? [item] : []),
        topo: () => {
          nav.current?.definir("orbita");
          const distancia = camera.position.distanceTo(controles.target);
          camera.position
            .copy(controles.target)
            .add(new THREE.Vector3(0, distancia, 0.00001));
          controles.update();
          atualizar();
        },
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
      const dom = renderer.domElement;
      let inicio = new THREE.Vector2();
      dom.addEventListener(
        "pointerdown",
        (e) => {
          inicio = new THREE.Vector2(e.clientX, e.clientY);
        },
        { signal },
      );
      dom.addEventListener(
        "click",
        (e) => {
          const mouse = new THREE.Vector2(e.clientX, e.clientY);
          if (inicio.distanceTo(mouse) > 4) return;
          const pegar = plantaAberta() ? captura.current : null;
          if (pegar) {
            acompanhar(modelo.raycast({ camera, mouse, dom }))
              .then((hit) => {
                if (!signal.aborted && captura.current === pegar)
                  pegar(hit?.point, hit ? porId.get(hit.localId) : undefined);
              })
              .catch(() => {
                if (!signal.aborted && captura.current === pegar) pegar();
              });
            return;
          }
          if (plantaAberta()) return;
          const revisao = orcamentoAberto();
          const lote = revisao ? null : sessao.current;
          if (lote) {
            acompanhar(modelo.raycastAll({ camera, mouse, dom }))
              .then((hits) => {
                if (signal.aborted || sessao.current !== lote) return;
                const alvo = hits
                  ?.filter((h) => lote.ids.has(h.localId))
                  .sort((a, b) => a.distance - b.distance)[0];
                const item = alvo && porId.get(alvo.localId);
                if (item) lote.alternar(item);
                else avisar("Clique numa peça do grupo ou marque pela lista.");
              })
              .catch(() => {
                if (!signal.aborted && sessao.current === lote)
                  avisar("Use a lista para marcar esta peça.");
              });
            return;
          }
          acompanhar(modelo.raycast({ camera, mouse, dom }))
            .then((hit) => {
              if (
                signal.aborted ||
                plantaAberta() ||
                orcamentoAberto() !== revisao
              )
                return;
              const item = hit ? porId.get(hit.localId) : undefined;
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
              selecionar(item);
              acao.current(item ? [item] : []);
              if (item) {
                exibir(true);
                ocultar(false);
              }
              if (hit && !item)
                avisar("Geometria sem vínculo único no inventário IFC.");
              else if (item) avisar("");
            })
            .catch(() => {
              if (!signal.aborted) avisar("Falha ao selecionar.");
            });
        },
        { signal },
      );
      await motor.update(true);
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
      mostrar("Falha ao abrir o modelo.");
    });
    return () => {
      cancelar.abort();
      limpar();
    };
  }, [arquivo, escopo]);

  const pronto = estado.startsWith("Modelo aberto");
  function aplicarGrupo(lista: Escolhida[]) {
    definirGrupo(lista);
    mirar(undefined);
    definirTarefa(undefined);
    sessao.current = null;
    marcar(undefined);
    selecionar(undefined);
    exibir(false);
    fonte.current = "";
    filtrar("");
    acao.current(lista.map((p) => p.item));
    avisar("");
  }
  function adicionar(novas: Escolhida[]) {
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
  return (
    <>
      <div
        ref={quadro}
        className={
          planta && !livre && !recorte
            ? "cena com-planta"
            : recorte && !livre && !recolhido
              ? "cena com-orcamento"
              : "cena"
        }
      />
      <div role="status" className={pronto ? "sr" : "centro vidro"}>
        {estado}
      </div>
      {pronto && !livre && !recorte && grupo.length > 0 && (
        <SelecaoObra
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
            avisar("Tarefa criada com a seleção atual.");
          }}
          destacar={(lista) => {
            const alvo = grupo.find(({ item }) => item === lista[0]);
            mirar(lista.length === 1 && alvo ? { ...alvo } : undefined);
            acao.current(lista, true);
          }}
          limpar={() => aplicarGrupo([])}
          remover={(e) => alternarPeca(e)}
          orcar={(servico) => {
            exibir(false);
            orcar({ itens: grupo.map((p) => p.item), servico });
          }}
        />
      )}
      {pronto && planta && ambiente && (
        <div hidden={livre || !!recorte}>
          <PlantaIfc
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
            fechar={() => {
              mostrarPlanta(false);
              escolher();
            }}
          />
        </div>
      )}
      {pronto && podeOrcar && recorte && (
        <div hidden={livre || recolhido}>
          <PainelOrcamento
            obra={obra}
            escopo={escopo}
            tarefaCriada={tarefa}
            sha={sha}
            modelo={arquivo.name}
            inicial={pedidoOrcamento}
            itens={recorte.itens ?? itens}
            selecao={!!recorte.itens}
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
              acao.current(grupo, true, new Map(), false, undefined, true);
            }}
            fechar={() => {
              apontar(undefined);
              orcar(null);
              acao.current(
                marcados?.length
                  ? marcados
                  : atual
                    ? [atual]
                    : grupo.map((p) => p.item),
              );
            }}
          />
        </div>
      )}
      {recorte && recolhido && !livre && (
        <button className="vidro reabrir-orc" onClick={() => recolher(false)}>
          <Calculator /> Retomar conferência
        </button>
      )}
      <div hidden={livre || !painel || !!recorte}>
        <Consulta
          integrarSelecao={(lista) =>
            adicionar(lista.map((item) => ({ item })))
          }
          orcar={
            pronto && podeOrcar
              ? (grupo, servico) => orcar({ itens: grupo, servico })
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
          origem={origem}
          extra={extra}
          legenda={legenda}
          percurso={percurso}
          ilustrar={(grupo, o) =>
            acao.current(grupo, false, new Map(), false, o)
          }
          cobertura={cobertura}
          restringir={(grupo) =>
            acao.current(grupo, true, new Map(), true, extra)
          }
          isolar={(o) => {
            fonte.current = o;
            filtrar(o);
          }}
          destacar={(itens, foco, cores) => {
            if (cores) coresAtuais.current = cores;
            acao.current(itens, foco, cores, false, extra);
          }}
          fechar={() => {
            exibir(false);
            escolher();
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
          {pronto &&
            !painel &&
            !recorte &&
            !planta &&
            !grupo.length &&
            relatorio && (
              <details className="previa-importacao vidro">
                <summary>
                  Relatório IFC · {relatorio.avisos.length}{" "}
                  {relatorio.avisos.length === 1 ? "aviso" : "avisos"}
                </summary>
                <RelatorioImportacao dados={relatorio} local />
              </details>
            )}
          {pronto && !painel && !recorte && !planta && podeOrcar && (
            <button
              className="consultar vidro abrir-orcamento"
              aria-label="Orçamento"
              title="Orçamento e memorial de cálculo"
              onClick={() => {
                fonte.current = "";
                filtrar("");
                acao.current([]);
                orcar({ servico: "elemento" });
              }}
            >
              <Calculator />
              <span>Orçamento</span>
            </button>
          )}
          {!painel && !recorte && !planta && (
            <button
              className="consultar vidro"
              onClick={() => exibir(true)}
              aria-label="Quantitativos"
            >
              <ChartNoAxesCombined />
              <span>{origem || "Quantitativos"}</span>
            </button>
          )}

          {pronto && !painel && !recorte && !planta && (
            <button
              className="consultar vidro abrir-planta"
              aria-label="Planta 2D"
              onClick={() => {
                nav.current?.definir("orbita");
                escolher();
                explicar(false);
                mostrarPlanta(true);
              }}
            >
              <Layers />
              <span>Planta 2D</span>
            </button>
          )}
          <div className="barra ferramentas vidro">
            {(
              [
                ["orbita", "Órbita", Orbit],
                ["voo", "Voo", Plane],
                ["andar", "Caminhar", Footprints],
              ] as const
            ).map(([m, t, I]) => (
              <button
                key={m}
                disabled={!pronto || (planta && m !== "orbita")}
                title={t}
                aria-label={t}
                aria-pressed={modo === m}
                onClick={() => {
                  nav.current?.definir(m);
                  explicar(false);
                }}
              >
                <I />
                <span>{t}</span>
              </button>
            ))}
            <i />
            <button
              aria-label="Vista geral"
              title="Vista geral"
              onClick={() => {
                nav.current?.geral();
                escolher();
              }}
            >
              <Scan />
            </button>
            <button
              aria-label="Atalhos"
              title="Atalhos"
              aria-pressed={ajuda}
              onClick={() => explicar(!ajuda)}
            >
              <HelpCircle />
            </button>
            <button
              aria-label="Ocultar controles"
              title="Ocultar controles"
              onClick={() => {
                explicar(false);
                ocultar(true);
              }}
            >
              <Maximize />
            </button>
          </div>
          {ajuda && (
            <div className="ajuda vidro">
              <h2>Navegar no modelo</h2>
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
    </>
  );
}
