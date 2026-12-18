import { normalizar, type Elemento } from "@/features/bim/quantitativos";

export const consultasEletricas = {
  cor: "Cabos por cor",
  bitola: "Cabos por bitola",
  cabo: "Cabos por tipo",
  conduto: "Eletrodutos, calhas e canaletas",
  circuito: "Circuitos por quadro",
  luz: "Potência das luminárias",
  ponto: "Potência por ponto elétrico",
  quadro: "Quadros e proteções",
};
export type ConsultaEletrica = keyof typeof consultasEletricas;
export const eixos: Record<ConsultaEletrica, string[]> = {
  cor: ["Cor", "Bitola", "Tipo"],
  bitola: ["Bitola", "Cor", "Tipo"],
  cabo: ["Tipo", "Bitola", "Cor"],
  conduto: ["Família", "Dimensão", "Tipo"],
  circuito: ["Quadro", "Circuito", "Ponto"],
  luz: ["Potência unitária", "Luminária"],
  ponto: ["Tipo de ponto", "Potência unitária"],
  quadro: ["Quadro"],
};
export type LinhaEletrica = {
  e: Elemento;
  caminho: string[];
  valor?: number;
  quantidade?: number;
  unidade: string;
};
const numero = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : undefined;
const contagem = (n: unknown) => {
  const v = numero(n);
  return v !== undefined && Number.isInteger(v) ? v : undefined;
};
export function perfil(e: Elemento) {
  const obter = (nome: string, grupo?: string) =>
    e.campos.find((c) => c.nome === nome && (!grupo || c.conjunto === grupo))
      ?.valor;
  const rede = String(obter("Rede", "Identificação_Elemento") ?? "");
  const fonte = normalizar(rede || e.origem || "");
  const disciplina = /incend|sprinkler/.test(fonte)
    ? "Incêndio"
    : /eletric/.test(fonte)
      ? "Elétrica"
      : /estrutur/.test(fonte)
        ? "Estrutura"
        : /arquitet/.test(fonte)
          ? "Arquitetura"
          : /hidraul|sanitari/.test(fonte)
            ? "Hidrossanitária"
            : /Ifc(LightFixture|Electric|Cable|Outlet|JunctionBox|SwitchingDevice)/.test(
                  e.classe,
                )
              ? "Elétrica"
              : /Ifc(Beam|Column|Footing|Pile|Reinforcing)/.test(e.classe)
                ? "Estrutura"
                : /Ifc(Pipe|SanitaryTerminal|Valve|Pump|Tank|FlowMeter)/.test(
                      e.classe,
                    )
                  ? "Hidrossanitária"
                  : /IfcFireSuppressionTerminal/.test(e.classe)
                    ? "Incêndio"
                    : /Ifc(Duct|AirTerminal|Fan)/.test(e.classe)
                      ? "Climatização"
                      : /Ifc(Wall|Door|Window|Covering|Furniture)/.test(
                            e.classe,
                          )
                        ? "Arquitetura"
                        : "Outras";
  const associados = e.campos.filter((c) =>
    /itens.associados/i.test(c.conjunto),
  );
  const cabos = associados.flatMap((c) => {
    if (
      !/^(cabo|fio)\b/i.test(c.nome) ||
      c.unidade !== "m" ||
      numero(c.valor) === undefined
    )
      return [];
    const m = c.nome.match(
      /^(.+?)\s*-\s*(\d+(?:[.,]\d+)?)\s*mm(?:²|2)(?:\s*-\s*(.+))?$/i,
    );
    return [
      {
        tipo: m?.[1].trim() || c.nome,
        bitola: m ? m[2].replace(".", ",") + " mm²" : "Bitola não informada",
        cor: m?.[3]?.trim() || "Cor não informada",
        m: Number(c.valor),
      },
    ];
  });
  const segmentos = e.campos.filter(
    (c) =>
      c.conjunto === "AltoQi_Builder" &&
      c.nome === "Comprimento" &&
      c.unidade === "m",
  );
  const comprimento =
    segmentos.length === 1 ? numero(segmentos[0].valor) : undefined;
  const familia = String(obter("Classe", "Identificação_Elemento") ?? e.tipo);
  const nome = String(obter("Nome IFC") ?? e.nome);
  const circuitos = new Map<string, { quadro: string; nome: string }>();
  for (const c of e.campos) {
    const i = c.nome.match(/^Circuito_(\d+)$/)?.[1];
    if (
      !i ||
      c.conjunto !== "Circuito" ||
      !c.valor ||
      /^<?nenhum/i.test(String(c.valor))
    )
      continue;
    const quadro = String(obter("Quadro_" + i, "Circuito") || "Sem quadro");
    const nome = String(c.valor);
    circuitos.set(JSON.stringify([quadro, nome]), { quadro, nome });
  }
  const ponto = (n: string) => obter(n, "AltoQi_Builder-Ponto1");
  const tipo = String(ponto("Tipo de ponto") ?? e.tipo);
  const potencia = numero(ponto("Potência (W)"));
  const quantidade = contagem(ponto("Quantidade"));
  const luz = e.classe === "IfcLightFixture";
  const lampadas = luz ? contagem(ponto("Número de lâmpadas")) : 1;
  const watts =
    potencia !== undefined && quantidade !== undefined && lampadas !== undefined
      ? potencia * quantidade * lampadas
      : undefined;
  const protecoes = associados.filter(
    (c) =>
      /dispositivo de prote|disjuntor|diferencial residual|\b(?:idr|dr|dps)\b/i.test(
        c.nome,
      ) &&
      c.unidade === "un." &&
      contagem(c.valor) !== undefined,
  );
  const quadro = /^Ifc(Electric)?DistributionBoard$/.test(e.classe);
  const geral = e.campos.filter((c) =>
    /^(Proteção - |DPS - |Tensão$|Quadro Alimentador$|Esquema$|Número de polos$)/i.test(
      c.nome,
    ),
  );
  return {
    e,
    disciplina,
    cabos,
    comprimento,
    familia,
    nome,
    circuitos,
    tipo,
    potencia,
    quantidade,
    lampadas,
    watts,
    luz,
    protecoes,
    quadro,
    geral,
  };
}
export type Perfil = ReturnType<typeof perfil>;
export function linhasEletricas(
  p: Perfil,
  q: ConsultaEletrica,
): LinhaEletrica[] {
  const { e } = p;
  if (p.disciplina !== "Elétrica") return [];
  if (q === "cor" || q === "bitola" || q === "cabo")
    return p.cabos.map(({ tipo, bitola, cor, m }) => ({
      e,
      caminho:
        q === "cor"
          ? [cor, bitola, tipo]
          : q === "bitola"
            ? [bitola, cor, tipo]
            : [tipo, bitola, cor],
      valor: m,
      unidade: "m",
    }));
  if (q === "conduto")
    return e.classe === "IfcCableCarrierSegment"
      ? [
          {
            e,
            caminho: [p.familia, e.nome, e.tipo],
            valor: p.comprimento,
            unidade: "m",
          },
        ]
      : [];
  if (q === "quadro")
    return p.quadro
      ? [
          {
            e,
            caminho: [p.nome],
            valor: p.protecoes.length
              ? p.protecoes.reduce((n, c) => n + Number(c.valor), 0)
              : undefined,
            unidade: "un.",
          },
        ]
      : [];
  if (q === "circuito")
    return Array.from(p.circuitos.values(), (c) => ({
      e,
      caminho: [c.quadro, c.nome, p.tipo],
      valor: p.circuitos.size === 1 ? p.watts : undefined,
      quantidade: p.circuitos.size === 1 ? p.quantidade : undefined,
      unidade: "W",
    }));
  if (q === "luz" ? !p.luz : p.luz || p.potencia === undefined) return [];
  const w = p.potencia === undefined ? "Sem potência" : p.potencia + " W";
  return [
    {
      e,
      caminho: p.luz ? [w, e.nome] : [p.tipo, w],
      valor: p.watts,
      quantidade: p.quantidade,
      unidade: "W",
    },
  ];
}
export function recortar(linhas: LinhaEletrica[], caminho: string[]) {
  return linhas.filter((l) => caminho.every((n, i) => l.caminho[i] === n));
}
export function somarEletrica(linhas: LinhaEletrica[]) {
  const itens = new Set<Elemento>(),
    medidos = new Set<Elemento>();
  let total = 0,
    quantidade = 0;
  for (const l of linhas) {
    itens.add(l.e);
    if (l.valor !== undefined) {
      total += l.valor;
      medidos.add(l.e);
    }
    quantidade += l.quantidade ?? 0;
  }
  return {
    itens: [...itens],
    medidos: medidos.size,
    total,
    quantidade,
    unidade: linhas[0]?.unidade ?? "",
  };
}
