import { Vector3, Matrix4 } from "three";
import * as IFC from "web-ifc";

export type Campo = {
  conjunto: string;
  nome: string;
  valor: string | number;
  unidade?: string;
};
export type Elemento = {
  exp: number;
  eixos?: number[][];
  guid: string;
  nome: string;
  classe: string;
  local: string;
  ambiente?: string;
  origem?: string;
  nivel?: string;
  cota?: number;

  tipo: string;
  campos: Campo[];
  materiais: string[];
  colide: boolean;
  id?: number;
  caixas: Campo[];
  faces: number;
  area?: number;
  fonte?: string;
};
type Ref = { value: number };
type Linha = {
  expressID: number;
  Representation?: Ref;
  Representations?: Ref[];
  Items?: Ref[];
  Position?: Ref;
  Depth?: Ref;
  SweptArea?: Ref;
  Radius?: Ref;
  RepresentationIdentifier?: { value: string };
  Location?: Ref;
  Axis?: Ref;
  RefDirection?: Ref;
  Coordinates?: Ref[];
  DirectionRatios?: Ref[];
  ExtrudedDirection?: Ref;
  ObjectPlacement?: Ref;
  RelativePlacement?: Ref;
  PlacementRelTo?: Ref;
  Elevation?: { value: number };
  type: number;
  Name?: { value: string };
  LongName?: { value: string };
  GlobalId?: { value: string };
  Description?: { value: string };
  Tag?: { value: string };
  RelatedObjects?: Ref[];
  RelatedElements?: Ref[];
  RelatedOpeningElement?: Ref;
  RelatingOpeningElement?: Ref;
  RelatingBuildingElement?: Ref;
  RelatedBuildingElement?: Ref;
  RelatingObject?: Ref;
  RelatingStructure?: Ref;
  RelatingPropertyDefinition?: Ref;
  RelatingType?: Ref;
  RelatingMaterial?: Ref;
  HasPropertySets?: Ref[];
  HasProperties?: Ref[];
  Quantities?: Ref[];
  MaterialLayers?: Ref[];
  ForLayerSet?: Ref;
  Material?: Ref;
  UnitsInContext?: Ref;
  Units?: Ref[];
  Unit?: Ref;
  NominalValue?: { value: string | number; name: string };
  AreaValue?: { value: number; name: string };
  WeightValue?: { value: number; name: string };
  VolumeValue?: { value: number; name: string };
  LengthValue?: { value: number; name: string };
  NominalDiameter?: Ref;
  BarLength?: Ref;
  SteelGrade?: { value: string };
  CountValue?: { value: number; name: string };
  Prefix?: { value: string };
  UnitType?: { value: string };
};
// Em projetos sem Qto_PileBaseQuantities, a extrusao e uma evidencia
// geometrica. Nao confundir Depth com a profundidade de perfuracao.
export function medidasEstaca(
  representacao: number,
  ler: (id: number) => Linha,
  metros?: number,
): Campo[] {
  if (!metros || !Number.isFinite(metros) || metros <= 0) return [];
  const corpos = ler(representacao)
    ?.Representations?.map((r) => ler(r.value))
    .filter((r) => r?.RepresentationIdentifier?.value === "Body");
  if (corpos?.length !== 1 || corpos[0].Items?.length !== 1) return [];
  const solido = ler(corpos[0].Items[0].value);
  if (
    solido?.type !== IFC.IFCEXTRUDEDAREASOLID ||
    !solido.SweptArea ||
    !solido.Depth
  )
    return [];
  const perfil = ler(solido.SweptArea.value);
  if (perfil?.type !== IFC.IFCCIRCLEPROFILEDEF || !perfil.Radius) return [];
  const comprimento = solido.Depth.value * metros,
    diametro = perfil.Radius.value * 2 * metros;
  if (![comprimento, diametro].every((n) => n > 0 && Number.isFinite(n)))
    return [];
  const conjunto = "IfcPile · extrusão circular";
  return [
    {
      conjunto,
      nome: "Comprimento modelado",
      unidade: "m",
      valor: comprimento,
    },
    { conjunto, nome: "Diâmetro", unidade: "m", valor: diametro },
  ];
}
export function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[″"'”]/g, "")
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1x");
}
export function caixa42(c: Campo) {
  return (
    /itens.associados/.test(normalizar(c.conjunto)) &&
    /\bcaixa\b.*\b4x2\b/.test(normalizar(c.nome)) &&
    typeof c.valor === "number" &&
    Number.isInteger(c.valor) &&
    c.valor > 0
  );
}
export function reunirNiveis(itens: Elemento[]) {
  // Planos auxiliares proximos do piso nao representam o mesmo nivel.
  const especiais = /\b(calcada|baldrames?|forro|poco)\b/;
  const pisos = itens.filter((e) => {
    if (e.cota === undefined) return false;
    if (!especiais.test(normalizar(e.local.split(" / ").at(-1)!))) return true;
    e.nivel = e.cota.toLocaleString("pt-BR") + " m · " + e.local;
    return false;
  });
  const cotas = Array.from(
    new Set(pisos.flatMap((e) => (e.cota === undefined ? [] : [e.cota]))),
  ).sort((a, b) => a - b);
  const faixas: number[][] = [];
  for (const c of cotas) {
    const ultima = faixas.at(-1);
    if (ultima && c - ultima[0] <= 0.120001) ultima.push(c);
    else faixas.push([c]);
  }
  const fmt = (n: number) =>
    n.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    });
  for (const faixa of faixas) {
    const grupo = pisos.filter(
      (e) => e.cota !== undefined && faixa.includes(e.cota),
    );
    const nomes = Array.from(
      new Set(grupo.map((e) => e.local.split(" / ").at(-1)!)),
    );
    const titulo =
      fmt(faixa[0]) +
      (faixa.length > 1 ? " a " + fmt(faixa.at(-1)!) : "") +
      " m · " +
      nomes
        .filter(
          (v, i) =>
            nomes.findIndex((x) => normalizar(x) === normalizar(v)) === i,
        )
        .join(" / ");
    for (const e of grupo) e.nivel = titulo;
  }
}
export type MetadadosIfc = {
  schema: string;
  metros: number | null;
  niveis: number;
  crs: boolean;
  representados: number[];
};
export function lerModelo(
  api: IFC.IfcAPI,
  modelo: number,
  registrar?: (meta: MetadadosIfc) => void,
): Elemento[] {
  const cache = new Map<number, Linha>();
  function ler(n: number) {
    if (!cache.has(n)) cache.set(n, api.GetLine(modelo, n) as Linha);
    return cache.get(n)!;
  }
  function linhas(tipo: number, sub = false) {
    const v = api.GetLineIDsWithType(modelo, tipo, sub);
    return Array.from({ length: v.size() }, (_, i) => ler(v.get(i))).filter(
      Boolean,
    );
  }
  const pai = new Map<number, number>(),
    tipoDe = new Map<number, number>(),
    material = new Map<number, number>();
  const conjuntos = new Map<number, Set<number>>();
  for (const [rel, mapa] of [
    [IFC.IFCRELAGGREGATES, pai],
    [IFC.IFCRELNESTS, pai],
    [IFC.IFCRELVOIDSELEMENT, pai],
    [IFC.IFCRELFILLSELEMENT, pai],
    [IFC.IFCRELCONTAINEDINSPATIALSTRUCTURE, pai],
    [IFC.IFCRELDEFINESBYTYPE, tipoDe],
    [IFC.IFCRELASSOCIATESMATERIAL, material],
  ] as const) {
    for (const r of linhas(rel)) {
      const destino = (
        r.RelatingStructure ??
        r.RelatingObject ??
        r.RelatingMaterial ??
        r.RelatingType ??
        (r.RelatedOpeningElement
          ? r.RelatingBuildingElement
          : r.RelatingOpeningElement)
      )?.value;
      const filhos = r.RelatedElements ??
        r.RelatedObjects ?? [
          r.RelatedOpeningElement ?? r.RelatedBuildingElement,
        ];
      if (destino) for (const f of filhos) if (f) mapa.set(f.value, destino);
    }
  }
  for (const r of linhas(IFC.IFCRELDEFINESBYPROPERTIES)) {
    const def = r.RelatingPropertyDefinition?.value;
    if (!def) continue;
    for (const alvo of r.RelatedObjects ?? []) {
      if (!conjuntos.has(alvo.value)) conjuntos.set(alvo.value, new Set());
      conjuntos.get(alvo.value)!.add(def);
    }
  }
  const unidade = linhas(IFC.IFCPROJECT)[0]?.UnitsInContext;
  const unidades = unidade ? (ler(unidade.value)?.Units ?? []) : [];
  const prefixos: Record<string, number> = {
    MILLI: 0.001,
    CENTI: 0.01,
    DECI: 0.1,
    KILO: 1000,
  };
  function escala(tipo: string, nome: string, expoente: number, ref?: Ref) {
    const u = ref
      ? ler(ref.value)
      : unidades
          .map((r) => ler(r.value))
          .find((l) => l?.UnitType?.value === tipo);
    if (u?.Name?.value !== nome) return undefined;
    const fator = u.Prefix ? prefixos[u.Prefix.value] : 1;
    return fator ? fator ** expoente : undefined;
  }
  const propriedades = new Map<number, Campo[]>();
  function campos(def: number) {
    if (propriedades.has(def)) return propriedades.get(def)!;
    const s = ler(def);
    const itens: Campo[] = [];
    for (const ref of s?.HasProperties ?? s?.Quantities ?? []) {
      const p = ler(ref.value);
      if (!p?.Name?.value) continue;
      const valor =
        p.NominalValue ??
        p.AreaValue ??
        p.LengthValue ??
        p.VolumeValue ??
        p.WeightValue ??
        p.CountValue;
      if (valor?.value == null) continue;
      const campo: Campo = {
        conjunto: s.Name?.value ?? "Propriedades",
        nome: p.Name.value,
        valor:
          typeof valor.value === "number" ? valor.value : String(valor.value),
      };
      if (typeof campo.valor === "number") {
        const medida =
          valor.name === "IFCAREAMEASURE"
            ? escala("AREAUNIT", "SQUARE_METRE", 2, p.Unit)
            : valor.name === "IFCLENGTHMEASURE"
              ? escala("LENGTHUNIT", "METRE", 1, p.Unit)
              : valor.name === "IFCVOLUMEMEASURE"
                ? escala("VOLUMEUNIT", "CUBIC_METRE", 3, p.Unit)
                : undefined;
        if (valor.name === "IFCMASSMEASURE" || p.WeightValue) {
          const gramas = escala("MASSUNIT", "GRAM", 1, p.Unit);
          if (gramas) {
            campo.valor *= gramas / 1000;
            campo.unidade = "kg";
          }
        }
        if (valor.name === "IFCCOUNTMEASURE" || p.CountValue)
          campo.unidade = "un.";
        if (medida) {
          campo.valor *= medida;
          campo.unidade =
            valor.name === "IFCAREAMEASURE"
              ? "m²"
              : valor.name === "IFCVOLUMEMEASURE"
                ? "m³"
                : "m";
        }
      }
      itens.push(campo);
    }
    propriedades.set(def, itens);
    return itens;
  }
  const elementos = linhas(IFC.IFCELEMENT, true);
  const repetidos = new Set<string>(),
    vistos = new Set<string>();
  for (const l of elementos) {
    const g = l.GlobalId?.value ?? "";
    if (vistos.has(g)) repetidos.add(g);
    vistos.add(g);
  }
  const nomes = new Map(
    api.GetAllTypesOfModel(modelo).map((t) => [t.typeID, t.typeName]),
  );
  const metros = escala("LENGTHUNIT", "METRE", 1);
  registrar?.({
    schema: api.GetModelSchema(modelo),
    metros: metros ?? null,
    niveis: linhas(IFC.IFCBUILDINGSTOREY).length,
    crs: Array.from(nomes.values()).some(
      (n) => n.toUpperCase() === "IFCPROJECTEDCRS",
    ),
    representados: elementos
      .filter((l) => l.Representation)
      .map((l) => l.expressID),
  });
  // Eixos relativos. A origem final vem da caixa em coordenadas do visualizador.
  function eixos(l: Linha) {
    if (!metros || !l.Representation) return;
    function vetor(ref?: Ref) {
      if (!ref) return;
      const v = ler(ref.value);
      const coords = v?.DirectionRatios ?? v?.Coordinates;
      if (coords?.length !== 3) return;
      return new Vector3(...coords.map((c) => c.value));
    }
    function base(p?: Linha) {
      const z = (vetor(p?.Axis) ?? new Vector3(0, 0, 1)).normalize();
      const x = vetor(p?.RefDirection) ?? new Vector3(1, 0, 0);
      const y = new Vector3().crossVectors(z, x).normalize();
      return new Matrix4().makeBasis(x.crossVectors(y, z), y, z);
    }
    const giro = new Matrix4();
    let pos = l.ObjectPlacement;
    for (let i = 0; pos && i < 24; i++) {
      const p = ler(pos.value);
      if (p?.RelativePlacement)
        giro.premultiply(base(ler(p.RelativePlacement.value)));
      pos = p?.PlacementRelTo;
    }
    giro.premultiply(new Matrix4().makeRotationX(-Math.PI / 2));
    const saida: number[][] = [];
    for (const r of ler(l.Representation.value)?.Representations ?? []) {
      for (const ref of ler(r.value)?.Items ?? []) {
        const s = ler(ref.value);
        if (
          s?.type !== IFC.IFCEXTRUDEDAREASOLID ||
          !s.Depth?.value ||
          !s.Position
        )
          continue;
        const p = ler(s.Position.value),
          a = vetor(p?.Location),
          dir = vetor(s.ExtrudedDirection);
        if (!a || !dir) continue;
        const b = a
          .clone()
          .addScaledVector(dir.transformDirection(base(p)), s.Depth.value);
        const par = [
          ...a.applyMatrix4(giro).multiplyScalar(metros).toArray(),
          ...b.applyMatrix4(giro).multiplyScalar(metros).toArray(),
        ];
        if (par.every(Number.isFinite)) saida.push(par);
      }
    }
    return saida.length ? saida : undefined;
  }
  const origens = linhas(IFC.IFCSITE);
  const itens: Elemento[] = elementos.map((l) => {
    const exp = l.expressID,
      guid = l.GlobalId?.value ?? "";
    let atual = pai.get(exp);
    const locais: string[] = [];
    let origem: string | undefined,
      ambiente: string | undefined,
      cota: number | undefined,
      edificio: string | undefined;
    for (let i = 0; atual && i < 32; i++) {
      const o = ler(atual);
      if (o?.type === IFC.IFCSPACE && !ambiente) {
        const sala = o.Name?.value?.trim(),
          descricao = o.LongName?.value?.trim();
        ambiente =
          sala && descricao && sala !== descricao
            ? sala + " · " + descricao
            : sala || descricao;
      }
      if (
        o &&
        [IFC.IFCBUILDINGSTOREY, IFC.IFCBUILDING].includes(o.type) &&
        o.Name?.value
      )
        locais.unshift(o.Name.value);
      if (o?.type === IFC.IFCSITE) {
        const nome = o.Name?.value?.trim();
        origem =
          nome &&
          origens.filter((s) => s.Name?.value?.trim() === nome).length === 1
            ? nome
            : (nome || "IfcSite") + " #" + atual;
      }
      if (o?.type === IFC.IFCBUILDING)
        edificio = o.Name?.value?.trim() || "Edifício #" + atual;
      if (
        o?.type === IFC.IFCBUILDINGSTOREY &&
        metros &&
        typeof o.Elevation?.value === "number" &&
        Number.isFinite(o.Elevation.value)
      )
        cota = Math.round(o.Elevation.value * metros * 1000) / 1000 || 0;
      atual = pai.get(atual);
    }
    const t = tipoDe.get(exp);
    const defs = new Set(conjuntos.get(exp));
    if (t) for (const d of ler(t)?.HasPropertySets ?? []) defs.add(d.value);
    const dados = Array.from(defs).flatMap(campos);
    if (l.type === IFC.IFCPILE && l.Representation)
      dados.push(...medidasEstaca(l.Representation.value, ler, metros));
    if (l.type === IFC.IFCREINFORCINGBAR) {
      const conjunto = "IfcReinforcingBar";
      for (const [nome, v] of [
        ["Diâmetro nominal", l.NominalDiameter],
        ["Comprimento", l.BarLength],
      ] as const) {
        if (metros && v && Number.isFinite(v.value) && v.value > 0)
          dados.push({ conjunto, nome, valor: v.value * metros, unidade: "m" });
      }
      if (l.SteelGrade?.value)
        dados.push({ conjunto, nome: "Aço", valor: l.SteelGrade.value });
    }
    for (const [nome, valor] of [
      ["Nome IFC", l.Name?.value],
      ["Descrição IFC", l.Description?.value],
      ["Etiqueta", l.Tag?.value],
    ] as const)
      if (valor) dados.push({ nome, valor, conjunto: "Identificação" });
    const mat = material.get(exp) ?? (t ? material.get(t) : undefined);
    const uso = mat ? ler(mat) : null;
    const conjunto = uso?.ForLayerSet ? ler(uso.ForLayerSet.value) : uso;
    const materiais = (conjunto?.MaterialLayers ?? [])
      .map((r) => ler(r.value))
      .map((c) =>
        c?.Material ? ler(c.Material.value)?.Name?.value : undefined,
      )
      .filter((v): v is string => !!v);
    if (
      !materiais.length &&
      conjunto?.type === IFC.IFCMATERIAL &&
      conjunto.Name?.value
    )
      materiais.push(conjunto.Name.value);
    const classe = nomes.get(l.type) ?? "IfcElement";
    const faces =
      /^IfcWall/.test(classe) && conjunto?.MaterialLayers
        ? materiais.filter((m) => /reboco/i.test(m)).length
        : 0;
    const fonte =
      dados.find(
        (c) =>
          c.nome === "NetSideArea" &&
          c.conjunto === "Qto_WallBaseQuantities" &&
          c.unidade === "m²",
      ) ??
      dados.find(
        (c) =>
          c.nome === "Área" && c.conjunto === "Cotas" && c.unidade === "m²",
      );
    const area =
      typeof fonte?.valor === "number" && fonte.valor >= 0
        ? fonte.valor
        : undefined;
    const caixas = dados.filter(caixa42);
    const obter = (chave: string) =>
      String(dados.find((c) => c.nome === chave)?.valor ?? "");
    const tipo =
      obter("Família e tipo") ||
      obter("Reference") ||
      obter("Tipo") ||
      (t ? ler(t)?.Name?.value : "") ||
      classe;
    const nome =
      obter("Nome") || l.Name?.value?.trim() || obter("Descrição") || tipo;
    return {
      exp,
      eixos: classe === "IfcCableCarrierSegment" ? eixos(l) : undefined,
      guid,
      nome,
      classe,
      origem: origem ?? edificio ?? "Sem origem identificada",
      cota,
      local: locais.join(" / ") || "Sem pavimento",
      ambiente,
      tipo,
      campos: dados,
      materiais,
      caixas,
      faces,
      area,
      fonte: fonte?.conjunto,
      colide: !guid || repetidos.has(guid),
    };
  });
  reunirNiveis(itens);
  return itens;
}
