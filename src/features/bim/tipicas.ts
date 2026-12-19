import { chaveCampo, type Servico } from "@/features/bim/execucao";
import type { Elemento } from "@/features/bim/quantitativos";

const contagens: Record<string, string> = {
  IfcReinforcingBar: "Quantas barras de armadura por bitola e aço?",
  IfcReinforcingMesh: "Quantas telas de armadura por tipo?",
  IfcPipeFitting: "Quantas conexões por tipo?",
  IfcPipeSegment: "Quantos trechos de tubulação por tipo?",
  IfcTank: "Quantos reservatórios por modelo?",
  IfcPump: "Quantas bombas instalar?",
  IfcAirTerminal: "Quantas grelhas e difusores?",
  IfcDuctFitting: "Quantas conexões de duto?",
  IfcFan: "Quantos ventiladores?",
  IfcStairFlight: "Quantos lances de escada?",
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
  ["Wall", "Volume de paredes", "NetVolume", "Volume", "m³"],
  ["ReinforcingBar", "Comprimento de armaduras", "Length", "Comprimento", "m"],
  ["Roof", "Área de cobertura", "NetArea", "Área", "m²"],
  ["Covering", "Volume de revestimentos", "NetVolume", "Volume", "m³"],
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
  ["Pile", "Comprimento de estacas", "Length", "Comprimento", "m"],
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
        const conectores =
          tipo === "PipeSegment" &&
          c.conjunto === "UFCA_MedidasGeometricas" &&
          c.nome === "Comprimento entre conectores";
        const extrusao =
          tipo === "Pile" &&
          qto === "Length" &&
          c.conjunto === "IfcPile · extrusão circular" &&
          c.nome === "Comprimento modelado";
        if (
          !padrao &&
          !extrusao &&
          !conectores &&
          !(c.conjunto === "Cotas" && c.nome === cotas)
        )
          continue;
        const id = chaveCampo(c);
        if (!id || vistos.has(id)) continue;
        vistos.add(id);
        const fonte = fontes.get(id) ?? {
          rotulo: padrao
            ? qto
            : conectores
              ? "estimativa entre conectores, não comprimento de corte"
              : extrusao
                ? "extrusão modelada, não perfuração"
                : "Cotas",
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
  if (itens.some((e) => e.caixas.length))
    lista.push({
      classe: "",
      servico: "caixa42",
      nome: "Quantas caixinhas 4×2 estão previstas?",
    });
  if (itens.some((e) => /^IfcWall/.test(e.classe) && e.faces))
    lista.push({
      classe: "",
      servico: "reboco",
      nome: "Quanto reboco, areia e cimento por camada? · m²",
    });
  const barra = itens.find(
    (e) =>
      e.classe === "IfcReinforcingBar" &&
      e.campos.some((c) => c.conjunto === e.classe && c.nome === "Comprimento"),
  );
  const comprimento = barra?.campos.find(
    (c) => c.conjunto === barra.classe && c.nome === "Comprimento",
  );
  if (comprimento && chaveCampo(comprimento))
    lista.push({
      classe: "IfcReinforcingBar",
      servico: chaveCampo(comprimento)!,
      nome: "Quantos metros de barras por bitola? · comprimento nativo",
    });
  return lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function grupoArmadura(e: Elemento) {
  const diametros = new Set<number>();
  for (const c of e.campos) {
    if (
      !/^(NominalDiameter|Diâmetro nominal|Diâmetro|Bitola)$/i.test(c.nome) ||
      typeof c.valor !== "number" ||
      !Number.isFinite(c.valor) ||
      c.valor <= 0
    )
      continue;
    const mm =
      c.unidade === "m"
        ? c.valor * 1000
        : c.unidade === "mm"
          ? c.valor
          : undefined;
    if (mm) diametros.add(Number(mm.toFixed(4)));
  }
  const tipo =
    e.campos.find((c) => /^(Aço|SteelGrade|Classe do aço)$/i.test(c.nome))
      ?.valor || e.tipo;
  const bitola =
    diametros.size === 1
      ? "Ø " + [...diametros][0].toLocaleString("pt-BR") + " mm"
      : diametros.size
        ? "Bitolas divergentes"
        : "Bitola não informada";
  return bitola + " · " + tipo;
}

// Consumos por m³ de mistura pronta, sem adotar um traco padrao.
export function insumos(volume: number, areia: number, cimento: number) {
  if (![volume, areia, cimento].every((n) => Number.isFinite(n) && n > 0))
    return;
  const m3 = volume * areia,
    kg = volume * cimento;
  if (Number.isFinite(m3) && Number.isFinite(kg)) return { m3, kg };
}
