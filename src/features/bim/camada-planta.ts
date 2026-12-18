import type { Orientacao } from "@/features/bim/vista-modelo";
import * as THREE from "three";
import type { Elemento } from "@/features/bim/quantitativos";
import { transformar, type Matriz } from "@/features/bim/alinhamento";
import type { PontoPdf } from "@/lib/supabase/database.types";

export type Captura = (p?: THREE.Vector3, item?: Elemento) => void;
export type CenaPlanta = {
  cena: THREE.Scene;
  orientar: (vista: Orientacao) => void;
  filtrarPlanta: (nivel: string, simbolos?: ReadonlySet<number>) => void;
  centros: (
    ids: number[],
  ) => Promise<((PontoPdf & { z: number }) | undefined)[]>;
  selecionar: (item?: Elemento) => void;
  capturar: (f: Captura, ponto?: boolean, snap?: boolean) => () => void;
};

export function projetarPagina(
  cena: THREE.Scene,
  tela: HTMLCanvasElement,
  cantos: PontoPdf[],
  matriz: Matriz,
  [u, v, s, t]: number[],
) {
  const vertices = cantos.map((p) => {
    const { x, y, z } = transformar(matriz, { ...p, z: 0 });
    return new THREE.Vector3(x, z, -y);
  });
  const g = new THREE.BufferGeometry().setFromPoints(vertices);
  g.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute([u, v, s, v, s, t, u, t], 2),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const textura = new THREE.CanvasTexture(tela);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map: textura,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const plano = new THREE.Mesh(g, material);
  plano.renderOrder = 900;
  cena.add(plano);
  return {
    configurar(visivel: boolean, opacidade: number, atraves: boolean) {
      plano.visible = visivel;
      material.opacity = opacidade / 100;
      material.depthTest = !atraves;
    },
    destruir() {
      cena.remove(plano);
      textura.dispose();
      material.dispose();
      g.dispose();
    },
  };
}

export function marcarNaCena(
  cena: THREE.Scene,
  pontos: { x: number; y: number; z: number }[],
) {
  const g = new THREE.BufferGeometry().setFromPoints(
    pontos.map((p) => new THREE.Vector3(p.x, p.z, -p.y)),
  );
  const m = new THREE.PointsMaterial({
    color: 0xd03712,
    size: 9,
    sizeAttenuation: false,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const marcas = new THREE.Points(g, m);
  marcas.renderOrder = 1001;
  cena.add(marcas);
  return () => {
    cena.remove(marcas);
    m.dispose();
    g.dispose();
  };
}
