import type { Elemento } from "@/features/bim/quantitativos";
import { ambienteIfc, SEM_AMBIENTE } from "@/features/bim/avanco-ifc";

const CLASSES: Record<string, string> = {
  IfcWall: "Parede",
  IfcWallStandardCase: "Parede",
  IfcSlab: "Laje",
  IfcBeam: "Viga",
  IfcColumn: "Pilar",
  IfcDoor: "Porta",
  IfcWindow: "Janela",
  IfcOpeningElement: "Abertura",
  IfcFurniture: "Mobiliário",
  IfcJunctionBox: "Caixa de ligação",
  IfcOutlet: "Tomada",
  IfcLightFixture: "Luminária",
  IfcElectricDistributionBoard: "Quadro elétrico",
  IfcCableCarrierSegment: "Trecho elétrico",
  IfcCableCarrierFitting: "Conexão elétrica",
  IfcBuildingElementProxy: "Componente",
  IfcPlate: "Placa",
  IfcFooting: "Fundação",
  IfcPile: "Estaca",
  IfcStair: "Escada",
  IfcRoof: "Cobertura",
  IfcPipeSegment: "Tubulação",
  IfcFlowMeter: "Medidor",
  IfcFlowTerminal: "Terminal",
  IfcFlowSegment: "Trecho",
  IfcFlowFitting: "Conexão",
  IfcElementAssembly: "Conjunto",
  IfcMember: "Elemento estrutural",
  IfcCovering: "Revestimento",
  IfcCurtainWall: "Fachada",
  IfcValve: "Válvula",
  IfcStairFlight: "Lance de escada",
  IfcElement: "Componente",
};

const cotaMetros = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

function juntar(...valores: (string | undefined)[]) {
  return [...new Set(valores.filter(Boolean))].join(" · ");
}

// A cota e do pavimento. Os eixos da malha sao relativos e nao localizam salas.
export function identificarElemento(e: Elemento) {
  function limpar(valor?: string | number) {
    const s = String(valor ?? "")
      .trim()
      .replace(/\s+/g, " ");
    return s === e.guid || /^(?:<?nenhum>?|undefined|null)$/i.test(s) ? "" : s;
  }
  function campo(nome: RegExp, conjunto?: string) {
    return limpar(
      e.campos.find(
        (c) => nome.test(c.nome) && (!conjunto || c.conjunto === conjunto),
      )?.valor,
    );
  }
  const tipoPonto = campo(/^tipo de ponto$/i);
  const classe =
    tipoPonto === "Tomada 2P+T"
      ? "Tomada"
      : (CLASSES[e.classe] ??
        e.classe.replace(/^Ifc/i, "").replace(/([a-z])([A-Z])/g, "$1 $2"));
  const etiqueta = campo(/^etiqueta$/i, "Identificação");
  const nome = limpar(e.nome)
    .replace(/:\d{5,}$/, "")
    .replace(/^\./, "")
    .replace(/_/g, " ");
  const tipo = limpar(e.tipo).replace(/:\d{5,}$/, "");
  const nomeUtil = [nome, tipo].find((s) => s && s !== e.classe);
  const titulo = nomeUtil?.toLowerCase().startsWith(classe.toLowerCase())
    ? nomeUtil
    : juntar(classe, nomeUtil);

  const ambiente = ambienteIfc(e);
  const eixo = campo(/^eixos?$/i);
  const origem = limpar(e.origem);
  const pavimento = limpar(e.local);
  const cota =
    e.cota !== undefined && Number.isFinite(e.cota)
      ? "cota " + cotaMetros.format(e.cota) + " m"
      : undefined;
  const local = juntar(
    /^IfcSite #|^Sem origem/.test(origem)
      ? campo(/^rede$/i) || (/^Sem origem/.test(origem) ? "" : origem)
      : origem,
    pavimento && pavimento !== "Sem pavimento" ? pavimento : e.nivel,
    ambiente===SEM_AMBIENTE ? "" : ambiente,
    eixo && "Eixo " + eixo,
    cota,
  );

  const circuitos = e.campos.flatMap((c) => {
    const n = /^Circuito_(\d+)$/i.exec(c.nome)?.[1];
    if (!n || c.conjunto !== "Circuito") return [];
    const valor = limpar(c.valor);
    if (!valor) return [];
    const quadro = e.campos.find(
      (q) => q.conjunto === "Circuito" && q.nome === "Quadro_" + n,
    );
    return [juntar(limpar(quadro?.valor), "Circuito " + valor)];
  });
  if (!circuitos.length) {
    const quadro = campo(/^quadro(?: alimentador)?$/i);
    const circuito = campo(/^circuito$/i);
    circuitos.push(juntar(quadro, circuito && "Circuito " + circuito));
  }
  const descricao =
    campo(/^descrição$/i, "Identificação_Elemento") ||
    campo(/^descrição IFC$/i, "Identificação");
  const detalhe = juntar(
    ...circuitos,
    descricao || (tipo !== e.classe && !titulo.includes(tipo) ? tipo : ""),
  );

  // O numero STEP distingue pecas identicas unicamente dentro desta revisao.
  const marca = campo(/^nome IFC$/i, "Identificação");
  const referencia = juntar(
    marca && marca !== e.nome ? marca : "",
    etiqueta && "Etiqueta " + etiqueta,
    "Peça #" + e.exp,
  );
  return {
    titulo: titulo || "Componente",
    local: local || "Local não informado",
    detalhe,
    referencia,
  };
}
