"use client";
import type { Ajuste } from "@/features/bim/compatibilizacao";
import {
  calcularReferencias,
  distanciaHorizontal,
  type ReferenciaIfc,
} from "@/features/bim/referencias-ifc";
import { selecaoReferencias } from "@/features/bim/selecao-referencias";
import { linhasCorte } from "@/features/bim/corte-horizontal";
import { useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { juntarMalhas } from "@/features/bim/geometria-comparacao";

const inicial = { x: 0, y: 0, z: 0, giro: 0, corte: 1.5 };
const campos = {
  x: "X (m)",
  y: "Y (m)",
  z: "Z (m)",
  giro: "Giro (°)",
  corte: "Corte Z (m)",
};

const chaves = Object.keys(campos) as (keyof Ajuste)[];

export default function Comparacao({
  par,
  chave,
  compartilhado,
  salvar,
  fechar,
}: {
  par: [File, File];
  chave: string;
  compartilhado: Ajuste | null;
  salvar?: (a: Ajuste) => Promise<boolean>;
  fechar: () => void;
}) {
  const [gravando, gravar] = useState(false);
  const [ajuste, ajustar] = useState(() => {
    if (compartilhado) return compartilhado;
    try {
      const salvo = JSON.parse(localStorage.getItem(chave) ?? "null");
      if (salvo && chaves.every((k) => Number.isFinite(salvo[k])))
        return salvo as Ajuste;
    } catch {}
    return inicial;
  });
  const [planta, mudar] = useState(true);
  const [cortar, recortar] = useState(true);
  const [opacidade, alterar] = useState(0.45);
  const [estado, informar] = useState("Preparando…");
  const [mensagem, avisar] = useState("");
  const [pontos, definirPontos] = useState<ReferenciaIfc[] | null>(null);
  const previa = useMemo(
    () => (pontos ? calcularReferencias(pontos, ajuste, planta) : null),
    [pontos, ajuste, planta],
  );
  const area = useRef<HTMLDivElement>(null);
  const aplicar = useRef<
    (
      a: Ajuste,
      planta: boolean,
      cortar: boolean,
      opacidade: number,
      pontos: ReferenciaIfc[] | null,
    ) => void
  >(() => {});
  useEffect(() => {
    const alvo = area.current!;
    let ativo = true;
    const cena = new T.Scene();
    const contorno = new T.LineSegments(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({
        color: 0x32495e,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    cena.add(contorno);
    let corteAnterior = "";
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 100000);
    const tela = new T.WebGLRenderer({ antialias: true });
    tela.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    tela.setClearColor(0xf3f7fa);
    tela.localClippingEnabled = true;
    alvo.append(tela.domElement);
    const controle = new OrbitControls(camera, tela.domElement);
    const luz = new T.DirectionalLight(0xffffff, 2.2);
    luz.position.set(4, 8, 2);
    cena.add(luz, new T.AmbientLight(0xffffff, 1.6));
    const inferior = new T.Plane(new T.Vector3(0, 1, 0), 0);
    const plano = new T.Plane(new T.Vector3(0, -1, 0), 1.5);
    const modelos: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = [];
    let worker: Worker | undefined;
    let largura = 50;
    let primeiro: ReferenciaIfc | undefined;
    const selecao = selecaoReferencias(tela.domElement, camera, (p) => {
      if (!p) {
        avisar("Clique em uma superfície visível do modelo.");
        return;
      }
      if (primeiro && distanciaHorizontal(primeiro, p) < 0.01) {
        avisar(
          "O ponto B está muito perto de A na horizontal. Escolha outro ponto.",
        );
        return;
      }
      avisar("");
      definirPontos((atuais) =>
        atuais && atuais.length < 4 ? [...atuais, p] : atuais,
      );
    });
    const desenhar = () => {
      if (ativo) {
        tela.render(cena, camera);
        selecao.atualizar();
      }
    };
    const tamanho = () => {
      const w = alvo.clientWidth,
        h = alvo.clientHeight;
      if (!w || !h) return;
      tela.setSize(w, h);
      camera.right = largura * Math.max(1, w / h);
      camera.top = largura * Math.max(1, h / w);
      camera.left = -camera.right;
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      desenhar();
    };
    const observer = new ResizeObserver(tamanho);
    observer.observe(alvo);
    controle.addEventListener("change", desenhar);
    let vista = "";
    aplicar.current = (a, planta, cortar, opacidade, pontos) => {
      if (modelos.length !== 2) return;
      const [base, movel] = modelos;
      const isolado =
        pontos && pontos.length < 4 ? (pontos.length < 2 ? base : movel) : null;
      const altura = isolado === movel ? a.corte - a.z : a.corte;
      primeiro = pontos && pontos.length % 2 === 1 ? pontos.at(-1) : undefined;
      selecao.configurar(
        isolado && pontos
          ? {
              objeto: isolado,
              planta,
              corte: cortar ? altura : null,
              pontos: pontos.slice(isolado === base ? 0 : 2),
            }
          : null,
        pontos?.slice(0, 2) ?? [],
      );
      movel.visible = isolado !== base;
      if (isolado) {
        movel.position.set(0, 0, 0);
        movel.rotation.y = 0;
        opacidade = isolado === base ? 1 : 0;
      } else {
        movel.position.set(a.x, a.z, -a.y);
        movel.rotation.y = T.MathUtils.degToRad(a.giro);
      }
      base.material.opacity = opacidade;
      base.visible = opacidade > 0;
      plano.constant = altura;
      inferior.constant = 0.2 - a.corte;
      base.material.clippingPlanes = cortar
        ? planta
          ? [plano, inferior]
          : [plano]
        : [];
      movel.material.clippingPlanes = cortar ? [plano] : [];
      movel.material.depthTest = !!isolado || opacidade === 1;
      movel.renderOrder = 2;
      const alvoCorte = isolado ?? base;
      contorno.renderOrder = isolado ? 3 : 1;
      const chaveCorte = alvoCorte.id + ":" + altura;
      contorno.visible = planta && cortar && alvoCorte.visible;
      contorno.material.color.setHex(alvoCorte === base ? 0x32495e : 0x9e3104);
      contorno.material.opacity = isolado ? 1 : Math.min(1, opacidade * 2);
      if (contorno.visible && corteAnterior !== chaveCorte) {
        const g = alvoCorte.geometry;
        const pontos = linhasCorte(
          g.getAttribute("position").array,
          g.index!.array,
          altura,
        );
        contorno.geometry.dispose();
        contorno.geometry = new T.BufferGeometry();
        contorno.geometry.setAttribute(
          "position",
          new T.BufferAttribute(pontos, 3),
        );
        corteAnterior = chaveCorte;
      }
      const proxima = String(planta) + ":" + (isolado?.id ?? "par");
      if (vista !== proxima) {
        vista = proxima;
        const caixa = new T.Box3().setFromObject(isolado ?? base);
        const centro = caixa.getCenter(new T.Vector3());
        largura = caixa.getSize(new T.Vector3()).length() * 0.46;
        controle.target.copy(centro);
        camera.up.set(0, planta ? 0 : 1, planta ? -1 : 0);
        camera.position
          .copy(centro)
          .addScaledVector(
            planta ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 1, 1),
            largura * 3,
          );
        camera.zoom = 1;
        controle.enableRotate = !planta;
        controle.mouseButtons.LEFT = planta ? T.MOUSE.PAN : T.MOUSE.ROTATE;
        controle.update();
        tamanho();
      }
      desenhar();
    };
    function carregar(i: number) {
      informar("Lendo " + par[i].name + "…");
      const leitor = new Worker(
        new URL("./leitor-comparacao.ts", import.meta.url),
      );
      worker = leitor;
      leitor.onerror = () => {
        leitor.terminate();
        if (ativo) informar("Falha ao processar " + par[i].name);
      };
      leitor.onmessage = ({
        data,
      }: MessageEvent<ReturnType<typeof juntarMalhas> | null>) => {
        leitor.terminate();
        if (!ativo) return;
        if (!data) return informar("Sem geometria legível em " + par[i].name);
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.BufferAttribute(data.posicoes, 3));
        g.setIndex(new T.BufferAttribute(data.indices, 1));
        const material = new T.MeshStandardMaterial({
          color: i ? 0xff5800 : 0x435f75,
          flatShading: true,
          side: T.DoubleSide,
          transparent: true,
          depthWrite: true,
        });
        const objeto = new T.Mesh(g, material);
        cena.add(objeto);
        modelos.push(objeto);
        if (!i) carregar(1);
        else informar("");
      };
      leitor.postMessage(par[i]);
    }
    carregar(0);
    return () => {
      ativo = false;
      worker?.terminate();
      observer.disconnect();
      selecao.destruir();
      controle.dispose();
      for (const m of modelos) {
        m.geometry.dispose();
        m.material.dispose();
      }
      contorno.geometry.dispose();
      contorno.material.dispose();
      tela.dispose();
      tela.domElement.remove();
    };
  }, [par]);
  useEffect(() => {
    if (!estado)
      aplicar.current(
        previa?.ajuste ?? ajuste,
        planta,
        cortar,
        opacidade,
        pontos,
      );
  }, [estado, ajuste, planta, cortar, opacidade, pontos, previa?.ajuste]);
  return (
    <>
      <div className="cena" ref={area} />
      <aside className="vidro comparar-ifc">
        <button disabled={gravando} onClick={fechar}>
          ← Modelos da obra
        </button>
        <strong>Compatibilização visual</strong>
        <small>Base · {par[0].name}</small>
        <small style={{ color: "#a33e09" }}>Laranja · {par[1].name}</small>
        {estado ? (
          <p role="status">{estado}</p>
        ) : pontos ? (
          <>
            {previa ? (
              <>
                <strong>Prévia do alinhamento</strong>
                <small>
                  O ponto A coincide{planta ? " em planta" : ""}. Desvio em B:{" "}
                  {previa.erro.toLocaleString("pt-BR", {
                    maximumFractionDigits: 3,
                  })}{" "}
                  m. A escala foi mantida.
                </small>
                <small>
                  {(["x", "y", "z", "giro"] as const)
                    .map(
                      (k) =>
                        campos[k] +
                        " " +
                        previa.ajuste[k].toLocaleString("pt-BR", {
                          maximumFractionDigits: 3,
                        }),
                    )
                    .join(" · ")}
                </small>
                <button
                  className="primario"
                  onClick={() => {
                    ajustar(previa.ajuste);
                    definirPontos(null);
                    avisar(
                      salvar
                        ? "Alinhamento aplicado. Salve para compartilhar com a equipe."
                        : "Alinhamento aplicado nesta visualização.",
                    );
                  }}
                >
                  Aplicar alinhamento
                </button>
              </>
            ) : (
              <>
                <strong role="status">
                  {pontos.length + 1} de 4 · Marque{" "}
                  {pontos.length % 2 === 0 ? "A" : "B"} em{" "}
                  {par[pontos.length < 2 ? 0 : 1].name}
                </strong>
                <small>
                  {pontos.length < 2
                    ? "Escolha dois pontos bem afastados na horizontal."
                    : "Marque os mesmos pontos da base, na mesma ordem."}
                </small>
                <small>
                  {planta
                    ? "Clique para marcar. Arraste para mover e use o zoom para posicionar com precisão. A altura Z será mantida."
                    : "Clique nas superfícies. O ponto A também define a altura. Arraste para girar a vista."}
                </small>
              </>
            )}
            <label>
              Corte horizontal
              <input
                type="checkbox"
                checked={cortar}
                onChange={(e) => recortar(e.target.checked)}
              />
            </label>
            <button
              disabled={!pontos.length}
              onClick={() => {
                definirPontos(pontos.slice(0, -1));
                avisar("");
              }}
            >
              Desfazer último ponto
            </button>
            <button
              onClick={() => {
                definirPontos(null);
                avisar("");
              }}
            >
              Cancelar alinhamento
            </button>
            {mensagem && <small role="alert">{mensagem}</small>}
          </>
        ) : (
          <>
            <div>
              <button aria-pressed={planta} onClick={() => mudar(true)}>
                Planta
              </button>
              <button aria-pressed={!planta} onClick={() => mudar(false)}>
                3D
              </button>
            </div>
            <button
              className="primario"
              disabled={gravando}
              onClick={() => {
                definirPontos([]);
                avisar("");
              }}
            >
              Alinhar por pontos
            </button>
            <small>
              {planta
                ? "Em planta, ajuste posição e giro. Para alinhar também a altura, escolha 3D."
                : "Em 3D, o primeiro ponto também ajusta a altura."}
            </small>
            <label>
              Opacidade da base
              <input
                type="range"
                min="0"
                max="1"
                step=".05"
                value={opacidade}
                onChange={(e) => alterar(+e.target.value)}
              />
            </label>
            <label>
              Corte horizontal
              <input
                type="checkbox"
                checked={cortar}
                onChange={(e) => recortar(e.target.checked)}
              />
            </label>
            {planta && cortar && (
              <small>
                A base mostra uma faixa de 20 cm abaixo do corte. O modelo
                laranja aparece até a altura do corte.
              </small>
            )}
            {opacidade < 1 && (
              <small>
                Sobreposição em raio X. Use 100% de opacidade para conferir a
                profundidade.
              </small>
            )}
            {chaves.map((k) => (
              <label key={k}>
                {campos[k]}
                <input
                  type="number"
                  step={k === "giro" ? 1 : 0.05}
                  disabled={gravando || (k === "corte" && !cortar)}
                  value={ajuste[k]}
                  onChange={(e) => {
                    avisar("");
                    ajustar({ ...ajuste, [k]: Number(e.target.value) });
                  }}
                />
              </label>
            ))}
            <small>
              O giro ocorre na origem do modelo laranja antes do deslocamento.
              Os IFCs originais são preservados.
            </small>
            <div>
              <button
                disabled={gravando}
                onClick={() => {
                  ajustar(inicial);
                  avisar("");
                }}
              >
                Zerar
              </button>
              {compartilhado && (
                <button
                  disabled={gravando}
                  onClick={() => {
                    ajustar(compartilhado);
                    avisar("");
                  }}
                >
                  Restaurar ajuste da obra
                </button>
              )}
              {salvar && (
                <button
                  className="primario"
                  disabled={gravando}
                  onClick={async () => {
                    gravar(true);
                    avisar("");
                    try {
                      if (!(await salvar(ajuste))) throw Error();
                      avisar("Ajuste salvo para a equipe da obra.");
                    } catch {
                      avisar(
                        "Não foi possível salvar na obra. Tente novamente.",
                      );
                    } finally {
                      gravar(false);
                    }
                  }}
                >
                  {gravando
                    ? "Salvando…"
                    : compartilhado
                      ? "Atualizar ajuste da obra"
                      : "Salvar ajuste na obra"}
                </button>
              )}
              {!salvar && (
                <small>As alterações nesta visualização são temporárias.</small>
              )}
            </div>
            <small role="status">{mensagem}</small>
          </>
        )}
      </aside>
    </>
  );
}
