import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { montar } from "@/features/bim/quadro";
import type { Linha } from "@/features/bim/cargas";
type Plano = ReturnType<typeof montar>;
const cores: Record<string, string> = {
  R: "#ffffff",
  S: "#18202b",
  T: "#e53732",
};
export function Vista({ m, ls }: { m: Plano; ls: Linha[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tres, alternar] = useState(false),
    [interior, abrir] = useState(true),
    [acrilico, cobrir] = useState(true);
  useEffect(() => {
    const dom = ref.current!;
    const { W, H, D, tri, pecas } = m;
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    dom.append(renderer.domElement);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 5000);
    camera.position.set(tres ? 680 : 0, tres ? 360 : 0, 1500);
    const controle = new OrbitControls(camera, renderer.domElement);
    controle.enableRotate = tres;
    controle.minZoom = 0.65;
    controle.maxZoom = 7;
    controle.update();
    const sol = new T.DirectionalLight(0xfff9ed, 2.05);
    sol.position.set(400, 700, 1050);
    scene.add(sol, new T.HemisphereLight(0xffffff, 0x90a1bb, 1.65));
    const caixa = new T.BoxGeometry();
    const cilindro = new T.CylinderGeometry(0.5, 0.5, 1, 24).rotateX(
      Math.PI / 2,
    );
    const materiais = new Map<string, T.MeshStandardMaterial>();
    const texturas: T.CanvasTexture[] = [];
    function forma(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      cor: string,
      redondo = false,
      op = 1,
    ) {
      const k = cor + op;
      if (!materiais.has(k))
        materiais.set(
          k,
          new T.MeshStandardMaterial({
            color: cor,
            roughness: 0.55,
            metalness: 0.1,
            transparent: op < 1,
            opacity: op,
            depthWrite: op === 1,
          }),
        );
      const o = new T.Mesh(redondo ? cilindro : caixa, materiais.get(k));
      o.position.set(x - W / 2, H / 2 - y, z - D / 2);
      o.scale.set(w, h, d);
      scene.add(o);
      return o;
    }
    function texto(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      s: string,
      fundo = "#e6edf1",
      tinta = "#152d3a",
    ) {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w * 6);
      c.height = Math.ceil(h * 6);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = fundo;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = tinta;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold " + Math.floor(c.height * 0.78) + "px Arial";
      ctx.fillText(s, c.width / 2, c.height * 0.52, c.width * 0.95);
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      texturas.push(map);
      const o = forma(x, y, z, w, h, 1, "#ffffff");
      const mat = new T.MeshStandardMaterial({ map });
      materiais.set("label" + texturas.length, mat);
      o.material = mat;
    }
    forma(W / 2, H / 2, 0, W, H, 12, "#516575");
    forma(W / 2, H / 2, 8, W - 18, H - 18, 6, "#b6c2cb");
    for (const x of [4, W - 4]) forma(x, H / 2, D / 2, 8, H, D, "#627485");
    for (const y of [4, H - 4]) forma(W / 2, y, D / 2, W, 8, D, "#697b88");
    if (!interior) {
      forma(W / 2, H / 2, D, W - 7, H - 7, 10, "#ced8dd");
      texto(W / 2, 44, D + 6, 128, 22, "DISTRIBUIÇÃO");
      forma(W - 35, H / 2, D + 11, 16, 72, 12, "#263645");
      m.comandos.forEach((s, i) => {
        const x = 55 + (i % 6) * 55,
          y = 96 + Math.floor(i / 6) * 55;
        forma(x, y, D + 10, 36, 36, 12, "#2c3b43", true);
        forma(
          x,
          y,
          D + 18,
          27,
          27,
          9,
          /sinaleir/i.test(s) ? "#f9a431" : "#118469",
          true,
        );
        if (/seletor/i.test(s)) forma(x, y, D + 24, 6, 26, 5, "#fcfcfd");
      });
    } else {
      const centro = W / 2;
      const { inicio, saidaGeral, comprimentoBarra } = m;
      const meio = saidaGeral + comprimentoBarra / 2;
      const fases = tri ? ["R", "S", "T"] : ["R"];
      const barraX = (f: string) =>
        centro + (tri ? ("RST".indexOf(f) - 1) * (m.tronco.largura + 4) : 0);
      function condutor(
        x: number,
        y: number,
        xx: number,
        yy: number,
        z: number,
        cor: string,
        w = 5,
        espessura = w,
      ) {
        const len = Math.hypot(xx - x, yy - y);
        if (!len) return;
        forma(
          (x + xx) / 2,
          (y + yy) / 2,
          z,
          w,
          len + 1,
          espessura,
          cor,
        ).rotation.z = Math.atan2(xx - x, yy - y);
      }
      for (const x of [26, W - 26]) {
        forma(x, H / 2, 33, 23, H - 60, 40, "#8195a3");
        for (let y = 36; y < H - 34; y += 10)
          forma(x, y, 54, 14, 4, 2, "#4b606e");
      }
      for (const lado of [-1, 1]) {
        const w = W / 2 - 80,
          x = centro + lado * (42 + w / 2);
        forma(x, inicio - 39, 32, w, 21, 25, "#8397a6");
        for (let i = 5; i < w; i += 10)
          forma(x - w / 2 + i, inicio - 39, 45, 4, 14, 2, "#43596b");
      }
      for (const t of m.trilhos) {
        forma(
          t.x,
          t.y,
          24,
          t.lado ? 35 : t.comprimento,
          t.lado ? t.comprimento : 35,
          12,
          "#8193a3",
        );
        for (const v of [-16, 16])
          forma(
            t.x + (t.lado ? v : 0),
            t.y + (t.lado ? 0 : v),
            32,
            t.lado ? 3 : t.comprimento,
            t.lado ? t.comprimento : 3,
            6,
            "#e9f2f6",
          );
      }
      for (const [i, t] of ["N", "PE"].entries()) {
        const w = (W - 160) / 2,
          x = i ? W - 50 - w / 2 : 50 + w / 2;
        forma(x, 41, 30, w + 6, 32, 25, i ? "#08735b" : "#115c9c");
        forma(x, 41, 47, w, 16, 10, "#d5a260");
        texto(x, 20, 49, 35, 12, t);
        ls.forEach((l, j) => {
          const diam = m.furos[j];
          forma(
            x - w / 2 + ((j + 0.5) * w) / ls.length,
            41,
            53,
            diam,
            diam,
            2,
            "#394252",
            true,
          );
        });
      }
      const geral = pecas.find((p) => p.principal);
      for (const [i, f] of fases.entries()) {
        const x = barraX(f);
        if (geral) {
          const tx = centro + ((i + 0.5) / fases.length - 0.5) * geral.largura;
          condutor(tx, 7, tx, geral.cy - geral.altura / 2, 68, cores[f], 9);
          condutor(tx, saidaGeral, x, saidaGeral + 18, 66, cores[f], 10);
        }
        forma(
          x,
          meio + 9,
          59,
          m.tronco.largura,
          comprimentoBarra - 18,
          m.tronco.espessura,
          "#bb7131",
        );
        forma(
          x,
          meio + 9,
          60 + m.tronco.espessura / 2,
          m.tronco.largura * 0.92,
          comprimentoBarra - 20,
          2,
          cores[f],
        );
        texto(
          x,
          saidaGeral + 31,
          77,
          12,
          13,
          f,
          cores[f],
          f === "R" ? "#122433" : "#ffffff",
        );
      }
      for (const p of pecas) {
        const { cx: x, cy: y, largura: w, lado, altura: h } = p;
        const l = p.linha;
        const tinta = l ? cores[l.fase] : undefined;
        if (lado)
          for (let j = 0; j < p.polos; j++) {
            const f = p.polos === 3 && tri ? fases[j] : l?.fase;
            const cor = f ? cores[f] : "#5c7386";
            const yy = y - lado * ((j + 0.5) / p.polos - 0.5) * w;
            const origem = f ? barraX(f) : centro + lado * 24;
            const entrada = x - (lado * h) / 2;
            const saida = x + (lado * h) / 2;
            condutor(
              origem,
              yy,
              entrada,
              yy,
              72,
              cor,
              m.derivacao.largura,
              m.derivacao.espessura,
            );
            forma(origem, yy, 76, 5, 5, 2, "#b58a5f", true);
            condutor(saida, yy, lado < 0 ? 31 : W - 31, yy, 62, cor, 4);
          }
        const inicial = scene.children.length;
        forma(x, y, 53, w, h, 45, "#8e9eaa");
        forma(x, y, 76, w - 1, h - 2, 12, p.dps ? "#b8d5df" : "#e5e9e8");
        forma(x, y, 90, w - 2, 48, 18, p.dr ? "#ffe5b2" : "#fafafa");
        for (let j = 0; j < p.polos; j++)
          for (const v of [11 - h / 2, h / 2 - 11]) {
            const tx = x - w / 2 + ((j + 0.5) * w) / p.polos;
            forma(tx, y + v, 83, 10, 10, 3, "#2d3840", true);
            forma(tx, y + v, 85, 7, 7, 2, "#9daab3", true);
            forma(tx, y + v, 86.5, 6, 1.3, 1, "#394250").rotation.z = 0.65;
          }
        texto(
          x,
          y - 16,
          100,
          w - 4,
          10,
          p.dps ? "DPS" : p.dr ? "DR" : p.a ? p.curva + p.a + "A" : "—",
        );
        forma(x, y, 101, w - 6, 15, 5, "#22313d");
        forma(
          x,
          y - 3,
          106,
          w - 8,
          7,
          7,
          p.dps ? "#2db384" : p.caixa ? "#d9473f" : "#506479",
        );
        texto(
          x,
          y + 16,
          100,
          w - 4,
          10,
          p.principal
            ? "GERAL"
            : p.retaguarda
              ? "PROT. DPS"
              : l
                ? l.nome.split(" - ")[0]
                : "P" + (p.i + 1),
          "#103d51",
          "#fff",
        );
        if (tinta) forma(x, y + 25, 101, w - 4, 3, 2, tinta);
        if (lado) {
          const origem = new T.Vector3(x - W / 2, H / 2 - y, 0);
          const eixo = new T.Vector3(0, 0, 1);
          for (const obj of scene.children.slice(inicial)) {
            obj.position
              .sub(origem)
              .applyAxisAngle(eixo, (lado * Math.PI) / 2)
              .add(origem);
            obj.rotateZ((lado * Math.PI) / 2);
          }
        }
      }
      if (acrilico && tri) {
        forma(
          centro,
          meio,
          114,
          m.cobertura,
          comprimentoBarra,
          4,
          "#82d5ef",
          false,
          0.22,
        );
        for (const x of [
          centro - m.cobertura / 2 + 1,
          centro + m.cobertura / 2 - 1,
        ]) {
          forma(x, meio, 117, 1.4, comprimentoBarra, 2, "#def8ff");
          for (const y of [saidaGeral + 7, H - 59])
            forma(x, y, 119, 6, 6, 4, "#758b97", true);
        }
      }
    }
    const render = () => renderer.render(scene, camera);
    const resize = new ResizeObserver(() => {
      const w = dom.clientWidth,
        h = dom.clientHeight;
      if (!w || !h) return;
      const escala =
        Math.max(
          (W + (tres ? D * 0.65 : 0)) / w,
          (H + (tres ? D * 0.38 : 0)) / h,
        ) * 0.53;
      camera.left = -w * escala;
      camera.right = w * escala;
      camera.top = h * escala;
      camera.bottom = -h * escala;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      render();
    });
    resize.observe(dom);
    controle.addEventListener("change", render);
    return () => {
      controle.dispose();
      resize.disconnect();
      materiais.forEach((m) => m.dispose());
      texturas.forEach((t) => t.dispose());
      caixa.dispose();
      cilindro.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [m, ls, tres, interior, acrilico]);
  return (
    <section>
      <div className="qd-ops">
        <button aria-pressed={!tres} onClick={() => alternar(false)}>
          2D
        </button>
        <button aria-pressed={tres} onClick={() => alternar(true)}>
          3D
        </button>
        <button onClick={() => abrir(!interior)}>
          {interior ? "Ver porta" : "Ver interior"}
        </button>
        {interior && m.tri && (
          <button aria-pressed={acrilico} onClick={() => cobrir(!acrilico)}>
            Acrílico
          </button>
        )}
      </div>
      <div ref={ref} className="gabinete" aria-label="Vista do quadro" />
      <small>
        Zoom pela roda · arraste em 3D. Anilhas e fases sugeridas pela ordem dos
        circuitos. P indica posição sem circuito atribuído.
      </small>
    </section>
  );
}
