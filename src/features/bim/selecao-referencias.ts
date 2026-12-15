import * as T from "three";
import type { ReferenciaIfc } from "@/features/bim/referencias-ifc";

type Selecao = {
  objeto: T.Mesh;
  planta: boolean;
  corte: number | null;
  pontos: ReferenciaIfc[];
};

// Mantem os marcadores no referencial do modelo isolado durante zoom e orbita.
export function selecaoReferencias(
  canvas: HTMLCanvasElement,
  camera: T.OrthographicCamera,
  marcar: (p: ReferenciaIfc | null) => void,
) {
  let selecao: Selecao | null = null;
  let referencias: ReferenciaIfc[] = [];
  let inicio: { x: number; y: number; id: number } | null = null;
  const marcadores = ["A", "B"].map((letra) => {
    const el = document.createElement("span");
    el.textContent = letra;
    el.className = "referencia-ifc";
    el.hidden = true;
    canvas.parentElement!.append(el);
    return el;
  });
  function atualizar() {
    marcadores.forEach((el, i) => {
      const p = referencias[i];
      el.hidden = !p;
      if (!p) return;
      const tela = new T.Vector3(p.x, p.z, -p.y).project(camera);
      el.style.left = (tela.x + 1) * 50 + "%";
      el.style.top = (1 - tela.y) * 50 + "%";
    });
  }
  function pressionar(e: PointerEvent) {
    inicio =
      selecao && e.isPrimary && e.button === 0
        ? { x: e.clientX, y: e.clientY, id: e.pointerId }
        : null;
  }
  function mover(e: PointerEvent) {
    if (inicio && Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) > 4)
      inicio = null;
  }
  function cancelar() {
    inicio = null;
  }
  function soltar(e: PointerEvent) {
    mover(e);
    if (!selecao || inicio?.id !== e.pointerId) return;
    inicio = null;
    const { objeto, planta, corte } = selecao;
    const rect = canvas.getBoundingClientRect();
    const mouse = new T.Vector2(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    );
    const raio = new T.Raycaster();
    raio.setFromCamera(mouse, camera);
    // A planta permite marcar tambem cruzamentos de eixos em espacos vazios.
    const ponto = planta
      ? raio.ray.intersectPlane(
          new T.Plane(new T.Vector3(0, 1, 0), -(corte ?? 0)),
          new T.Vector3(),
        )
      : raio
          .intersectObject(objeto, false)
          .find((hit) => corte === null || hit.point.y <= corte + 1e-6)?.point;
    marcar(ponto ? { x: ponto.x, y: -ponto.z, z: ponto.y } : null);
  }
  canvas.addEventListener("pointerdown", pressionar);
  canvas.addEventListener("pointermove", mover);
  canvas.addEventListener("pointerup", soltar);
  canvas.addEventListener("pointercancel", cancelar);
  return {
    configurar(valor: Selecao | null, previa: ReferenciaIfc[]) {
      referencias = valor?.pontos ?? previa;
      selecao = valor;
      canvas.style.cursor = valor ? "crosshair" : "";
    },
    atualizar,
    destruir() {
      canvas.removeEventListener("pointerdown", pressionar);
      canvas.removeEventListener("pointermove", mover);
      canvas.removeEventListener("pointerup", soltar);
      canvas.removeEventListener("pointercancel", cancelar);
      marcadores.forEach((el) => el.remove());
    },
  };
}
