import { useCallback, useEffect, useRef, useState } from "react";
import { VoltarModulo } from "@/components/obras/jornada";
import {
  ArrowLeft,
  Box,
  Boxes,
  Calculator,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  Columns2,
  EyeOff,
  Eye,
  Focus,
  Footprints,
  Layers,
  ListChecks,
  Maximize,
  MousePointer2,
  Orbit,
  PanelsTopLeft,
  Plane,
  Scan,
  ScanLine,
  Search,
  SquareDashedMousePointer,
  SquaresIntersect,
  Undo2,
  X,
} from "lucide-react";
import { redes, type Rede } from "@/features/bim/cores-modelo";
import type { Modo } from "@/features/bim/navegacao";
import type { Escolhida } from "@/features/bim/selecao-integrada";
import { identificarElemento } from "@/features/bim/identificar-elemento";
import { orientacoes, type Orientacao } from "@/features/bim/vista-modelo";
export function VistasModelo({
  orientar,
}: {
  orientar: (v: Orientacao) => void;
}) {
  return (
    <select
      aria-label="Orientar câmera IFC"
      value=""
      onChange={(e) => orientar(e.target.value as Orientacao)}
    >
      <option value="" disabled>
        Vistas do IFC
      </option>
      {Object.keys(orientacoes).map((v) => (
        <option key={v} value={v}>
          {v}
        </option>
      ))}
    </select>
  );
}
export type Painel =
  | "modelos"
  | "compatibilizar"
  | "quantidades"
  | "tarefas"
  | "orcamento"
  | "consulta"
  | "lista";
export type Vista = "3d" | "planta" | "lado" | "sobrepor";
export type Interacao = "inspecionar" | "varias" | "area";
const vistas = [
  ["3d", "3D", Box],
  ["planta", "Planta", Layers],
  ["lado", "Lado a lado", Columns2],
  ["sobrepor", "Sobrepor", SquaresIntersect],
] as const;
const ferramentas = [
  ["modelos", "Modelos", Boxes],
  ["compatibilizar", "Compatibilizar", PanelsTopLeft],
  ["quantidades", "Quantitativos", ChartNoAxesCombined],
  ["tarefas", "Tarefas", ClipboardList],
  ["orcamento", "Orçamento", Calculator],
] as const;
const modos = [
  ["orbita", "Órbita", Orbit],
  ["voo", "Voar", Plane],
  ["andar", "Caminhar", Footprints],
] as const;
const interacoes = [
  ["inspecionar", "Inspecionar", MousePointer2],
  ["varias", "Selecionar várias", ListChecks],
  ["area", "Selecionar por área", SquareDashedMousePointer],
] as const;
export function ComandosIfc(p: {
  somenteModelo?: boolean;
  obra: { nome: string; id: string };
  arquivo: string;
  sha: string;
  gerir: boolean;
  conferindo: boolean;
  recuperar?: () => void;
  origem: string;
  grupo: Escolhida[];
  painel?: Painel;
  abrir: (x?: Painel) => void;
  vista: Vista;
  ver: (x: Vista) => void;
  alinhado: boolean;
  modo: Modo;
  navegar: (m: Modo) => void;
  orientar: (v: Orientacao) => void;
  restaurar?: () => void;
  capturando: boolean;
  geral: (tudo: boolean) => void;
  aparencia: { integral: boolean; colorir: boolean; redes: Rede[] };
  configurar: (integral: boolean, colorir: boolean) => void;
  anterior: () => void;
  corte: number;
  recortar: (x: number) => void;
  interacao: Interacao;
  interagir: (i: Interacao) => void;
  busca: string;
  limpa: () => void;
  atalhos: () => void;
}) {
  const [menu, abrirMenu] = useState<"vista" | "interacao" | "vistas">();
  const abrirPainel = p.abrir;
  const iniciarBusca = useCallback(() => {
    abrirMenu(undefined);
    abrirPainel("consulta");
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("bim:buscar"));
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLInputElement>(".consulta .ex-buscar input")
          ?.focus(),
      );
    });
  }, [abrirPainel]);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function sair(e: PointerEvent) {
      if (!raiz.current?.contains(e.target as Node)) abrirMenu(undefined);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") abrirMenu(undefined);
      if (
        e.key === "/" &&
        !(e.target as HTMLElement)?.matches(
          "input,textarea,select,[contenteditable]",
        )
      ) {
        e.preventDefault();
        iniciarBusca();
      }
    }
    document.addEventListener("pointerdown", sair);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", sair);
      document.removeEventListener("keydown", tecla);
    };
  }, [iniciarBusca]);
  const nv = vistas.find(([v]) => v === p.vista)!;
  const pavimentos = new Set(
    p.grupo.map(({ item }) => item.nivel || item.local),
  );
  const local =
    pavimentos.size === 1
      ? [...pavimentos][0]
      : pavimentos.size
        ? pavimentos.size + " pavimentos"
        : p.origem;
  return (
    <>
      <header className="topo-ifc">
        <VoltarModulo modulo="bim" obra={p.obra.id}>
          <ArrowLeft />
        </VoltarModulo>
        <div className="contexto-ifc">
          <b>
            {p.obra.nome}
            {local ? " / " + local : ""}
          </b>
          <button onClick={() => p.abrir("modelos")} title={p.arquivo}>
            {p.arquivo} · {p.sha.slice(0, 8)}
          </button>
        </div>
        {p.painel !== "consulta" && (
          <>
            {" "}
            <button
              type="button"
              className="busca-global"
              aria-label="Buscar no modelo"
              aria-keyshortcuts="/"
              onClick={iniciarBusca}
            >
              <Search />
              <span>{p.busca || "Buscar no modelo"}</span>
              <kbd>/</kbd>
            </button>
            <button
              className="busca-compacta"
              aria-label="Explorar elementos"
              onClick={iniciarBusca}
            >
              <Search />
            </button>
          </>
        )}
        <button aria-label="Atalhos" onClick={p.atalhos}>
          <CircleHelp />
          <span>Atalhos</span>
        </button>
        <button onClick={p.limpa} aria-label="Tela limpa">
          <Maximize />
          <span>Tela limpa</span>
        </button>
      </header>
      <div className="controles-ifc" ref={raiz}>
        <div
          className="grupo-ifc vidro alternar-vistas"
          hidden={p.somenteModelo}
        >
          <button
            className="compacto"
            aria-expanded={menu === "vistas"}
            onClick={() => abrirMenu(menu === "vistas" ? undefined : "vistas")}
          >
            {nv[1]}
            <ChevronDown />
          </button>
          <div className="opcoes-vista" data-aberto={menu === "vistas"}>
            {vistas.map(([v, t, I]) => (
              <button
                key={v}
                aria-pressed={p.vista === v}
                onClick={() => {
                  abrirMenu(undefined);
                  p.ver(v);
                }}
              >
                <I />
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="grupo-ifc vidro controle-cena">
          {p.restaurar && (
            <button
              className="restaurar-visibilidade"
              aria-label="Restaurar visibilidade"
              title="Mostrar peças ocultas e sair do isolamento sem remover filtros"
              onClick={p.restaurar}
            >
              <Eye /> <span>Restaurar</span>
            </button>
          )}
          <button
            disabled={p.conferindo || p.vista === "planta" || p.capturando}
            aria-label="Modo de seleção"
            aria-expanded={menu === "interacao"}
            onClick={() =>
              abrirMenu(menu === "interacao" ? undefined : "interacao")
            }
          >
            <SquareDashedMousePointer />
            <span>
              {p.interacao === "inspecionar"
                ? "Selecionar"
                : p.interacao === "area"
                  ? "Área"
                  : "Várias"}
            </span>
            <ChevronDown />
          </button>
          <button
            disabled={p.vista === "planta"}
            aria-expanded={menu === "vista"}
            onClick={() => abrirMenu(menu === "vista" ? undefined : "vista")}
          >
            <Orbit />
            Vista<span> · {modos.find(([m]) => m === p.modo)?.[1]}</span>
            <ChevronDown />
          </button>
          {menu === "interacao" && (
            <div className="menu-cena vidro">
              {p.recuperar && (
                <button
                  onClick={() => {
                    p.recuperar?.();
                    abrirMenu(undefined);
                  }}
                >
                  Desfazer limpeza
                </button>
              )}
              {interacoes.map(([i, t, I]) => (
                <button
                  key={i}
                  aria-pressed={p.interacao === i}
                  onClick={() => {
                    p.interagir(i);
                    abrirMenu(undefined);
                  }}
                >
                  <I />
                  {t}
                </button>
              ))}
              <small>
                Várias: toque para incluir ou remover. Área: arraste uma vez
                sobre as peças.
              </small>
            </div>
          )}
          {menu === "vista" && (
            <div className="menu-cena vidro menu-vista">
              <div role="group" aria-label="Navegação 3D" className="modo-cena">
                {modos.map(([m, t, I]) => (
                  <button
                    disabled={p.vista !== "3d" && m !== "orbita"}
                    aria-pressed={p.modo === m}
                    key={m}
                    onClick={() => {
                      p.navegar(m);
                      abrirMenu(undefined);
                    }}
                  >
                    <I />
                    {t}
                  </button>
                ))}
              </div>
              <VistasModelo
                orientar={(v) => {
                  p.orientar(v);
                  abrirMenu(undefined);
                }}
              />
              <button
                onClick={() => {
                  p.geral(false);
                  abrirMenu(undefined);
                }}
              >
                <Scan />
                Vista geral
              </button>
              <button
                onClick={() => {
                  p.geral(true);
                  abrirMenu(undefined);
                }}
                title="Inclui peças distantes. Mantém os filtros ativos."
              >
                <Maximize /> Enquadrar tudo
              </button>
              <button
                onClick={() => {
                  p.anterior();
                  abrirMenu(undefined);
                }}
              >
                <Undo2 />
                Vista anterior
              </button>
              <details className="ajustes-vista">
                <summary>
                  Aparência e corte{p.corte !== 100 ? ` · ${p.corte}%` : ""}
                  <ChevronDown aria-hidden />
                </summary>
                <label className="ajuste-cena">
                  Detalhe
                  <select
                    aria-label="Detalhe"
                    value={p.aparencia.integral ? "integral" : "leve"}
                    onChange={(e) =>
                      p.configurar(
                        e.target.value === "integral",
                        p.aparencia.colorir,
                      )
                    }
                  >
                    <option value="integral">Completo</option>
                    <option value="leve">Automático</option>
                  </select>
                </label>
                {p.aparencia.redes.length > 0 && (
                  <>
                    <label className="ajuste-cena">
                      Cores
                      <select
                        aria-label="Cores"
                        value={p.aparencia.colorir ? "redes" : "arquivo"}
                        onChange={(e) =>
                          p.configurar(
                            p.aparencia.integral,
                            e.target.value === "redes",
                          )
                        }
                      >
                        <option value="arquivo">Do arquivo</option>
                        <option value="redes">Por rede</option>
                      </select>
                    </label>
                    {p.aparencia.colorir && (
                      <small className="legenda-redes">
                        Redes inferidas pelo nome
                        {p.aparencia.redes.map((k) => (
                          <span key={k}>
                            <i style={{ backgroundColor: redes[k].cor }} />
                            {k} · {redes[k].nome}
                          </span>
                        ))}
                      </small>
                    )}
                  </>
                )}
                <label>
                  Corte horizontal ·{" "}
                  {p.corte === 100 ? "desligado" : p.corte + "%"}
                  <input
                    aria-label="Corte horizontal"
                    type="range"
                    min={1}
                    max={100}
                    value={p.corte}
                    onChange={(e) => p.recortar(+e.target.value)}
                  />
                </label>
              </details>
            </div>
          )}
        </div>
      </div>
      <nav className="modulos-ifc" aria-label="Ferramentas do modelo">
        <div className="estado-vista">
          {p.alinhado ? (
            <>
              <CheckCircle2 />
              Planta alinhada
            </>
          ) : p.vista === "3d" ? (
            <>
              <Box /> {p.origem || "Modelo IFC"}
            </>
          ) : (
            "Sem alinhamento"
          )}
        </div>
        {ferramentas.map(([k, t, I]) =>
          (k === "orcamento" && !p.gerir) ||
          (p.somenteModelo && k !== "modelos" && k !== "quantidades") ? null : (
            <button
              key={k}
              aria-pressed={p.painel === k}
              onClick={() => p.abrir(p.painel === k ? undefined : k)}
            >
              <I />
              <span className="longo">{t}</span>
              <span className="curto">
                {k === "compatibilizar"
                  ? "Comparar"
                  : k === "quantidades"
                    ? "Quantificar"
                    : k === "orcamento"
                      ? "Orçar"
                      : t}
              </span>
            </button>
          ),
        )}
      </nav>
    </>
  );
}
export function BarraSelecao(p: {
  grupo: Escolhida[];
  abrir: (x: Painel) => void;
  enquadrar: () => void;
  isolar: () => void;
  ocultar: () => void;
  desfazer: () => void;
  limpar: () => void;
  isolada: boolean;
  podeDesfazer: boolean;
}) {
  const n = p.grupo.length;
  const [mais, mostrar] = useState(false);
  const barra = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!mais) return;
    const fechar = (e: PointerEvent) => {
      if (!barra.current?.contains(e.target as Node)) mostrar(false);
    };
    const cancelar = (e: KeyboardEvent) => {
      if (e.key === "Escape") mostrar(false);
    };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("keydown", cancelar);
    return () => {
      document.removeEventListener("pointerdown", fechar);
      document.removeEventListener("keydown", cancelar);
    };
  }, [mais]);
  return (
    <section
      ref={barra}
      aria-label="Seleção integrada"
      className="barra-selecao vidro"
    >
      <button
        className="contador"
        onClick={() => {
          mostrar(false);
          p.abrir("lista");
        }}
      >
        <ListChecks />
        {n}{" "}
        <span className="longo">
          {n === 1 ? "selecionada" : "selecionadas"}
        </span>
        <span className="curto">{n === 1 ? "peça" : "peças"}</span>{" "}
        <ChevronDown />
      </button>
      <button onClick={p.enquadrar}>
        <Focus />
        Enquadrar
      </button>
      <button aria-pressed={p.isolada} onClick={p.isolar}>
        <ScanLine />
        {p.isolada ? "Sair do isolamento" : "Isolar"}
      </button>
      <button
        className="curto"
        aria-expanded={mais}
        onClick={() => mostrar(!mais)}
      >
        Mais
        <ChevronDown />
      </button>
      <div className="mais-selecao" data-aberto={mais}>
        <button
          onClick={() => {
            p.ocultar();
            mostrar(false);
          }}
        >
          <EyeOff />
          Ocultar
        </button>
        <button
          disabled={!p.podeDesfazer}
          onClick={() => {
            p.desfazer();
            mostrar(false);
          }}
        >
          <Undo2 />
          Desfazer
        </button>
        <button aria-label="Limpar seleção" onClick={p.limpar}>
          <X />
          Limpar
        </button>
      </div>
    </section>
  );
}
export function ListaSelecao(p: {
  grupo: Escolhida[];
  remover: (e: Escolhida) => void;
  focar: (e: Escolhida) => void;
  fechar: () => void;
  voltarTarefa: boolean;
  planejar?: () => void;
}) {
  return (
    <aside className="consulta vidro trabalho" aria-label="Lista da seleção">
      <header>
        <h2>Seleção · {p.grupo.length}</h2>
        <button aria-label="Fechar lista" onClick={p.fechar}>
          <X />
        </button>
      </header>
      <div className="rolagem">
        {p.grupo.map((v, i) => {
          const d = identificarElemento(v.item);
          return (
            <div key={v.item.guid} className="item-selecao">
              <button className="linha-peca" onClick={() => p.focar(v)}>
                {i + 1}. {d.titulo}
                <small>
                  {d.local} · #{v.item.exp}
                  {v.pdf ? " · PDF " + v.pdf.pagina : ""}
                </small>
              </button>
              <button
                aria-label={"Remover peça " + (i + 1)}
                onClick={() => p.remover(v)}
              >
                <X />
              </button>
            </div>
          );
        })}
      </div>
      {p.planejar && (
        <footer>
          <button className="primario" onClick={p.planejar}>
            <ClipboardList />
            {p.voltarTarefa ? "Voltar à tarefa" : "Planejar tarefa"}
          </button>
        </footer>
      )}
    </aside>
  );
}
