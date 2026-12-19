import { normalizar, type Elemento } from "./quantitativos";
import { rede, nomeDN, temDn, consultaRede, sistema } from "./rede-elemento";
import { tubo } from "./tubos-dn";

export const titulos = {
  classe: "Classe",
  local: "Pavimento",
  nivel: "Cota agrupada",
  disciplina: "Disciplina",
  origem: "Origem IFC",
  tipo: "Tipo e série",
  dn: "DN de referência",
  sistema: "Sistema",
  combinacao: "Combinação exata",
  comercial: "Bitola comercial",
  dadoDn: "Origem do DN",
  material: "Material",
  conferencia: "Conferência dos tubos",
};
export type Chave = keyof typeof titulos;
export type Recorte = Partial<Record<Chave, string>>;
export type Linha = { e: Elemento; texto: string; campos: Recorte };
export type Opcao = { id: string; nome: string; n: number };
export function atributos(e: Elemento, disciplina: string): Recorte {
  const t = tubo(e),
    r = rede(e);
  return {
    disciplina,
    classe: e.classe,
    local: e.local,
    nivel: e.nivel,
    origem: e.origem,
    tipo: e.tipo,
    material: r.material || (t ? "Sem material informado" : ""),
    ...(r.relevante && {
      dn: r.dn,
      combinacao: r.dn,
      sistema: r.sistema || "Sem sistema informado",
      comercial: r.comercial,
      dadoDn: r.dns.length
        ? r.fonte.includes("inferida")
          ? "Unidade inferida · conferir"
          : t?.fonte.startsWith("Projeto")
            ? "Projeto RVT · conferir"
            : "Declarado no IFC"
        : r.dn,
    }),
    ...(t && {
      conferencia: t.revisar ? "Com pendências" : "Sem alerta específico",
    }),
  };
}
export function preFiltrar(indice: Linha[], texto: string) {
  const termos = normalizar(texto).trim().split(/\s+/).filter(Boolean);
  if (!termos.length) return indice;
  return indice.filter((l) => termos.every((t) => l.texto.includes(t)));
}
export function refinar(linhas: Linha[], filtros: Recorte, exceto?: Chave) {
  const ativos = (Object.keys(filtros) as Chave[]).filter(
    (k) => k !== exceto && filtros[k],
  );
  return ativos.length
    ? linhas.filter((l) =>
        ativos.every((k) => {
          const valor = k === "sistema" ? sistema(filtros[k]!) : filtros[k]!;
          if (l.campos[k] === valor) return true;
          if (k === "dn") return temDn(l.e, valor);
          return k === "sistema" && rede(l.e).sistemas.includes(valor);
        }),
      )
    : linhas;
}
const comparar = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});
export function alternativas(
  linhas: Linha[],
  filtros: Recorte,
  k: Chave,
  classe: (s: string) => string,
) {
  const c = new Map<string, number>();
  for (const l of refinar(linhas, filtros, k)) {
    const v = l.campos[k];
    if (!v) continue;
    const somar = (s: string) => c.set(s, (c.get(s) ?? 0) + 1);
    if (k === "dn" && rede(l.e).dns.length > 1)
      for (const n of rede(l.e).dns) somar(nomeDN(n));
    else if (k === "sistema" && rede(l.e).sistemas.length > 1)
      for (const s of rede(l.e).sistemas) somar(s);
    else somar(v);
  }
  const atual = filtros[k];
  if (atual && !c.has(k === "sistema" ? sistema(atual) : atual))
    c.set(
      atual,
      k === "dn" && atual.includes("×") ? refinar(linhas, filtros).length : 0,
    );
  return Array.from(c, ([id, n]) => ({
    id,
    n,
    nome: k === "classe" ? classe(id) : id,
  })).sort((a, b) => comparar.compare(a.nome, b.nome));
}
export function buscarOpcoes(op: Opcao[], texto: string) {
  const termos = normalizar(texto).trim().split(/\s+/).filter(Boolean);
  return termos.length
    ? op.filter((o) =>
        termos.every((t) => normalizar(o.nome + " " + o.id).includes(t)),
      )
    : op;
}

// Mostrar apenas dimensões úteis no conjunto corrente. Critério ativo
// continua removível até quando não resta nenhum resultado.
export function facetasRede(lista: Elemento[], f: Recorte) {
  const chaves: Chave[] = [];
  let dn = false,
    mista = false,
    comercial = false,
    sistema = false,
    tubulacao = false;
  const fontes = new Set<string>();
  for (const e of lista) {
    const r = rede(e);
    if (!r.relevante) continue;
    dn ||= !!r.dns.length || r.dn === "DN conflitante";
    mista ||= r.dns.length > 1;
    comercial ||= !!r.comercial;
    sistema ||= !!r.sistemas.length;
    tubulacao ||= !!tubo(e);
    fontes.add(r.fonte || r.dn);
  }
  if (sistema || f.sistema) chaves.push("sistema");
  if (dn || f.dn) chaves.push("dn");
  if (mista || f.combinacao) chaves.push("combinacao");
  if (comercial || f.comercial) chaves.push("comercial");
  if ((dn && fontes.size > 1) || f.dadoDn) chaves.push("dadoDn");
  if (tubulacao || f.conferencia) chaves.push("conferencia");
  return chaves;
}

// v1: filtrar por DN/sistema só encontrava tubos. Uma consulta antiga
// não pode ganhar novas compras ao ser aberta após a atualização.
export function classeSalva(f: {
  classe: string;
  busca: string;
  criterios?: Recorte;
  redes?: boolean;
}) {
  if (
    !f.redes &&
    !f.classe &&
    (f.criterios?.dn || f.criterios?.sistema || consultaRede(f.busca).rotulo)
  )
    return "IfcPipeSegment";
  return f.classe;
}
