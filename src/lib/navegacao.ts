import { retornoJornada } from "@/lib/jornada-obras";

// Somente estes destinos podem ser montados a partir do seletor de obras.
export const MODULOS_OBRA = {
  bim: "Modelo IFC",
  levantamento: "Levantamento",
  compatibilizacoes: "Compatibilização",
  quadros: "Quadros",
  orcamentos: "Orçamentos",
  compras: "Compras",
  medicoes: "Medições",
};

export type ModuloObra = keyof typeof MODULOS_OBRA;

export function moduloObra(valor: unknown): ModuloObra | null {
  return typeof valor === "string" && Object.hasOwn(MODULOS_OBRA, valor) ? (valor as ModuloObra) : null;
}

export function destinoModulo(modulo: ModuloObra, obra: string | null) {
  if (modulo === "levantamento") return obra ? `/levantamento?obra=${obra}` : "/levantamento";
  return obra ? `/obras/${obra}/${modulo}` : `/obras?modulo=${modulo}`;
}

// O contexto descreve a rota atual, nunca a ultima obra visitada ou uma permissao.
const ID_OBRA = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function contextoNavegacao(rota: string, params: Pick<URLSearchParams, "getAll">) {
  const [, secao, id, area] = rota.split("/");
  const modulos = params.getAll("modulo");
  const seletor = rota === "/obras" && modulos.length === 1 ? moduloObra(modulos[0]) : null;
  const filtros = params.getAll("obra");
  const obra =
    secao === "obras" && ID_OBRA.test(id)
      ? id
      : (rota === "/tarefas" || rota === "/plantas" || rota === "/levantamento") &&
          filtros.length === 1 &&
          ID_OBRA.test(filtros[0])
        ? filtros[0]
        : null;
  const subarea = secao === "obras" && obra ? (area === "plantas" ? "plantas" : moduloObra(area)) : null;
  return { obra, atual: seletor ?? subarea ?? secao, seletor };
}

export function retornoModulo(valor: unknown, modulo: ModuloObra, obra: string) {
  const detalhe = `/obras/${obra}`;
  const origem = retornoJornada(valor, ["/obras", detalhe]);
  if (origem) {
    const url = new URL(origem, "https://painel.invalid");
    const modulos = url.searchParams.getAll("modulo");
    if (url.pathname === "/obras" && modulos.length === 1 && modulos[0] === modulo) {
      return { href: origem, rotulo: "Voltar à seleção de obra" };
    }
    if (url.pathname === detalhe) return { href: origem, rotulo: "Voltar à obra" };
  }
  return { href: detalhe, rotulo: "Voltar à obra" };
}
