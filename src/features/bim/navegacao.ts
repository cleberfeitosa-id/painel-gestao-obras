import * as T from "three";
import { MeshBVH } from "three-mesh-bvh";
import type { FragmentsModel } from "@thatopen/fragments";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type Modo = "orbita" | "voo" | "andar";
const cima = new T.Vector3(0, 1, 0);
const raio = 0.23,
  altura = 1.6;

// Centro dos olhos, em metros. O passo curto impede atravessar paredes finas.
export function deslocar(olhos: T.Vector3, delta: T.Vector3, bvh: MeshBVH) {
  const passos = Math.max(1, Math.ceil(delta.length() / (raio * 0.5)));
  const segmento = new T.Line3(),
    caixa = new T.Box3();
  const superficie = new T.Vector3(),
    eixo = new T.Vector3();
  let piso = false,
    teto = false;
  for (let i = 0; i < passos; i++) {
    olhos.addScaledVector(delta, 1 / passos);
    segmento.start.copy(olhos).addScaledVector(cima, raio - altura);
    segmento.end.copy(olhos).addScaledVector(cima, -0.08);
    for (let rodada = 0; rodada < 3; rodada++) {
      caixa
        .makeEmpty()
        .expandByPoint(segmento.start)
        .expandByPoint(segmento.end)
        .expandByScalar(raio);
      let mudou = false;
      bvh.shapecast({
        intersectsBounds: (b) => b.intersectsBox(caixa),
        intersectsTriangle: (tri) => {
          const d = tri.closestPointToSegment(segmento, superficie, eixo);
          if (d >= raio || d < 1e-9) return false;
          const normal = eixo.sub(superficie).multiplyScalar(1 / d);
          if (normal.y > 0.6) piso = true;
          if (normal.y < -0.6) teto = true;
          const ajuste = normal.multiplyScalar(raio - d + 1e-6);
          segmento.start.add(ajuste);
          segmento.end.add(ajuste);
          olhos.add(ajuste);
          mudou = true;
          return false;
        },
      });
      if (!mudou) break;
    }
  }
  return { piso, teto };
}

// Testa a passada elevada sem interromper a colisao com teto e paredes.
export function caminhar(
  olhos: T.Vector3,
  delta: T.Vector3,
  bvh: MeshBVH,
  apoiado: boolean,
) {
  const avanco = new T.Vector3(delta.x, 0, delta.z);
  if (apoiado && delta.y <= 0 && avanco.lengthSq() > 0) {
    const maximo = 0.23;
    const origem = olhos
      .clone()
      .add(avanco)
      .addScaledVector(avanco.clone().normalize(), raio);
    origem.y += maximo + 0.001 - altura;
    const topo = bvh.raycastFirst(
      new T.Ray(origem, new T.Vector3(0, -1, 0)),
      T.DoubleSide,
      0,
      maximo + 0.006,
    );
    if (topo?.face && Math.abs(topo.face.normal.y) > 0.9) {
      const subir = Math.max(0, topo.point.y - olhos.y + altura + 0.00001);
      const tentativa = olhos.clone();
      const livre = !deslocar(tentativa, new T.Vector3(0, subir, 0), bvh).teto;
      if (livre) {
        deslocar(tentativa, avanco, bvh);
        // A ponta do pe ja encontra apoio antes de o centro cruzar a borda.
        const ganho = tentativa.y - olhos.y;
        if (
          ganho >= 0 &&
          ganho <= maximo + 0.001 &&
          tentativa.clone().sub(olhos).dot(avanco) >= avanco.lengthSq() * 0.99
        ) {
          olhos.copy(tentativa);
          return { teto: false, piso: true };
        }
      }
    }
  }
  return deslocar(olhos, delta, bvh);
}

async function gerarColisores(modelo: FragmentsModel, signal: AbortSignal) {
  const classes = await modelo.getItemsOfCategories([
    /^IFC(WALL.*|SLAB.*|STAIR.*|RAMP.*|PLATE|COLUMN.*|BUILDINGELEMENTPART|FOOTING)$/i,
  ]);
  const ids = Array.from(new Set(Object.values(classes).flat()));
  const posicoes: number[] = [];
  const p = new T.Vector3();
  modelo.object.updateMatrixWorld();
  for (let i = 0; i < ids.length; i += 128) {
    signal.throwIfAborted();
    const dados = await modelo.getItemsGeometry(ids.slice(i, i + 128), 0);
    for (const grupo of dados)
      for (const malha of grupo) {
        if (!malha.positions) continue;
        const m = new T.Matrix4().multiplyMatrices(
          modelo.object.matrixWorld,
          malha.transform,
        );
        const n = malha.indices?.length ?? malha.positions.length / 3;
        if (posicoes.length + n * 3 > 18000000)
          throw Error("Geometria excede o limite local");
        for (let j = 0; j < n; j++) {
          p.fromArray(
            malha.positions,
            3 * (malha.indices?.[j] ?? j),
          ).applyMatrix4(m);
          posicoes.push(p.x, p.y, p.z);
        }
      }
  }
  signal.throwIfAborted();
  if (!posicoes.length) throw Error("Sem superficies");
  const geometria = new T.BufferGeometry();
  geometria.setAttribute("position", new T.Float32BufferAttribute(posicoes, 3));
  return new MeshBVH(geometria);
}

export function navegacao(
  camera: T.PerspectiveCamera,
  orbita: OrbitControls,
  modelo: FragmentsModel,
  signal: AbortSignal,
  atualizar: () => void,
  informar: (m: Modo, aviso: string) => void,
) {
  const dom = orbita.domElement as HTMLCanvasElement;
  const teclas = new Set<string>();
  let modo: Modo = "orbita",
    arraste = false,
    velY = 0,
    anterior = 0,
    ultima = 0;
  let bvh: MeshBVH | undefined, carga: Promise<MeshBVH> | undefined;
  let alvo = false,
    apoiado = false;
  const limite = modelo.box.min.y - 4;
  const frente = new T.Vector3(),
    lado = new T.Vector3(),
    delta = new T.Vector3();
  const inicial = camera.position.clone(),
    centro = orbita.target.clone();
  function trocar(novo: Modo) {
    teclas.clear();
    apoiado = false;
    velY = 0;
    arraste = false;
    alvo = false;
    if (novo === "orbita" && modo !== "orbita")
      orbita.target
        .copy(camera.position)
        .addScaledVector(camera.getWorldDirection(frente), 4);
    modo = novo;
    orbita.enabled = modo === "orbita";
    dom.style.cursor = modo === "orbita" ? "grab" : "crosshair";
    camera.rotation.reorder("YXZ");
    informar(modo, "");
  }
  function geral() {
    trocar("orbita");
    camera.position.copy(inicial);
    orbita.target.copy(centro);
    orbita.update();
    atualizar();
  }
  function posicionar(evento: PointerEvent | MouseEvent) {
    if (!bvh) return;
    const rect = dom.getBoundingClientRect();
    const mouse = new T.Vector2(
      ((evento.clientX - rect.left) * 2) / rect.width - 1,
      1 - ((evento.clientY - rect.top) * 2) / rect.height,
    );
    const raioMouse = new T.Raycaster();
    raioMouse.setFromCamera(mouse, camera);
    const hit = bvh.raycastFirst(raioMouse.ray, T.DoubleSide);
    if (!hit?.face || Math.abs(hit.face.normal.y) < 0.6) {
      informar(modo, "Escolha uma superfície horizontal visível.");
      return;
    }
    const olho = hit.point.clone().addScaledVector(cima, altura + 0.015);
    deslocar(olho, new T.Vector3(), bvh);
    if (Math.abs(olho.y - hit.point.y - altura) > 0.12) {
      informar(modo, "Escolha um piso com espaço livre.");
      return;
    }
    dom.tabIndex = -1;
    dom.focus({ preventScroll: true });
    camera.position.copy(olho);
    camera.rotation.x = 0;
    alvo = false;
    velY = 0;
    informar(modo, "");
    atualizar();
  }
  function definir(novo: Modo) {
    trocar(novo);
    if (modo !== "andar") return;
    alvo = true;
    informar(modo, "Preparando pisos e paredes…");
    carga ??= gerarColisores(modelo, signal);
    carga
      .then((dados) => {
        if (signal.aborted) {
          dados.geometry.dispose();
          return;
        }
        bvh = dados;
        if (modo === "andar" && alvo)
          informar(modo, "Clique no piso para iniciar a caminhada.");
      })
      .catch(() => {
        carga = undefined;
        if (!signal.aborted && modo === "andar") {
          trocar("voo");
          informar("voo", "Colisão indisponível neste modelo.");
        }
      });
  }
  function girar(x: number, y: number) {
    camera.rotation.y -= x;
    camera.rotation.x = T.MathUtils.clamp(camera.rotation.x - y, -1.54, 1.54);
    camera.rotation.z = 0;
  }
  dom.addEventListener(
    "click",
    (e) => {
      if (alvo) {
        e.stopImmediatePropagation();
        posicionar(e);
      }
    },
    { capture: true, signal },
  );
  dom.addEventListener(
    "pointerdown",
    (e) => {
      if (modo === "orbita" || alvo) return;
      dom.setPointerCapture(e.pointerId);
      arraste = true;
    },
    { signal },
  );
  dom.addEventListener(
    "pointermove",
    (e) => {
      if (arraste && modo !== "orbita") {
        girar(e.movementX * 0.003, e.movementY * 0.003);
        atualizar();
      }
    },
    { signal },
  );
  dom.addEventListener(
    "lostpointercapture",
    () => {
      arraste = false;
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (e.code === "Space" && modo === "andar" && !alvo) {
        if (
          e.target instanceof HTMLElement &&
          e.target.closest("button,summary,a")
        )
          return;
        e.preventDefault();
        if (!e.repeat && apoiado) {
          velY = 3.6;
          apoiado = false;
        }
        return;
      }
      if (e.code === "Escape") {
        trocar("orbita");
        return;
      }
      if (!/^(Key[WASDQERF]|ShiftLeft|ShiftRight)$/.test(e.code)) return;
      if (modo === "orbita" && e.code.startsWith("Key")) {
        const acelerar = e.shiftKey;
        trocar("voo");
        if (acelerar) teclas.add("ShiftLeft");
      }
      teclas.add(e.code);
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (e) => {
      teclas.delete(e.code);
      if (!e.shiftKey) {
        teclas.delete("ShiftLeft");
        teclas.delete("ShiftRight");
      }
    },
    { signal },
  );
  window.addEventListener(
    "blur",
    () => {
      teclas.clear();
      arraste = false;
    },
    { signal },
  );
  signal.addEventListener("abort", () => bvh?.geometry.dispose(), {
    once: true,
  });
  const tecla = (s: string) => Number(teclas.has("Key" + s));
  function quadro(agora: number) {
    const dt = Math.min(0.05, (agora - anterior) / 1000);
    anterior = agora;
    if (modo === "orbita" || alvo || !dt) return;
    const giro = (tecla("E") - tecla("Q")) * dt * 1.6;
    if (giro) girar(giro, 0);
    camera.getWorldDirection(frente);
    if (modo === "andar") {
      frente.y = 0;
      frente.normalize();
    }
    lado.crossVectors(frente, cima).normalize();
    delta
      .copy(frente)
      .multiplyScalar(tecla("W") - tecla("S"))
      .addScaledVector(lado, tecla("D") - tecla("A"));
    if (modo === "voo") delta.y += tecla("R") - tecla("F");
    const rapido = teclas.has("ShiftLeft") || teclas.has("ShiftRight");
    delta
      .normalize()
      .multiplyScalar(
        dt * (modo === "andar" ? (rapido ? 4 : 1.8) : rapido ? 18 : 5),
      );
    const moveu = delta.lengthSq() > 0 || !!giro;
    if (modo === "andar" && bvh) {
      velY = Math.max(-14, velY - 9.81 * dt);
      delta.y = velY * dt;
      const choque = caminhar(camera.position, delta, bvh, apoiado);
      apoiado = choque.piso && velY <= 0;
      if ((choque.piso && velY < 0) || (choque.teto && velY > 0)) velY = 0;
      if (camera.position.y < limite) {
        geral();
        return;
      }
    } else camera.position.add(delta);
    if ((moveu || velY) && agora - ultima > 40) {
      ultima = agora;
      atualizar();
    }
  }
  return { quadro, definir, geral };
}
