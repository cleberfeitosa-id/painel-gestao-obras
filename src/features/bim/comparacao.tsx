"use client";
import {
  corDisciplina,
  posicaoDisciplina,
  type DisciplinaIfc,
} from "@/features/bim/disciplinas";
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
  disciplinas,
  escopo,
  salvar,
  fechar,
}: {
  disciplinas: DisciplinaIfc[];
  escopo: string;
  salvar?: (indice: number, ajuste: Ajuste) => Promise<boolean>;
  fechar: () => void;
}) {
  const [gravando, gravar] = useState(false);
  const [ativa, selecionar] = useState(1);
  const [visiveis, mostrar] = useState(() => disciplinas.map(() => true));
  const [contornos, alternarContorno] = useState(() =>
    disciplinas.map(() => false),
  );
  const [salvos, registrar] = useState(() => disciplinas.map((d) => d.salvo));
  const [ajustes, atualizar] = useState<Ajuste[]>(() =>
    disciplinas.map((d, i) => {
      if (!i) return inicial;
      if (d.salvo) return d.salvo;
      try {
        const chave = [
          "ifc-comparacao",
          escopo,
          disciplinas[0].hash,
          d.hash,
        ].join(":");
        const salvo = JSON.parse(localStorage.getItem(chave) ?? "null");
        if (salvo && chaves.every((k) => Number.isFinite(salvo[k])))
          return salvo as Ajuste;
      } catch {}
      return inicial;
    }),
  );
  const [corte, definirCorte] = useState(ajustes[1].corte);
  const ajuste = useMemo(
    () => ({ ...ajustes[ativa], corte }),
    [ajustes, ativa, corte],
  );
  const compartilhado = salvos[ativa];
  function ajustar(valor: Ajuste) {
    definirCorte(valor.corte);
    atualizar((atuais) => atuais.map((a, i) => (i === ativa ? valor : a)));
  }
  const pendentes = disciplinas.flatMap((_, i) =>
    i && (!salvos[i] || chaves.some((k) => salvos[i]?.[k] !== ajustes[i][k]))
      ? [i]
      : [],
  );
  async function salvarAjustes() {
    if (!salvar) return;
    gravar(true);
    avisar("");
    const falhas: string[] = [];
    try {
      for (const i of pendentes) {
        try {
          const valor = ajustes[i];
          if (!(await salvar(i, valor))) throw Error();
          registrar((atuais) => atuais.map((a, j) => (j === i ? valor : a)));
        } catch {
          falhas.push(disciplinas[i].arquivo.name);
        }
      }
      avisar(
        falhas.length
          ? "Falha ao salvar: " + falhas.join(", ")
          : "Ajustes salvos para a equipe da obra.",
      );
    } finally {
      gravar(false);
    }
  }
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
      ajustes: Ajuste[],
      ativa: number,
      visiveis: boolean[],
      contornos: boolean[],
      corte: number,
      previa: Ajuste | undefined,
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
    const linhas = disciplinas.map(() => {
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
      return contorno;
    });
    const alturas: number[] = [];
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
    aplicar.current = (
      ajustes,
      ativa,
      visiveis,
      contornos,
      corte,
      previa,
      planta,
      cortar,
      opacidade,
      pontos,
    ) => {
      if (modelos.length !== disciplinas.length) return;
      const base = modelos[0],
        movel = modelos[ativa];
      const isolado =
        pontos && pontos.length < 4 ? (pontos.length < 2 ? base : movel) : null;
      const altura = isolado === movel ? corte - ajustes[ativa].z : corte;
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
      if (isolado === base) opacidade = 1;
      if (previa && opacidade === 0) opacidade = 0.45;
      plano.constant = altura;
      inferior.constant = 0.2 - corte;
      modelos.forEach((objeto, i) => {
        const { visivel, ajuste } = posicaoDisciplina(
          i,
          ativa,
          ajustes,
          visiveis,
          pontos?.length ?? null,
          previa,
        );
        objeto.visible = visivel && (i !== 0 || opacidade > 0);
        objeto.position.set(ajuste?.x ?? 0, ajuste?.z ?? 0, -(ajuste?.y ?? 0));
        objeto.rotation.y = T.MathUtils.degToRad(ajuste?.giro ?? 0);
        objeto.material.opacity = i === 0 ? opacidade : 1;
        objeto.material.clippingPlanes = cortar
          ? i === 0 && planta
            ? [plano, inferior]
            : [plano]
          : [];
        objeto.material.depthTest = i === 0 || !!isolado || opacidade === 1;
        objeto.renderOrder =
          i === 0 ? 0 : i === ativa ? disciplinas.length + 1 : i + 1;
        const contorno = linhas[i];
        const apenasLinhas = planta && cortar && !isolado && contornos[i];
        contorno.visible =
          planta &&
          cortar &&
          objeto.visible &&
          (!!isolado || i === 0 || apenasLinhas);
        if (apenasLinhas) objeto.visible = false;
        if (!contorno.visible) return;
        contorno.position.copy(objeto.position);
        contorno.rotation.copy(objeto.rotation);
        contorno.renderOrder = isolado ? disciplinas.length + 2 : 1;
        contorno.material.color.set(i === 0 ? "#32495e" : corDisciplina(i));
        contorno.material.opacity = i === 0 ? Math.min(1, opacidade * 2) : 1;
        const alturaLocal = altura - objeto.position.y;
        if (alturas[i] !== alturaLocal) {
          const g = objeto.geometry;
          const vertices = linhasCorte(
            g.getAttribute("position").array,
            g.index!.array,
            alturaLocal,
          );
          contorno.geometry.dispose();
          contorno.geometry = new T.BufferGeometry();
          contorno.geometry.setAttribute(
            "position",
            new T.BufferAttribute(vertices, 3),
          );
          alturas[i] = alturaLocal;
        }
      });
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
      informar("Lendo " + disciplinas[i].arquivo.name + "…");
      const leitor = new Worker(
        new URL("./leitor-comparacao.ts", import.meta.url),
      );
      worker = leitor;
      leitor.onerror = () => {
        leitor.terminate();
        if (ativo)
          informar("Falha ao processar " + disciplinas[i].arquivo.name);
      };
      leitor.onmessage = ({
        data,
      }: MessageEvent<ReturnType<typeof juntarMalhas> | null>) => {
        leitor.terminate();
        if (!ativo) return;
        if (!data)
          return informar(
            "Sem geometria legível em " + disciplinas[i].arquivo.name,
          );
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.BufferAttribute(data.posicoes, 3));
        g.setIndex(new T.BufferAttribute(data.indices, 1));
        const material = new T.MeshStandardMaterial({
          color: corDisciplina(i),
          flatShading: true,
          side: T.DoubleSide,
          transparent: true,
          depthWrite: true,
        });
        const objeto = new T.Mesh(g, material);
        cena.add(objeto);
        modelos.push(objeto);
        if (i + 1 < disciplinas.length) carregar(i + 1);
        else informar("");
      };
      leitor.postMessage(disciplinas[i].arquivo);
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
      for (const contorno of linhas) {
        contorno.geometry.dispose();
        contorno.material.dispose();
      }
      tela.dispose();
      tela.domElement.remove();
    };
  }, [disciplinas]);
  useEffect(() => {
    if (!estado)
      aplicar.current(
        ajustes,
        ativa,
        visiveis,
        contornos,
        corte,
        previa?.ajuste,
        planta,
        cortar,
        opacidade,
        pontos,
      );
  }, [
    estado,
    ajustes,
    ativa,
    visiveis,
    contornos,
    corte,
    planta,
    cortar,
    opacidade,
    pontos,
    previa?.ajuste,
  ]);
  return (
    <>
      <div className="cena" ref={area} />
      <aside className="vidro comparar-ifc">
        <button disabled={gravando} onClick={fechar}>
          ← Modelos da obra
        </button>
        <strong>Compatibilização visual</strong>
        {!estado && !pontos && (
          <fieldset className="camadas-ifc" disabled={gravando}>
            <legend>Visibilidade por IFC</legend>
            {disciplinas.map((d, i) => (
              <label key={d.hash}>
                <input
                  type="checkbox"
                  aria-label={"Mostrar " + d.arquivo.name}
                  checked={visiveis[i]}
                  onChange={() => {
                    mostrar((atuais) =>
                      atuais.map((v, j) => (i === j ? !v : v)),
                    );
                  }}
                />
                <span style={{ backgroundColor: corDisciplina(i) }} />
                <span>
                  {i === 0 ? "Base · " : ""}
                  {d.arquivo.name}
                  {planta && cortar && contornos[i] && (
                    <small>Só contornos</small>
                  )}
                  {i > 0 && pendentes.includes(i) && salvar ? (
                    <small>Sem salvar</small>
                  ) : null}
                </span>
              </label>
            ))}
            {!visiveis.some(Boolean) && (
              <small>Ative um IFC para exibi-lo.</small>
            )}
          </fieldset>
        )}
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
                    mostrar((atuais) =>
                      atuais.map((v, i) => i === ativa || i === 0 || v),
                    );
                    if (!opacidade) alterar(0.45);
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
                  {disciplinas[pontos.length < 2 ? 0 : ativa].arquivo.name}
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
            <label className="ativa-ifc">
              Ajustar em relação à base
              <select
                disabled={gravando}
                value={ativa}
                onChange={(e) => {
                  const indice = Number(e.target.value);
                  selecionar(indice);
                  avisar("");
                }}
              >
                {disciplinas.map((d, i) =>
                  i > 0 ? (
                    <option value={i} key={d.hash}>
                      {d.arquivo.name}
                    </option>
                  ) : null,
                )}
              </select>
            </label>
            {planta && cortar && (
              <label>
                Só contornos do IFC selecionado
                <input
                  type="checkbox"
                  checked={contornos[ativa]}
                  onChange={() =>
                    alternarContorno((atuais) =>
                      atuais.map((v, i) => (i === ativa ? !v : v)),
                    )
                  }
                />
              </label>
            )}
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
                A base mostra uma faixa de 20 cm abaixo do corte. Os demais IFCs
                aparecem até a altura do corte.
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
              O giro ocorre na origem do IFC selecionado antes do deslocamento.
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
                  disabled={gravando || !pendentes.length}
                  onClick={salvarAjustes}
                >
                  {gravando
                    ? "Salvando…"
                    : pendentes.length
                      ? "Salvar ajustes na obra (" + pendentes.length + ")"
                      : "Ajustes salvos"}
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
