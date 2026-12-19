import type { Campo, Elemento } from "./quantitativos";

// Unidade e conjunto fazem parte da identidade. Uma propriedade bruta não é
// conversão de unidades, regra de cálculo ou equivalência de catálogo.
export type Propriedade = {
  conjunto: string;
  nome: string;
  unidade: string;
  numerica: boolean;
};
export type Condicao = Propriedade & { valor: number | string | null };
export const chavePropriedade = (p: Propriedade) =>
  JSON.stringify([p.conjunto, p.nome, p.unidade, p.numerica]);
export const tituloPropriedade = (p: Propriedade) =>
  p.nome + (p.unidade ? " · " + p.unidade : "");
export const fontePropriedade = (p: Propriedade) =>
  (p.conjunto || "Sem conjunto") +
  (p.numerica ? (p.unidade ? "" : " · Número sem unidade") : " · Texto");
export const textoPropriedade = (v: Condicao["valor"]) =>
  v === null
    ? "Sem informação"
    : typeof v === "number"
      ? String(v).replace(".", ",")
      : v;
function definido(c: Campo) {
  return (
    !!c.nome.trim() &&
    (typeof c.valor === "number" ? Number.isFinite(c.valor) : !!c.valor.trim())
  );
}
function pertence(c: Campo, p: Propriedade) {
  return (
    c.nome === p.nome &&
    c.conjunto === p.conjunto &&
    (c.unidade || "") === p.unidade &&
    (typeof c.valor === "number") === p.numerica &&
    definido(c)
  );
}
export function atende(e: Elemento, filtros: Condicao[]) {
  return filtros.every((p) =>
    p.valor === null
      ? !e.campos.some((c) => pertence(c, p))
      : e.campos.some((c) => c.valor === p.valor && pertence(c, p)),
  );
}
// Só construir a lista de propriedades ao entrar nela. Cada referência IFC
// pode ser compartilhada por muitas peças; contar cobertura, não ocorrências.
export function listarPropriedades(itens: Elemento[]) {
  type Grupo = {
    campo: Propriedade;
    n: number;
    ultima: number;
    amostra: string | number;
    varia: boolean;
  };
  const todos = new Map<string, Grupo>();
  const vistos = new WeakMap<Campo, Grupo>();
  for (const [i, e] of itens.entries())
    for (const c of e.campos) {
      let g = vistos.get(c);
      if (!g) {
        if (!definido(c)) continue;
        const campo = {
          conjunto: c.conjunto,
          nome: c.nome,
          unidade: c.unidade || "",
          numerica: typeof c.valor === "number",
        };
        const id = chavePropriedade(campo);
        g = todos.get(id);
        if (!g) {
          g = { campo, n: 0, ultima: -1, amostra: c.valor, varia: false };
          todos.set(id, g);
        }
        vistos.set(c, g);
      }
      if (g.ultima !== i) {
        g.ultima = i;
        g.n++;
      }
      if (g.amostra !== c.valor) g.varia = true;
    }
  const ordem = new Intl.Collator("pt-BR", { numeric: true });
  return Array.from(todos.values())
    .filter((g) => g.varia || g.n < itens.length)
    .sort(
      (a, b) =>
        b.n - a.n ||
        ordem.compare(a.campo.nome, b.campo.nome) ||
        ordem.compare(a.campo.conjunto, b.campo.conjunto),
    );
}
export function opcoesPropriedade(itens: Elemento[], campo: Propriedade) {
  const contagem = new Map<string | number, number>();
  const vistos = new Set<string | number>();
  let ausentes = 0;
  for (const e of itens) {
    vistos.clear();
    for (const c of e.campos) {
      if (pertence(c, campo)) vistos.add(c.valor);
    }
    if (!vistos.size) ausentes++;
    for (const valor of vistos)
      contagem.set(valor, (contagem.get(valor) ?? 0) + 1);
  }
  const ordem = new Intl.Collator("pt-BR", { numeric: true });
  const op = Array.from(contagem, ([valor, n]) => ({
    id: JSON.stringify(valor),
    nome: textoPropriedade(valor),
    n,
  })).sort((a, b) =>
    campo.numerica
      ? Number(a.id) - Number(b.id)
      : b.n - a.n || ordem.compare(a.nome, b.nome),
  );
  if (ausentes)
    op.push({ id: "null", nome: "Sem informação neste campo", n: ausentes });
  return op;
}
