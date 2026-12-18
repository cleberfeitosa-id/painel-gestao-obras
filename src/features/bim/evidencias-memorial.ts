import { unidadeOrcamento as un } from "@/features/bim/correspondencia-orcamento";
import { chaveCampo, previsto, type Servico } from "@/features/bim/execucao";
import {
  normalizar as norm,
  type Elemento,
} from "@/features/bim/quantitativos";
import type {
  DetalhePdf,
  ServicoPdf,
} from "@/features/bim/memorial-projetista";

export type PlantaMemorial = { id: string; nome: string };
export type DecisaoDetalhe = {
  planta?: string;
  guids?: string[];
  regra?: Servico;
};
export type RascunhoDetalhes = Record<string, DecisaoDetalhe>;
const arredondar = (v: number) => Number(v.toFixed(8));
const soma = (ns: number[]) => arredondar(ns.reduce((a, v) => a + v, 0));
const texto = (s: string) => norm(s).replace(/\s+/g, " ").trim();
function andar(s: string) {
  const t = texto(s);
  const inferior = /\b(?:terreo|inferior)\b/.test(t),
    superior = /\bsuperior\b/.test(t);
  return inferior === superior ? "" : inferior ? "Térreo" : "Superior";
}
function sala(s: string) {
  const t = texto(s);
  const m = /\bsala\s*0*(\d+)\b/.exec(t);
  if (
    !m ||
    /\bsalas\b/.test(t) ||
    /(,|\be\b|\/|-)\s*(?:sala\s*)?\d/.test(t.slice(m.index + m[0].length)) ||
    t.match(/\bsala\s*\d+/g)?.length !== 1
  )
    return;
  return m[1];
}
export function circuito(e: Elemento) {
  return [
    ...new Set(
      e.campos
        .filter((c) => /^circuito_\d+$/i.test(c.nome))
        .map((c) => String(c.valor)),
    ),
  ].join(" / ");
}
export function indiceMemorial(modelo: Elemento[]) {
  const porGuid = new Map<string, Elemento | null>();
  const classes = new Map<string, Elemento[]>();
  for (const e of modelo) {
    porGuid.set(e.guid, porGuid.has(e.guid) || e.colide || !e.guid ? null : e);
    const a = classes.get(e.classe) ?? [];
    a.push(e);
    classes.set(e.classe, a);
  }
  return { porGuid, classes };
}
type Indice = ReturnType<typeof indiceMemorial>;
function campo(e: Elemento, nome: string, conjunto: string) {
  const c = e.campos.filter((x) => x.nome === nome && x.conjunto === conjunto);
  return c.length === 1 ? c[0] : undefined;
}
function quantidade(e: Elemento, regra: Servico, u: string) {
  if (typeof regra !== "string") return;
  if (regra === "elemento" || regra === "caixa42") {
    if (u !== "UN") return;
  } else if (regra === "reboco") {
    if (u !== "m²") return;
  } else if (
    !regra.startsWith("campo:") ||
    !e.campos.some((c) => chaveCampo(c) === regra && un(c.unidade) === u)
  )
    return;
  const n = previsto(e, regra);
  return n != null && Number.isFinite(n) && n >= 0 ? n : undefined;
}
// Hipoteses independentes do total esperado. Nao escolher grupos pela proximidade numerica.
type Regra = {
  classes: string[];
  titulo: string;
  filtrar?: (e: Elemento) => boolean;
  medida?: (e: Elemento) => [string, string];
  eletrica?: boolean;
  porBloco?: boolean;
  porPavimento?: boolean;
};
function regraPara(p: ServicoPdf): Regra | undefined {
  const s = texto(p.descricao),
    u = un(p.unidade);
  if (u === "UN") {
    if (/^vaso sanitario .*com caixa acoplada/.test(s))
      return {
        classes: ["IfcFlowTerminal"],
        titulo:
          "Bacia sanitária com caixa acoplada · não contar assento e caixa em separado",
        filtrar: (e) => /bacia sanitaria.*caixa acoplada/.test(texto(e.nome)),
      };
    if (/^mictorio /.test(s))
      return {
        classes: ["IfcFlowTerminal"],
        titulo: "Mictórios · conferir modelo, sifão e fixação",
        filtrar: (e) => texto(e.nome).startsWith("mictorio"),
      };
    const w = /duas lampadas tubulares led de (\d+)\s*w\b/.exec(s)?.[1];
    if (/^luminaria tipo calha/.test(s) && w)
      return {
        classes: ["IfcLightFixture"],
        titulo: `Luminária 2 × ${w} W · conferir instalação e acessórios`,
        filtrar: (e) => texto(e.nome).replaceAll(" ", "") === `2x${w}w`,
        eletrica: true,
      };
    const tomada =
      /^tomada (baixa|media|alta) de embutir \(([12]) modulos?\), 2p\+t 10 a\b/.exec(
        s,
      );
    if (tomada)
      return {
        classes: ["IfcJunctionBox"],
        titulo: `Pontos 2P+T 10 A · ${tomada[1]} · ${tomada[2]} módulo(s) · conferir tipo e complementos`,
        eletrica: true,
        filtrar: (e) => {
          const t = texto(e.nome);
          return (
            /^2p\+t 10\s*a\b/.test(t) &&
            t.includes(tomada[1]) &&
            t.includes("(2)") === (tomada[2] === "2")
          );
        },
      };
    const tecla = /^interruptor (simples|paralelo) \((\d+) modulos?\)/.exec(s);
    if (tecla)
      return {
        classes: ["IfcJunctionBox"],
        titulo: `Interruptor ${tecla[1]} · ${tecla[2]} tecla(s)`,
        eletrica: true,
        filtrar: (e) =>
          texto(e.nome).startsWith(
            `interruptor ${tecla[1]} - ${tecla[2]} tecla`,
          ),
      };
    if (/^arrasamento .*estaca/.test(s))
      return {
        classes: ["IfcPile"],
        titulo:
          "Contagem de estacas · agrupamento pelo prefixo do nome, não execução do arrasamento",
        porBloco: true,
      };
  }
  if (u === "m" && /^estaca escavada/.test(s))
    return {
      classes: ["IfcPile"],
      titulo: "Comprimento da extrusão · não equivale à perfuração",
      medida: () => ["Comprimento modelado", "IfcPile · extrusão circular"],
    };
  if (u === "m²" && /^parede com sistema .*drywall/.test(s))
    return {
      classes: ["IfcWall"],
      titulo:
        "Drywall · área lateral líquida · conferir composição e aberturas",
      filtrar: (e) => texto(e.nome + " " + e.tipo).includes("drywall"),
      medida: () => ["NetSideArea", "Qto_WallBaseQuantities"],
      porPavimento: true,
    };
  if (u === "m" && /^tubo de aco galvanizado .*dn 65 /.test(s))
    return {
      classes: ["IfcFlowSegment"],
      titulo: "Aço galvanizado DN 65 · conferir classe e conexão",
      filtrar: (e) =>
        e.campos.some((c) =>
          c.nome.includes("Tubo de aço galvanizado - 65 mm"),
        ),
      medida: (e) => [
        "" +
          e.campos.find((c) =>
            c.nome.includes("Tubo de aço galvanizado - 65 mm"),
          )?.nome,
        "AltoQi_QiBuilder-Itens_Associados",
      ],
    };
  if (u === "m²" && /^janela .*de correr/.test(s))
    return {
      classes: ["IfcWindow"],
      titulo:
        "Janelas de correr · área do vão · conferir tipologia, marca e dimensões",
      filtrar: (e) => texto(e.nome + " " + e.tipo).includes("correr"),
      medida: () => ["Area", "Qto_WindowBaseQuantities"],
    };
  if (u === "m³" && /^concretagem de (pilares|vigas e lajes)\b/.test(s))
    return {
      classes: s.startsWith("concretagem de pilares")
        ? ["IfcColumn"]
        : ["IfcBeam", "IfcSlab"],
      titulo:
        "Volume líquido por origem · conferir classe, FCK e escopo estrutural",
      medida: (e) => ["NetVolume", `Qto_${e.classe.slice(3)}BaseQuantities`],
    };
}
export type Prova = { peca: Elemento; valor: number; formula: string };
function levantar(p: ServicoPdf, indice: Indice) {
  const regra = regraPara(p);
  if (!regra) return;
  const candidatos = regra.classes
    .flatMap((c) => indice.classes.get(c) ?? [])
    .filter((e) => !regra.filtrar || regra.filtrar(e));
  const provas: Prova[] = [];
  for (const e of candidatos) {
    if (!indice.porGuid.get(e.guid)) continue;
    const med = regra.medida?.(e);
    const c = med && campo(e, ...med);
    const k = med ? c && chaveCampo(c) : "elemento";
    if (!k) continue;
    const n = quantidade(e, k, un(p.unidade));
    if (n === undefined) continue;
    let formula = c ? `${c.conjunto}.${c.nome}` : "1 UN";
    if (e.classe === "IfcWindow") {
      const dims = ["Width", "Height"].map((n) =>
        campo(e, n, "Qto_WindowBaseQuantities"),
      );
      if (dims.every((d) => d?.unidade === "m" && typeof d.valor === "number"))
        formula +=
          " · " +
          dims
            .map((d) => arredondar(Number(d?.valor)).toLocaleString("pt-BR"))
            .join(" × ") +
          " m";
    }
    provas.push({ peca: e, valor: n, formula });
  }
  const mapa = new Map<string, Prova[]>();
  for (const pr of provas) {
    const e = pr.peca;
    const k = [e.origem, e.local, e.classe, pr.formula]
      .filter(Boolean)
      .join(" · ");
    const a = mapa.get(k) ?? [];
    a.push(pr);
    mapa.set(k, a);
  }
  const grupos = Array.from(mapa, ([nome, lista]) => ({
    nome,
    lista,
    valor: soma(lista.map((p) => p.valor)),
  }));
  const origens = new Set(provas.map((p) => p.peca.origem));
  return {
    regra,
    provas,
    grupos,
    semMedida: candidatos.length - provas.length,
    total:
      provas.length && origens.size === 1
        ? soma(grupos.map((g) => g.valor))
        : undefined,
  };
}
function plantasProvaveis(
  d: DetalhePdf,
  piso: string,
  eletrica: boolean,
  plantas: PlantaMemorial[],
) {
  const citacoes = (t: string) =>
    Array.from(
      texto(t).matchAll(/\b(ele|arq|est|mc|hid|inc)\s*[-.]?\s*0*(\d+)\b/g),
      (m) => m[1] + m[2],
    );
  const codigos = citacoes([d.local, d.texto, d.secao].join(" "));
  if (codigos.length)
    return plantas.filter((p) =>
      citacoes(p.nome).some((c) => codigos.includes(c)),
    );
  if (!eletrica || !piso) return [];
  return plantas.filter(
    (p) => andar(p.nome) === piso && /luz e forca/.test(texto(p.nome)),
  );
}
// Um circuito pode atender varias salas. Confrontar o conjunto inteiro,
// sem ratear pecas nem considerar o nome do circuito uma localizacao.
function porCircuito(
  provas: Prova[],
  linhas: { d: DetalhePdf; piso: string }[],
) {
  const mapa = new Map<string, { lista: Prova[]; numeros: string[] }>();
  for (const p of provas) {
    const piso = andar(p.peca.local),
      c = circuito(p.peca);
    if (!piso || !c || c.includes(" / ") || p.peca.ambiente) continue;
    const salas = /\bsalas?\s*(\d+(?:\s*(?:,|e)\s*\d+)+)$/.exec(texto(c))?.[1];
    if (!salas) continue;
    const k = piso + " · " + c;
    const a = mapa.get(k) ?? {
      lista: [],
      numeros: salas.match(/\d+/g)!.map((n) => String(Number(n))),
    };
    a.lista.push(p);
    mapa.set(k, a);
  }
  return Array.from(mapa).flatMap(([nome, { lista, numeros }]) => {
    const piso = andar(lista[0].peca.local);

    if (new Set(numeros).size !== numeros.length) return [];
    const grupos = numeros.map((num) =>
      linhas.filter((l) => l.piso === piso && sala(l.d.texto) === num),
    );
    if (!grupos.every((g) => g.length === 1)) return [];
    return [
      {
        nome,
        lista,
        previsto: soma(grupos.map((g) => g[0].d.resultado!)),
        valor: lista.length,
      },
    ];
  });
}
function porLocal(d: DetalhePdf, piso: string, provas: Prova[], regra?: Regra) {
  if (!regra || d.tipo !== "parcela") return;
  if (regra.porBloco) {
    const qtd = /^bloco (\d+) estaca/.exec(texto(d.texto))?.[1];
    if (!qtd) return;
    const grupos = new Map<string, Prova[]>();
    for (const pr of provas) {
      const k = /^(E\d+)-\d+$/.exec(pr.peca.nome)?.[1];
      if (!k) return;
      const g = grupos.get(k) ?? [];
      g.push(pr);
      grupos.set(k, g);
    }
    return {
      base: `Prefixo da estaca · grupos de ${qtd}`,
      lista: [...grupos.values()]
        .filter((a) => a.length === Number(qtd))
        .flat(),
    };
  }
  if (!piso) return;
  const local = provas.filter((pr) => andar(pr.peca.local) === piso);
  if (regra.porPavimento)
    return { base: "Tipo e pavimento · confirmar trecho", lista: local };
  if (regra.classes.includes("IfcWindow"))
    return { base: "Tipo e pavimento · confirmar marca", lista: local };
  const num = sala(d.texto);
  if (!num) return;
  const salaIfc = local.filter((pr) => sala(pr.peca.ambiente ?? "") === num);
  if (salaIfc.length)
    return { base: "Ambiente declarado no IFC", lista: salaIfc };
  if (regra.eletrica)
    return {
      base: "Nome do circuito · não prova a posição",
      lista: local.filter(
        (pr) => !pr.peca.ambiente && sala(circuito(pr.peca)) === num,
      ),
    };
}
export function medirDetalhe(
  guids: string[],
  regra: Servico,
  indice: Indice,
  unidade: string,
) {
  const lista: Prova[] = [];
  if (
    !Array.isArray(guids) ||
    !guids.length ||
    new Set(guids).size !== guids.length
  )
    return;
  for (const guid of guids) {
    const e = indice.porGuid.get(guid);
    if (!e) return;
    const v = quantidade(e, regra, unidade);
    if (v === undefined) return;
    lista.push({ peca: e, valor: v, formula: regra });
  }
  return lista;
}
export function compararDetalhes(
  i: { linha: { id: string }; pdf?: ServicoPdf; percentual?: ServicoPdf },
  indice: Indice,
  plantas: PlantaMemorial[],
  rascunho: RascunhoDetalhes = {},
) {
  const pdf = i.pdf ?? i.percentual;
  if (!pdf?.detalhes?.length) return;
  const extracao = levantar(pdf, indice);
  const u = un(pdf.unidade);
  const avisos: string[] = [];
  if (pdf.quantidade === null)
    avisos.push(
      "Percentual: valores internos preservados como anotação. Confirmar escala e unidade na origem.",
    );
  if (/^caixa octogonal 4\x22?\s*x\s*4\b/.test(texto(pdf.descricao))) {
    const diferentes = (indice.classes.get("IfcLightFixture") ?? []).filter(
      (e) =>
        e.campos.some(
          (c) =>
            /caixa pvc octogonal - 3x3/.test(texto(c.nome)) &&
            Number(c.valor) > 0,
        ),
    );
    if (diferentes.length)
      avisos.push(
        `O serviço pede caixa 4×4. No modelo inteiro, ${diferentes.length} luminária(s) citam caixa octogonal 3×3. Verificar o escopo; não são evidência de caixa 4×4.`,
      );
  }
  if (extracao?.regra.classes.includes("IfcWindow")) {
    const medidas = extracao.provas.map((p) => p.formula.split(" · ").at(-1));
    const linhas = pdf.detalhes.filter((d) => d.tipo === "parcela");
    const d = linhas[0];
    if (
      linhas.length === 1 &&
      d.fatores.length === 4 &&
      /largura.*altura.*area/.test(texto(d.secao)) &&
      medidas.length &&
      new Set(medidas).size === 1 &&
      medidas[0]?.includes(" × ")
    ) {
      const [w, h] = d.fatores
        .slice(1, 3)
        .map((n) => Number(n.replace(",", ".")));
      const projeto = `${w.toLocaleString("pt-BR")} × ${h.toLocaleString("pt-BR")} m`;
      if (w > 0 && h > 0 && projeto !== medidas[0])
        avisos.push(
          `${d.texto}: memorial ${projeto}, janelas candidatas ${medidas[0]}. Conferir marca e vão na prancha.`,
        );
    }
  }
  if (extracao?.semMedida)
    avisos.push(
      "Faltam medidas ou identidades únicas. Não confrontar o subtotal parcial com o total.",
    );
  if (extracao?.provas.length && extracao.total == null)
    avisos.push(
      "Há várias origens no modelo. Confira sobreposições antes de somar.",
    );
  const linhas = pdf.detalhes.map((d, n) => {
    const chave = i.linha.id + ":" + n;
    const escolha = rascunho[chave];
    const piso = andar([d.local, d.texto, d.secao].join(" "));
    const sugestoes =
      d.tipo === "parcela" || d.tipo === "nota"
        ? plantasProvaveis(d, piso, !!extracao?.regra.eletrica, plantas)
        : [];
    const planta = plantas.find((p) => p.id === escolha?.planta);
    const manual = !!escolha?.guids;
    const grupo = manual
      ? {
          base: "Recorte local · revisar",
          lista:
            escolha.regra &&
            medirDetalhe(escolha.guids!, escolha.regra, indice, u),
        }
      : porLocal(d, piso, extracao?.provas ?? [], extracao?.regra);
    return { d, chave, piso, sugestoes, planta, manual, grupo };
  });
  const contagem = new Map<string, number>();
  for (const l of linhas)
    for (const p of l.grupo?.lista ?? [])
      contagem.set(p.peca.guid, (contagem.get(p.peca.guid) ?? 0) + 1);
  const parcelas = linhas.filter((l) => l.d.tipo === "parcela");
  const somaPdf = soma(parcelas.map((l) => l.d.resultado!));
  const confere =
    !!parcelas.length &&
    pdf.quantidade != null &&
    Math.abs(somaPdf - pdf.quantidade) < 1e-6;
  const porPiso = ["Térreo", "Superior"].flatMap((piso) => {
    const a = parcelas.filter((l) => l.piso === piso);
    if (
      !a.length ||
      !confere ||
      !extracao?.regra.eletrica ||
      parcelas.some((l) => !l.piso)
    )
      return [];
    const lista = extracao.provas.filter((p) => andar(p.peca.local) === piso);
    return [
      {
        piso,
        previsto: soma(a.map((l) => l.d.resultado!)),
        valor: lista.length || undefined,
        lista,
      },
    ];
  });
  const circuitos =
    confere && extracao?.regra.eletrica
      ? porCircuito(extracao.provas, parcelas)
      : [];
  const detalhes = linhas.map((l) => {
    const lista = l.grupo?.lista ?? [];
    const repetida = lista.some((p) => contagem.get(p.peca.guid)! > 1);
    const valor =
      lista.length && !repetida ? soma(lista.map((p) => p.valor)) : undefined;
    const delta =
      confere &&
      !extracao?.semMedida &&
      !l.grupo?.base.startsWith("Nome do circuito") &&
      l.d.tipo === "parcela" &&
      valor != null &&
      l.d.resultado != null
        ? arredondar(valor - l.d.resultado)
        : undefined;
    const base = repetida
      ? "Peça em mais de uma linha · conferir"
      : l.manual && !lista.length
        ? "Recorte inválido"
        : lista.length
          ? l.grupo?.base
          : l.d.tipo === "parcela"
            ? "Sem localização comprovada"
            : "";
    return { ...l, lista, valor, delta, base };
  });
  return {
    extracao,
    avisos,
    detalhes,
    porPiso,
    circuitos,
    confere,
    somaPdf,
    parcelas: parcelas.length,
    localizadas: detalhes.filter((l) => l.valor != null).length,
  };
}
export type ConferenciaDetalhada = NonNullable<
  ReturnType<typeof compararDetalhes>
>;
