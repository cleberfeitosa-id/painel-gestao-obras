import { SnappingClass, type FragmentsModel } from "@thatopen/fragments";
import { Vector2, type PerspectiveCamera, type WebGLRenderer } from "three";
import { encaixeVisivel } from "@/features/bim/vista-modelo";

// No maximo uma previa no worker, mesmo com movimento continuo do mouse.
export function prepararSnap(
  modelo: FragmentsModel,
  camera: PerspectiveCamera,
  renderer: WebGLRenderer,
  signal: AbortSignal,
  bloqueados: () => ReadonlySet<number>,
  ativo: () => boolean,
  acompanhar: <T>(p: Promise<T>) => Promise<T>,
) {
  const dom = renderer.domElement;
  const marca = document.createElement("span");
  marca.className = "encaixe-ifc";
  marca.hidden = true;
  dom.parentElement!.append(marca);
  let pedido = 0,
    ocupado = false,
    proximo: Vector2 | undefined;
  async function buscar(mouse: Vector2) {
    const hits = await acompanhar(
      modelo.raycastWithSnapping({
        dom,
        camera,
        mouse,
        snappingClasses: [SnappingClass.POINT, SnappingClass.LINE],
      }),
    );
    return encaixeVisivel(
      hits,
      bloqueados(),
      renderer.clippingPlanes,
      camera,
      mouse,
      dom.getBoundingClientRect(),
    );
  }
  function limpar() {
    ++pedido;
    proximo = undefined;
    marca.hidden = true;
  }
  async function prever() {
    if (ocupado) return;
    ocupado = true;
    try {
      while (proximo && !signal.aborted) {
        const mouse = proximo,
          id = pedido;
        proximo = undefined;
        const v = await buscar(mouse).catch(() => undefined);
        if (signal.aborted || id !== pedido || !ativo()) continue;
        marca.hidden = !v;
        if (v) {
          marca.style.left = `${v.x}px`;
          marca.style.top = `${v.y}px`;
          marca.textContent =
            v.hit.snappingClass === SnappingClass.POINT ? "Vértice" : "Aresta";
        }
      }
    } finally {
      ocupado = false;
    }
  }
  dom.addEventListener(
    "pointermove",
    (e) => {
      if (!ativo() || e.altKey || e.buttons) {
        limpar();
        return;
      }
      proximo = new Vector2(e.clientX, e.clientY);
      ++pedido;
      void prever();
    },
    { signal },
  );
  dom.addEventListener("pointerleave", limpar, { signal });
  dom.addEventListener("wheel", limpar, { signal });
  signal.addEventListener("abort", () => marca.remove(), { once: true });
  return { limpar, buscar };
}
