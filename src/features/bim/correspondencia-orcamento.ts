import type { Campo, Elemento } from "@/features/bim/quantitativos";

export { identificarElemento } from "@/features/bim/identificar-elemento";

export type ItemOrcamentoIfc = {
  id: string;
  item: string | null;
  codigo: string | null;
  descricao: string | null;
  unidade: string | null;
  quantidade: number;
  composicao_id: string | null;
  composicao?: string;
  unidadeComposicao?: string;
  componentes?: string[];
  grupo?: string | null;
};

export type SugestaoIfc = {
  elemento: Elemento;
  item: ItemOrcamentoIfc | null;
  motivo: string;
  quantidade: number | null;
  unidade: string | null;
  regra: "tomada" | "codigo" | "manual";
  bloqueado: boolean;
  formula?: string;
  opcoes?: ItemOrcamentoIfc[];
};

const GUID = /^[0-3][a-zA-Z0-9_$]{21}$/;
const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 12 });
const texto = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

export function unidadeOrcamento(unidade?: string | null) {
  const u = texto(unidade ?? "").replace(/\.$/, "");
  if (/^(?:un|und|unid|unidades?)$/.test(u)) return "UN";
  if (/^metros?(?: linear(?:es)?)?$/.test(u)) return "m";
  return u.replace(/^(mm|cm|m)\^?2$/, "$1²").replace(/^(mm|cm|m)\^?3$/, "$1³");
}

function conferirComposicao(item: ItemOrcamentoIfc) {
  if (!item.composicao_id) return "Falta vincular a composição do serviço.";
  if (
    item.unidadeComposicao !== undefined &&
    unidadeOrcamento(item.unidadeComposicao) !== unidadeOrcamento(item.unidade)
  )
    return "Confira a unidade da composição. Ela diverge da linha do orçamento.";
}

function pendente(
  elemento: Elemento,
  regra: SugestaoIfc["regra"],
  motivo: string,
  opcoes?: ItemOrcamentoIfc[],
): SugestaoIfc {
  return {
    elemento,
    regra,
    motivo,
    opcoes,
    item: null,
    quantidade: null,
    unidade: null,
    bloqueado: false,
  };
}

type Indice = Map<string, ItemOrcamentoIfc[]>;
function indexar(indice: Indice, chave: string, item: ItemOrcamentoIfc) {
  const lista = indice.get(chave);
  if (lista) lista.push(item);
  else indice.set(chave, [item]);
}

// A linha faturavel e o conjunto. As composicoes auxiliares atestam o escopo.
function chaveTomada(descricao: string) {
  const partes =
    /^tomada (baixa|media|alta) de embutir \(([12]) modulos?\),? 2p\+t (10|20)\s*a\b/.exec(
      texto(descricao),
    );
  return partes?.slice(1).join("-");
}

function sugerirTomada(
  e: Elemento,
  pontos: Campo[],
  indice: Indice,
  codigos: string[],
): SugestaoIfc {
  const revisar = (motivo: string, opcoes?: ItemOrcamentoIfc[]) =>
    pendente(e, "tomada", motivo, opcoes);
  const descricoes = e.campos.filter(
    (c) => c.conjunto === "Identificação_Elemento" && c.nome === "Descrição",
  );
  if (descricoes.length !== 1)
    return revisar("Confira a descrição da tomada no IFC.");
  const descricao = texto(String(descricoes[0].valor));
  const faixas = texto(e.nome).match(/\b(?:baixa|media|alta)\b/g);
  if (faixas?.length !== 1 || /no piso|no teto|2[,.]80?\s*m\b/.test(descricao))
    return revisar("Confira a instalação no piso, teto ou a faixa de altura.");

  const modulos = /^2 tomadas\b/.test(descricao)
    ? 2
    : /^tomada\b/.test(descricao)
      ? 1
      : 0;
  const quantidades = e.campos.filter(
    (c) => c.conjunto === pontos[0].conjunto && c.nome === "Quantidade",
  );
  if (
    !modulos ||
    pontos.length !== 1 ||
    quantidades.length !== 1 ||
    quantidades[0].valor !== modulos
  )
    return revisar(
      "Confira a quantidade de módulos e os grupos de ponto desta tomada.",
    );

  const componentes = e.campos.filter(
    (c) => /itens.associados/i.test(c.conjunto) && /tomada/i.test(c.nome),
  );
  const corrente = (s: string) => /2p\+t (10|20)\s*a\b/i.exec(s)?.[1];
  const amp = corrente(descricao);
  if (
    !amp ||
    componentes.length !== 1 ||
    !/\bembutido\b/i.test(componentes[0].nome) ||
    corrente(componentes[0].nome) !== amp ||
    (corrente(e.nome) && corrente(e.nome) !== amp)
  )
    return revisar("Verifique a corrente e o componente de embutir no IFC.");

  const chave = [faixas[0], modulos, amp].join("-");
  const opcoes = indice.get(chave) ?? [];
  if (!opcoes.length)
    return revisar(
      "Nenhuma linha em UN para essa altura, corrente e quantidade de módulos.",
    );
  if (codigos.length > 1) return revisar("Mais de um código informado no IFC.");
  if (
    codigos.length &&
    !opcoes.some((item) => codigos[0] === item.codigo?.trim().toUpperCase())
  )
    return revisar("O código informado no IFC diverge da linha de tomada.");
  if (opcoes.length > 1)
    return revisar(
      "Há mais de uma linha compatível. Confira o grupo do orçamento.",
      opcoes,
    );
  const item = opcoes[0];
  const pendencia = conferirComposicao(item);
  if (pendencia) return revisar(pendencia, opcoes);
  const auxiliares = (item.componentes ?? []).map(texto);
  const tomadas = auxiliares.filter((s) => /^tomada\b/.test(s));
  const principal = item.composicao && texto(item.composicao);
  if (
    !auxiliares.some((s) => /^suporte .*com placa\b/.test(s)) ||
    tomadas.length !== 1 ||
    !/\bsem suporte\b/.test(tomadas[0]) ||
    chaveTomada(tomadas[0]) !== chave ||
    (principal &&
      /^tomada\b/.test(principal) &&
      (chaveTomada(principal) !== chave || /\bsem suporte\b/.test(principal)))
  )
    return revisar(
      "Confira na composição a tomada e o suporte com placa.",
      opcoes,
    );

  const faixa = faixas[0] === "media" ? "média" : faixas[0];
  const modulo = modulos === 1 ? "1 módulo" : "2 módulos";
  return {
    elemento: e,
    item,
    regra: "tomada",
    bloqueado: false,
    unidade: "UN",
    quantidade: 1,
    motivo:
      "Tomada " +
      faixa +
      " de embutir, " +
      modulo +
      ", " +
      amp +
      " A, com suporte e placa.",
    formula: "1 conjunto de " + modulo + " × 1 UN = 1 UN",
  };
}

// "Codigo" isolado pode ser referencia de produto, etiqueta ou circuito.
function codigoExplicito(c: Campo) {
  if (!/^c/i.test(c.nome.trim())) return false;
  const nome = texto(c.nome).replace(/_/g, " ");
  return (
    /^codigo (?:d[aeo] )?(?:sinapi|composicao|orcamento|orcamentario|servico)$/.test(
      nome,
    ) ||
    (nome === "codigo" &&
      /^(?:pset_)?(?:orcamento|sinapi|composicao)$/.test(texto(c.conjunto)))
  );
}

function divisorConversao(origem: string, destino: string) {
  if (origem === destino) return 1;
  const a = /^(cm|mm)([²³]?)$/.exec(origem);
  if (!a || destino !== "m" + a[2]) return;
  const expoente = a[2] === "³" ? 3 : a[2] === "²" ? 2 : 1;
  return (a[1] === "cm" ? 100 : 1000) ** expoente;
}

function sugerirCodigo(
  e: Elemento,
  codigo: Campo,
  opcoes: ItemOrcamentoIfc[],
): SugestaoIfc {
  const revisar = (motivo: string) => pendente(e, "codigo", motivo, opcoes);
  if (opcoes.length !== 1)
    return revisar(
      opcoes.length
        ? "Código repetido no orçamento. Confira a linha."
        : "Código ausente no orçamento.",
    );
  const item = opcoes[0];
  const destino = unidadeOrcamento(item.unidade);
  if (!destino) return revisar("Linha sem unidade de orçamento.");

  const grupo = e.campos.filter((c) => c.conjunto === codigo.conjunto);
  const unidades = grupo.filter((c) =>
    /^(?:unidade|unidade de medida|unit)$/i.test(c.nome),
  );
  const declarada = unidadeOrcamento(String(unidades[0]?.valor ?? ""));
  // A propriedade do proprio servico prevalece sobre dimensoes de geometria.
  const medidas = grupo.filter((c) =>
    /^(?:quantidade|quantity)$/i.test(c.nome),
  );
  if (!medidas.length && destino !== "UN") {
    const nome =
      destino === "m"
        ? /^(?:comprimento|length)$/
        : destino === "m²"
          ? /^(?:area|netarea|netsidearea)$/
          : destino === "m³"
            ? /^(?:volume|netvolume)$/
            : undefined;
    if (nome)
      medidas.push(
        ...e.campos.filter((c) => nome.test(texto(c.nome)) && c.unidade),
      );
  }
  const medida = medidas[0];
  const origem = unidadeOrcamento(medida?.unidade) || declarada;
  const divisor = divisorConversao(origem, destino);
  if (
    medidas.length > 1 ||
    unidades.length > 1 ||
    (declarada && declarada !== origem) ||
    !divisor
  )
    return revisar("Confira a unidade e a origem da quantidade do serviço.");
  const bruto = medida ? medida.valor : destino === "UN" ? 1 : undefined;
  if (
    typeof bruto !== "number" ||
    !Number.isFinite(bruto) ||
    bruto <= 0 ||
    (destino === "UN" && !Number.isSafeInteger(bruto))
  )
    return revisar("Quantidade ausente ou inválida para o código informado.");

  const pendencia = conferirComposicao(item);
  if (pendencia) return revisar(pendencia);
  const quantidade = bruto / divisor;
  const fonte = medida
    ? medida.conjunto + "." + medida.nome
    : "Contagem por peça";
  return {
    elemento: e,
    item,
    regra: "codigo",
    bloqueado: false,
    unidade: destino,
    quantidade,
    motivo:
      "Código " +
      item.codigo +
      " informado em " +
      codigo.conjunto +
      "." +
      codigo.nome +
      ".",
    formula:
      fonte +
      " · " +
      numero.format(bruto) +
      " " +
      origem +
      " ÷ " +
      numero.format(divisor) +
      " = " +
      numero.format(quantidade) +
      " " +
      destino,
  };
}

// Usar apenas as linhas analiticas ativas da mesma obra e versao autorizada.
export function sugerirVinculos(
  itens: Elemento[],
  orcamento: ItemOrcamentoIfc[],
): SugestaoIfc[] {
  const porTomada: Indice = new Map();
  const porCodigo: Indice = new Map();
  for (const item of orcamento) {
    const codigo = item.codigo?.trim().toUpperCase();
    if (codigo) indexar(porCodigo, codigo, item);
    const descricao = texto(item.descricao ?? "");
    if (
      unidadeOrcamento(item.unidade) !== "UN" ||
      !/\bincluindo suporte e placa\b/.test(descricao)
    )
      continue;
    const chave = chaveTomada(descricao);
    if (chave) indexar(porTomada, chave, item);
  }
  const vistos = new Set<string>(),
    repetidos = new Set<string>();
  for (const { guid } of itens) {
    if (vistos.has(guid)) repetidos.add(guid);
    vistos.add(guid);
  }
  return itens.map((e) => {
    const pontos = e.campos.filter(
      (c) =>
        /^AltoQi_Builder-Ponto\d+$/.test(c.conjunto) &&
        c.nome === "Tipo de ponto" &&
        c.valor === "Tomada 2P+T",
    );
    if (e.colide || !GUID.test(e.guid) || repetidos.has(e.guid))
      return {
        ...pendente(
          e,
          pontos.length ? "tomada" : "manual",
          "GUID ausente, inválido ou duplicado nesta revisão.",
        ),
        bloqueado: true,
      };
    const codigos = e.campos.filter(codigoExplicito);
    const chaves = codigos.map((c) => String(c.valor).trim().toUpperCase());
    if (pontos.length) return sugerirTomada(e, pontos, porTomada, chaves);
    if (codigos.length > 1)
      return pendente(e, "codigo", "Mais de um código informado no IFC.");
    if (codigos.length)
      return sugerirCodigo(e, codigos[0], porCodigo.get(chaves[0]) ?? []);
    return pendente(
      e,
      "manual",
      "Sem regra de serviço ou código orçamentário explícito.",
    );
  });
}
