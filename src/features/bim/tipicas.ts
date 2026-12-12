import { chaveCampo, type Servico } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";

const contagens: Record<string, string> = {
  IfcDoor: "Portas",
  IfcWindow: "Janelas",
  IfcLightFixture: "Luminárias",
  IfcOutlet: "Tomadas e saídas",
  IfcSwitchingDevice: "Interruptores e dispositivos de manobra",
  IfcSanitaryTerminal: "Aparelhos sanitários",
  IfcValve: "Válvulas",
  IfcDistributionBoard: "Quadros de distribuição",
  IfcElectricDistributionBoard: "Quadros elétricos",
  IfcPile: "Estacas",
  IfcFooting: "Fundações",
  IfcFireSuppressionTerminal: "Terminais de combate a incêndio",
  IfcJunctionBox: "Caixas de ligação",
};
const regras: [string, string, string, string, string][] = [
  ["Wall", "Área lateral de paredes", "NetSideArea", "Área", "m²"],
  [
    "WallStandardCase",
    "Área lateral de paredes padrão",
    "NetSideArea",
    "Área",
    "m²",
  ],
  ["Slab", "Área de lajes", "NetArea", "Área", "m²"],
  ["Covering", "Área de revestimentos", "NetArea", "Área", "m²"],
  ["Slab", "Volume de lajes", "NetVolume", "Volume", "m³"],
  ["Column", "Volume de pilares", "NetVolume", "Volume", "m³"],
  ["Beam", "Volume de vigas", "NetVolume", "Volume", "m³"],
  ["Footing", "Volume de fundações", "NetVolume", "Volume", "m³"],
  ["Pile", "Volume de estacas", "NetVolume", "Volume", "m³"],
  ["PipeSegment", "Comprimento de tubulações", "Length", "Comprimento", "m"],
  [
    "CableCarrierSegment",
    "Comprimento de eletrodutos e calhas",
    "Length",
    "Comprimento",
    "m",
  ],
  ["CableSegment", "Comprimento de cabos", "Length", "Comprimento", "m"],
  ["DuctSegment", "Comprimento de dutos", "Length", "Comprimento", "m"],
  [
    "Railing",
    "Comprimento de guarda-corpos e corrimãos",
    "Length",
    "Comprimento",
    "m",
  ],
  ["Beam", "Comprimento de vigas", "Length", "Comprimento", "m"],
];

export function tipicas(itens: Elemento[]) {
  const porClasse = new Map<string, Elemento[]>();
  for (const e of itens) {
    if (!porClasse.has(e.classe)) porClasse.set(e.classe, []);
    porClasse.get(e.classe)!.push(e);
  }
  const lista: { nome: string; classe: string; servico: Servico }[] = [];
  for (const [classe, nome] of Object.entries(contagens)) {
    if (porClasse.has(classe))
      lista.push({ nome: nome + " · un.", classe, servico: "elemento" });
  }
  for (const [tipo, titulo, qto, cotas, un] of regras) {
    const classe = "Ifc" + tipo;
    const grupo = porClasse.get(classe);
    if (!grupo) continue;
    const fontes = new Map<Servico, { rotulo: string; n: number }>();
    for (const e of grupo) {
      const vistos = new Set<Servico>();
      for (const c of e.campos) {
        if (c.unidade !== un) continue;
        const padrao =
          c.conjunto === "Qto_" + tipo + "BaseQuantities" && c.nome === qto;
        if (!padrao && !(c.conjunto === "Cotas" && c.nome === cotas)) continue;
        const id = chaveCampo(c);
        if (!id || vistos.has(id)) continue;
        vistos.add(id);
        const fonte = fontes.get(id) ?? {
          rotulo: padrao ? qto : "Cotas",
          n: 0,
        };
        fonte.n++;
        fontes.set(id, fonte);
      }
    }
    for (const [servico, f] of fontes)
      lista.push({
        classe,
        servico,
        nome:
          titulo +
          " · " +
          un +
          " · " +
          f.rotulo +
          " (" +
          f.n +
          "/" +
          grupo.length +
          ")",
      });
  }
  return lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
