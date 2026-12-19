import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  X,
  Check,
  ChevronRight,
  Search,
  SlidersHorizontal,
  Ellipsis,
  Box,
  Layers3,
  Boxes,
  Cable,
  Pipette,
  CircleDot,
  DoorOpen,
  Lamp,
  Building2,
  Component,
  SquareStack,
  PackageOpen,
  Unplug,
  Armchair,
  Droplets,
  ListFilter,
  type LucideIcon,
} from "lucide-react";
import { Botao } from "@/components/ui/botao";
import {
  alternativas,
  buscarOpcoes,
  titulos,
  type Chave,
  type Recorte,
  type Linha,
  type Opcao,
} from "./filtros-explorador";
import "./explorador-ifc.css";

export const num = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const figuras: Record<string, LucideIcon> = {
  IfcPipeSegment: Pipette,
  IfcPipeFitting: Unplug,
  IfcSanitaryTerminal: Droplets,
  IfcValve: CircleDot,
  IfcFlowTerminal: Droplets,
  IfcFurniture: Armchair,
  IfcSlab: Layers3,
  IfcWall: Building2,
  IfcDoor: DoorOpen,
  IfcLightFixture: Lamp,
  IfcBuildingElementProxy: Box,
  IfcCableCarrierSegment: Cable,
};
export function iconeGrupo(c: string, modo: string) {
  return modo === "classe"
    ? (figuras[c] ?? Boxes)
    : modo === "dn"
      ? CircleDot
      : modo === "local"
        ? SquareStack
        : Component;
}
export const paginas = {
  lista: "Explorar elementos",
  filtros: "Filtros",
  propriedades: "Propriedades do modelo",
  valores: "Valor da propriedade",
  mais: "Mais opções",
  analise: "Análise do resultado",
  materiais: "Materiais dos tubos",
  estilo: "Exibição no 3D",
  simular: "Simulação local",
  salvas: "Consultas salvas",
  tipicas: "Consultas por disciplina",
  regra: "Regra de cálculo",
};
export type Pagina = keyof typeof paginas;
export function Topo(p: {
  titulo: string;
  recolher?: string;
  voltar?: () => void;
  fechar: () => void;
  mais?: () => void;
  limpar?: () => void;
}) {
  return (
    <header className="ex-topo">
      {p.voltar && (
        <button aria-label="Voltar" title="Voltar" onClick={p.voltar}>
          <ArrowLeft />
        </button>
      )}
      <h2 tabIndex={-1}>{p.titulo}</h2>
      {p.limpar && (
        <button className="ex-link" onClick={p.limpar}>
          Limpar
        </button>
      )}
      {p.mais && (
        <button aria-label="Mais opções" title="Mais opções" onClick={p.mais}>
          <Ellipsis />
        </button>
      )}
      <button
        onClick={p.fechar}
        aria-label={p.recolher ?? "Recolher consulta"}
        title="Fechar"
      >
        <X />
      </button>
    </header>
  );
}
export function LinhaMenu({
  titulo,
  dado,
  Icone,
  acao,
  id,
}: {
  titulo: string;
  dado?: string;
  Icone?: LucideIcon;
  acao: () => void;
  id?: string;
}) {
  return (
    <button className="ex-linha" data-acao={id} onClick={acao}>
      {Icone && <Icone aria-hidden />}
      <span>
        {titulo}
        {dado && <small>{dado}</small>}
      </span>
      <ChevronRight aria-hidden />
    </button>
  );
}
export function BuscaExplorar(p: {
  busca: string;
  buscar: (s: string) => void;
  filtros: () => void;
  n: number;
}) {
  return (
    <div className="ex-buscar">
      <label className="busca">
        <Search aria-hidden />
        <input
          aria-label="Filtrar elementos"
          autoComplete="off"
          type="search"
          placeholder="Peça, DN, sistema ou local"
          value={p.busca}
          onChange={(e) => p.buscar(e.target.value)}
        />
      </label>
      <Botao
        variante="contorno"
        className="ex-filtrar"
        onClick={p.filtros}
        data-acao="filtros"
      >
        <SlidersHorizontal />
        Filtros{p.n > 0 && <b>{p.n}</b>}
      </Botao>
    </div>
  );
}
export type Ativo = { nome: string; remover: () => void };
export function FiltrosAtivos(p: { itens: Ativo[]; limpar: () => void }) {
  if (!p.itens.length) return null;
  return (
    <nav aria-label="Filtros aplicados" className="ex-ativos">
      {p.itens.map(({ nome, remover }, i) => (
        <button
          key={i + nome}
          title={nome}
          aria-label={"Remover " + nome}
          onClick={remover}
        >
          <span>{nome}</span>
          <X aria-hidden />
        </button>
      ))}
      {p.itens.length > 1 && (
        <button onClick={p.limpar} className="ex-limpar">
          Limpar tudo
        </button>
      )}
    </nav>
  );
}
export function Escolhas(p: {
  op: Opcao[];
  valor?: string;
  escolher: (id: string) => void;
  rotulo: string;
  pesquisar?: boolean;
}) {
  const [busca, buscar] = useState("");
  const [limite, mais] = useState(15);
  const lista = buscarOpcoes(p.op, busca);
  return (
    <div className="ex-escolhas">
      {(p.op.length > 8 || p.pesquisar) && (
        <label className="busca">
          <Search />
          <input
            type="search"
            aria-label={"Buscar em " + p.rotulo}
            placeholder="Buscar nesta lista"
            value={busca}
            onChange={(e) => {
              buscar(e.target.value);
              mais(15);
            }}
          />
        </label>
      )}
      {p.valor && (
        <button className="ex-link" onClick={() => p.escolher("")}>
          <X />
          Remover filtro
        </button>
      )}
      {!lista.length && (
        <p role="status">
          Nenhuma opção. Revise a busca ou remova outro filtro.
        </p>
      )}
      {lista.slice(0, limite).map((o) => (
        <button
          className="ex-linha"
          key={o.id}
          aria-pressed={o.id === p.valor}
          onClick={() => p.escolher(o.id === p.valor ? "" : o.id)}
        >
          <span>{o.nome}</span>
          {o.id === p.valor && <Check />}
          {o.n >= 0 && <b>{num(o.n)}</b>}
        </button>
      ))}
      {lista.length > limite && (
        <button className="ex-link" onClick={() => mais(limite + 25)}>
          Mostrar mais opções ({num(lista.length - limite)})
        </button>
      )}
    </div>
  );
}
export function PainelFiltros(p: {
  dados: Linha[];
  f: Recorte;
  chaves: Chave[];
  k?: Chave;
  abrir: (k?: Chave) => void;
  classe: (s: string) => string;
  definir: (k: Chave, v: string) => void;
  extras?: ReactNode;
  rodape?: ReactNode;
}) {
  const { dados, f, classe, k } = p;
  const op = useMemo(
    () => (k ? alternativas(dados, f, k, classe) : []),
    [dados, f, k, classe],
  );
  if (k)
    return (
      <>
        {k === "sistema" && (
          <p className="ex-nota">
            Uma peça pode atender mais de um sistema. No resultado ela só conta
            uma vez.
          </p>
        )}
        {k === "dn" && (
          <p className="ex-nota">
            Inclui peças com essa bitola em qualquer conexão. Cada peça conta
            uma vez no resultado.
          </p>
        )}
        {k === "combinacao" && (
          <p className="ex-nota">
            Só as bitolas indicadas, sem considerar a ordem. DN 25 não inclui 32
            × 25.
          </p>
        )}
        {k === "comercial" && (
          <p className="ex-nota">
            Designação da peça, sem converter polegadas em DN.
          </p>
        )}
        {k === "dadoDn" && (
          <p className="ex-nota">
            A unidade inferida usa a escala interna do Revit. Confira antes da
            compra.
          </p>
        )}
        <Escolhas
          key={k}
          rotulo={titulos[k]}
          op={op}
          valor={f[k]}
          escolher={(v) => p.definir(k, v)}
        />
      </>
    );
  const grupo = (titulo: string, ks: Chave[]) => {
    const visiveis = ks.filter((c) => f[c] || p.chaves.includes(c));
    return visiveis.length ? (
      <section className="ex-secao">
        <h3>{titulo}</h3>
        {visiveis.map((c) => (
          <LinhaMenu
            key={c}
            id={c}
            titulo={titulos[c]}
            dado={c === "classe" && f.classe ? classe(f.classe) : f[c]}
            acao={() => p.abrir(c)}
          />
        ))}
      </section>
    ) : null;
  };
  return (
    <>
      {grupo("Elementos", [
        "classe",
        "local",
        "tipo",
        "material",
        "disciplina",
      ])}
      {grupo("Redes e bitolas", [
        "sistema",
        "dn",
        "combinacao",
        "comercial",
        "dadoDn",
        "conferencia",
      ])}
      {p.extras}
      {grupo("Referência do modelo", ["nivel", "origem"])}
      {p.rodape}
    </>
  );
}
export function SemResultado({ limpar }: { limpar: () => void }) {
  return (
    <div className="ex-vazio" role="status">
      <PackageOpen />
      <h3>Nenhum elemento encontrado</h3>
      <p>Remova um filtro ou tente outro termo.</p>
      <button className="ex-link" onClick={limpar}>
        <ListFilter />
        Limpar busca e filtros
      </button>
    </div>
  );
}
