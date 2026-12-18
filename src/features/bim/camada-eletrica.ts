import { etiquetaPeca } from "@/features/bim/estatisticas-ifc";
import type { Servico } from "@/features/bim/execucao";
import { possiveis, funcao, type Distancia } from "@/features/bim/cargas";
import * as T from "three";
import type { FragmentsModel } from "@thatopen/fragments";
import {
  perfil,
  type Perfil,
  type ConsultaEletrica,
} from "@/features/bim/eletrica";
import { eixosDoTrecho, inferir } from "@/features/bim/rede";
import type { Elemento } from "@/features/bim/quantitativos";

export type Camada = {
  modo?: "rota" | "circuito" | "todos";
  fases?: Record<string, string>;
  registrar?: (
    d: Map<string, Distancia>,
    compartilhados: Map<Elemento, string[]>,
  ) => void;
  etiquetas: boolean;
  dadosIfc?: { medida?: Servico };
  fios: boolean;
  rota: boolean;
  consulta: ConsultaEletrica | "";
  caminho: string[];
};
const cores: Record<string, string> = {
  "azul claro": "#28afff",
  branco: "#ffffff",
  "verde-amarelo": "#10b754",
  amarelo: "#ffcc00",
  preto: "#171a26",
  vermelho: "#fc3032",
  verde: "#11985b",
  azul: "#1655ed",
};
function cabos(p: Perfil, o: Camada) {
  return p.cabos.filter((c) => {
    const seq =
      o.consulta === "cor"
        ? [c.cor, c.bitola, c.tipo]
        : o.consulta === "bitola"
          ? [c.bitola, c.cor, c.tipo]
          : o.consulta === "cabo"
            ? [c.tipo, c.bitola, c.cor]
            : [];
    return !seq.length || o.caminho.every((v, i) => seq[i] === v);
  });
}
const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
function texto(p: Perfil, o: Camada) {
  const cs = cabos(p, o);
  const circuito = Array.from(
    p.circuitos.values(),
    (c) => c.quadro + " · " + c.nome.split(" - ")[0],
  ).join(", ");
  const titulo = p.nome + " · " + (circuito || p.e.nome);
  if (p.e.classe === "IfcCableCarrierSegment")
    return [
      titulo,
      p.familia +
        (p.comprimento === undefined ? "" : " · " + fmt(p.comprimento) + " m"),
      ...cs.map((c) => c.cor + " " + c.bitola + " · " + fmt(c.m) + " m"),
    ];
  return [
    titulo,
    p.watts !== undefined
      ? p.tipo + " · " + fmt(p.watts) + " W estimados"
      : p.tipo,
  ];
}
export function camadaEletrica(
  modelo: FragmentsModel,
  cena: T.Scene,
  dom: HTMLElement,
  camera: T.Camera,
  itens: Elemento[],
) {
  const caixas = new Map<Elemento, T.Box3>();
  const marcas: { centro: T.Vector3; rotulo: string[] }[] = [];
  const etiquetas = Array.from({ length: 10 }, () => {
    const el = document.createElement("div");
    el.className = "etiqueta-ifc";
    el.hidden = true;
    dom.append(el);
    return el;
  });
  let tracos: T.LineSegments<T.BufferGeometry, T.LineBasicMaterial> | undefined;
  let malha:
    | T.InstancedMesh<T.CylinderGeometry, T.MeshBasicMaterial>
    | undefined;
  function limpar() {
    marcas.length = 0;
    etiquetas.forEach((el) => (el.hidden = true));
    if (tracos) {
      cena.remove(tracos);
      tracos.geometry.dispose();
      tracos.material.dispose();
      tracos = undefined;
    }
    if (malha) {
      cena.remove(malha);
      malha.geometry.dispose();
      malha.material.dispose();
      malha.dispose();
      malha = undefined;
    }
  }
  const proj = new T.Vector3();
  let tempo = 0;
  function atualizar(agora: number) {
    if (!marcas.length || agora - tempo < 85) return;
    tempo = agora;
    const w = dom.clientWidth,
      h = dom.clientHeight;
    // A cena ja reserva o espaco do painel lateral. Nao usar coordenadas globais.
    const fim = w - 8;
    const ocupados: { x: number; y: number }[] = [];
    const candidatos = marcas
      .flatMap((m) => {
        proj.copy(m.centro).project(camera);
        if (Math.abs(proj.z) > 1) return [];
        const x = ((proj.x + 1) * w) / 2,
          y = ((1 - proj.y) * h) / 2;
        if (x < 6 || x > fim || y < 70 || y > h - 84) return [];
        return [{ x, y, m, d: camera.position.distanceToSquared(m.centro) }];
      })
      .sort((a, b) => a.d - b.d);
    for (const { x, y, m } of candidatos) {
      const left = Math.min(x + 6, fim - 180),
        top = Math.max(72, Math.min(y - 20, h - 168));
      if (
        left < 5 ||
        ocupados.some(
          (p) => Math.abs(left - p.x) < 187 && Math.abs(top - p.y) < 89,
        )
      )
        continue;
      const el = etiquetas[ocupados.length];
      el.hidden = false;
      el.style.transform =
        "translate(" + Math.round(left) + "px," + Math.round(top) + "px)";
      const t =
        m.rotulo.slice(0, 4).join("\n") +
        (m.rotulo.length > 4 ? " +" + (m.rotulo.length - 4) : "");
      if (el.textContent !== t) {
        el.textContent = t;
        el.title = m.rotulo.join("\n");
      }
      ocupados.push({ x: left, y: top });
      if (ocupados.length === etiquetas.length) break;
    }
    for (let i = ocupados.length; i < etiquetas.length; i++)
      etiquetas[i].hidden = true;
  }
  async function desenhar(
    grupo: Elemento[],
    o: Camada,
    vigente: () => boolean,
  ) {
    const origens = new Set(grupo.map((e) => e.origem));
    const rede = o.rota
      ? itens.filter(
          (e) =>
            origens.has(e.origem) &&
            /^(IfcCableCarrierSegment|IfcElectricDistributionBoard|IfcDistributionBoard)$/.test(
              e.classe,
            ),
        )
      : [];
    const demanda = o.rota
      ? itens
          .filter(
            (e) =>
              origens.has(e.origem) &&
              e.campos.some((c) => c.conjunto === "Circuito"),
          )
          .map(perfil)
          .map((p) => ({
            e: p.e,
            circuitos: Array.from(p.circuitos.values())
              .filter((c) => c.quadro === o.caminho[0])
              .map((c) => c.nome),
          }))
          .filter((p) => p.circuitos.length)
      : [];
    const faltam = [
      ...new Set([...grupo, ...rede, ...demanda.map((p) => p.e)]),
    ].filter((e) => e.id !== undefined && !caixas.has(e));
    if (faltam.length) {
      const b = await modelo.getBoxes(faltam.map((e) => e.id!));
      if (!vigente()) return { aviso: "", percurso: [] };
      faltam.forEach((e, i) => {
        if (b[i] && !b[i].isEmpty()) caixas.set(e, b[i]);
      });
    }
    if (o.dadosIfc) {
      for (const e of grupo) {
        const caixa = caixas.get(e);
        if (caixa)
          marcas.push({
            centro: caixa.getCenter(new T.Vector3()),
            rotulo: etiquetaPeca(e, o.dadosIfc.medida),
          });
      }
      return { aviso: "", percurso: [] };
    }
    const perfis = grupo.filter((e) => caixas.has(e)).map(perfil);
    const tubos: { a: T.Vector3; b: T.Vector3; r: number; cor: string }[] = [];
    let aviso = "";
    let percurso: Elemento[] = [];
    const trechos = (lista: Elemento[]) =>
      lista.flatMap((e) => {
        const caixa = caixas.get(e);
        if (!caixa || !e.eixos) return [];
        const linhas = eixosDoTrecho(e, caixa);
        return linhas.length ? [{ p: perfil(e), linhas, caixa }] : [];
      });
    const compartilhados = new Map<Elemento, string[]>();
    const filtrar = o.rota && o.modo && o.modo !== "rota";
    if (o.rota) {
      const fontes = rede.filter(
        (e) =>
          /DistributionBoard$/.test(e.classe) &&
          perfil(e).nome === o.caminho[0] &&
          caixas.has(e),
      );
      if (fontes.length !== 1 || origens.size !== 1)
        aviso = "Quadro de origem ausente ou ambíguo.";
      else {
        const resultado = inferir(
          trechos(rede),
          caixas.get(fontes[0])!,
          perfis.map((p) => caixas.get(p.e)!),
          demanda.flatMap(({ e, circuitos }) =>
            caixas.has(e) ? [{ caixa: caixas.get(e)!, circuitos }] : [],
          ),
          o.caminho[1],
        );
        percurso = resultado.trechos.map((t) => t.p.e);
        const idas = new Map<string, Distancia>();
        for (const nome of new Set(demanda.flatMap((p) => p.circuitos))) {
          const todos = demanda.filter((p) => p.circuitos.includes(nome));
          const destinos = todos.filter((p) => caixas.has(p.e));
          const r = resultado.resolver(
            destinos.map((p) => caixas.get(p.e)!),
            nome,
          );
          for (const t of r.trechos) {
            const e = t.p.e;
            if (!compartilhados.has(e)) compartilhados.set(e, []);
            compartilhados.get(e)!.push(nome);
          }
          if (r.maior) {
            const e = destinos[r.maior.indice].e;
            idas.set(nome, {
              m: r.maior.m,
              trechos: r.maior.trechos,
              destino: perfil(e).nome + " #" + e.exp,
              parcial: r.ligados < todos.length,
            });
          }
        }
        if (vigente()) o.registrar?.(idas, compartilhados);
        if (!filtrar)
          for (const t of resultado.trechos)
            for (const l of t.linhas)
              tubos.push({ a: l.start, b: l.end, r: 0.021, cor: "#ec7900" });
        aviso =
          (filtrar ? "Hipótese · " : "Hipótese em laranja · ") +
          resultado.ligados +
          "/" +
          grupo.length +
          " alcançados · " +
          resultado.trechos.length +
          " trechos · destinos com empate de prioridade " +
          resultado.iniciais +
          " → " +
          resultado.alternativas +
          " · escolhas alteradas " +
          resultado.repensados +
          " · com ressalvas " +
          resultado.ressalvas +
          ". Conferir em projeto.";
        if (o.etiquetas)
          marcas.push({
            centro: caixas.get(fontes[0])!.getCenter(new T.Vector3()),
            rotulo: ["Origem · " + o.caminho[0]],
          });
      }
    }
    if (o.fios || (filtrar && percurso.length)) {
      let desenhados = 0,
        registros = 0;
      for (const { p, linhas } of trechos(filtrar ? percurso : grupo)) {
        const nomes = Array.from(
          new Set([o.caminho[1], ...(compartilhados.get(p.e) ?? [])]),
        );
        const candidatos = (cor: string) =>
          possiveis(cor, nomes, o.fases ?? {});
        const cs = cabos(p, o).filter(
          (c) =>
            !filtrar ||
            o.modo === "todos" ||
            candidatos(c.cor).includes(o.caminho[1]),
        );
        if (filtrar && o.etiquetas && cs.length)
          marcas.push({
            centro: caixas.get(p.e)!.getCenter(new T.Vector3()),
            rotulo: [
              p.nome + " · " + o.caminho[0] + " · hipótese",
              ...cs.map(
                (c) =>
                  c.cor +
                  " " +
                  c.bitola +
                  " · " +
                  (funcao(c.cor) ?? "?") +
                  " · " +
                  (candidatos(c.cor)
                    .map((n) => n.split(" - ")[0])
                    .join("/") || "sem vínculo"),
              ),
            ],
          });
        if (!cs.length) continue;
        desenhados++;
        registros += cs.length;
        const pesos = cs.map((c) =>
          Math.sqrt(parseFloat(c.bitola.replace(",", ".")) || 2.5),
        );
        const soma = pesos.reduce((a, b) => a + b, 0);
        const espaco = p.e.nome.includes('3/4"')
          ? 0.009
          : p.e.nome.includes('1.1/4"')
            ? 0.015
            : 0.023;
        const escala = Math.min(0.0016, espaco / soma);
        let cursor = -soma * escala;
        cs.forEach((c, i) => {
          const raio = pesos[i] * escala;
          const x = cursor + raio;
          cursor += 2 * raio;
          for (const l of linhas) {
            const eixo = l.delta(new T.Vector3()).normalize();
            const lado = new T.Vector3()
              .crossVectors(
                eixo,
                Math.abs(eixo.y) > 0.96
                  ? new T.Vector3(1, 0, 0)
                  : new T.Vector3(0, 1, 0),
              )
              .normalize()
              .multiplyScalar(x);
            tubos.push({
              a: l.start.clone().add(lado),
              b: l.end.clone().add(lado),
              r: raio * 0.91,
              cor: cores[c.cor.toLowerCase()] ?? "#8c799c",
            });
          }
        });
      }
      aviso +=
        (filtrar ? " " : "") +
        desenhados +
        "/" +
        (filtrar ? percurso : grupo).length +
        " trechos com filamentos · " +
        registros +
        " registros de cabo · posição ilustrativa.";
    }
    if (tubos.length) {
      malha = new T.InstancedMesh(
        new T.CylinderGeometry(1, 1, 1, 8),
        new T.MeshBasicMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
        tubos.length,
      );
      const obj = new T.Object3D(),
        y = new T.Vector3(0, 1, 0);
      // Linha de um pixel mantem legibilidade quando o raio projetado e subpixel.
      const vertices: number[] = [],
        tintas: number[] = [];
      tubos.forEach(({ a, b, r, cor }, i) => {
        vertices.push(...a.toArray(), ...b.toArray());
        const rgb = new T.Color(cor).toArray();
        tintas.push(...rgb, ...rgb);
        obj.position.lerpVectors(a, b, 0.5);
        obj.quaternion.setFromUnitVectors(y, b.clone().sub(a).normalize());
        obj.scale.set(r, a.distanceTo(b), r);
        obj.updateMatrix();
        malha!.setMatrixAt(i, obj.matrix);
        malha!.setColorAt(i, new T.Color(cor));
      });
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
      g.setAttribute("color", new T.Float32BufferAttribute(tintas, 3));
      tracos = new T.LineSegments(
        g,
        new T.LineBasicMaterial({
          transparent: true,
          depthTest: false,
          depthWrite: false,
          vertexColors: true,
        }),
      );
      tracos.renderOrder = 1199;
      cena.add(tracos);
      malha.renderOrder = 1200;
      cena.add(malha);
    }
    if (o.etiquetas && !filtrar)
      for (const p of perfis)
        marcas.push({
          centro: caixas.get(p.e)!.getCenter(new T.Vector3()),
          rotulo: p.disciplina === "Elétrica" ? texto(p, o) : etiquetaPeca(p.e),
        });
    return { aviso, percurso };
  }
  return {
    limpar,
    atualizar,
    desenhar,
    destruir() {
      limpar();
      etiquetas.forEach((el) => el.remove());
    },
  };
}
