// Leitura assistida do XML NF-e 4.00. Nao valida assinatura, autorizacao ou situacao fiscal.
const ns = "http://www.portalfiscal.inf.br/nfe";
const invalida = () =>
  new Error("Confira a estrutura do XML da NF-e 4.00, modelo 55.");
function filhos(el: Element, nome: string) {
  return Array.from(el.children).filter(
    (e) => e.namespaceURI === ns && e.localName === nome,
  );
}
function unico(el: Element, nome: string) {
  const nos = filhos(el, nome);
  if (nos.length !== 1) throw invalida();
  return nos[0];
}
function campo(el: Element, nome: string, opcional = false) {
  if (opcional && !filhos(el, nome).length) return "";
  const no = unico(el, nome);
  const texto = no.textContent?.trim();
  if (no.children.length || !texto || texto.length > 300) throw invalida();
  return texto;
}
function numero(el: Element, nome: string, casas = 2, opcional = false) {
  const valor = campo(el, nome, opcional);
  if (!valor && opcional) return 0;
  if (
    !/^\d{1,13}(\.\d+)?$/.test(valor) ||
    (valor.split(".")[1]?.length ?? 0) > casas
  )
    throw invalida();
  return Number(valor);
}
const centavos = (v: number) => Math.round(v * 100);
export function lerNfe(xml: string) {
  if (!xml || xml.length > 5 * 1024 ** 2 || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw invalida();
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const raiz = doc.documentElement;
  if (
    raiz.namespaceURI !== ns ||
    !["nfeProc", "NFe"].includes(raiz.localName) ||
    doc.querySelector("parsererror")
  )
    throw invalida();
  const proc = raiz.localName === "nfeProc";
  const inf = unico(proc ? unico(raiz, "NFe") : raiz, "infNFe");
  const id = inf.getAttribute("Id") ?? "";
  if (inf.getAttribute("versao") !== "4.00" || !/^NFe\d{44}$/.test(id))
    throw invalida();
  const chave = id.slice(3);
  const ide = unico(inf, "ide"),
    emit = unico(inf, "emit");
  const cnpj = campo(emit, "CNPJ"),
    serie = campo(ide, "serie"),
    numeroNota = campo(ide, "nNF");
  const data = campo(ide, "dhEmi").slice(0, 10);
  if (
    campo(ide, "mod") !== "55" ||
    !/^\d{4}-\d\d-\d\d$/.test(data) ||
    chave.slice(6, 20) !== cnpj ||
    chave.slice(20, 34) !==
      "55" + serie.padStart(3, "0") + numeroNota.padStart(9, "0")
  )
    throw invalida();
  const fornecedor = campo(emit, "xNome");
  const itens = filhos(inf, "det");
  if (!itens.length || itens.length > 990) throw invalida();
  const vistos = new Set<number>();
  const produtos = itens.map((det) => {
    const n = Number(det.getAttribute("nItem"));
    if (!Number.isInteger(n) || n < 1 || n > 990 || vistos.has(n))
      throw invalida();
    vistos.add(n);
    const p = unico(det, "prod");
    const quantidade = numero(p, "qCom", 4),
      unitario = numero(p, "vUnCom", 10),
      total = numero(p, "vProd");
    if (quantidade <= 0 || quantidade > 1e9 || unitario > 1e9) throw invalida();
    const ean = campo(p, "cEAN", true);
    const gtin = /^(?:\d{8}|\d{12,14})$/.test(ean) ? ean : undefined;
    const diverge = centavos(quantidade * unitario) !== centavos(total);
    const precisao = Number(unitario.toFixed(4)) !== unitario;
    return {
      n,
      quantidade,
      unitario,
      total,
      gtin,
      codigo: campo(p, "cProd"),
      descricao: campo(p, "xProd"),
      unidade: campo(p, "uCom"),
      ncm: campo(p, "NCM"),
      cfop: campo(p, "CFOP"),
      ajuste:
        ["vDesc", "vFrete", "vSeg", "vOutro"].some(
          (k) => numero(p, k, 2, true) > 0,
        ) || campo(p, "indTot") !== "1",
      bloqueio: diverge
        ? "Quantidade e preço não fecham com o total."
        : precisao
          ? "O preço exige mais de quatro casas decimais."
          : "",
    };
  });
  const totais = unico(unico(inf, "total"), "ICMSTot");
  const valor = numero(totais, "vNF"),
    bruto = numero(totais, "vProd");
  const alertas: string[] = [];
  if (!proc) alertas.push("XML sem protocolo.");
  else {
    const prot = unico(unico(raiz, "protNFe"), "infProt");
    if (
      campo(prot, "chNFe") !== chave ||
      !["100", "150"].includes(campo(prot, "cStat"))
    )
      alertas.push("Confira a chave e o protocolo.");
  }
  if (
    campo(ide, "tpAmb") !== "1" ||
    campo(ide, "finNFe") !== "1" ||
    campo(ide, "tpNF") !== "1"
  )
    alertas.push("Confira ambiente, operação e finalidade da nota.");
  if (produtos.reduce((n, p) => n + centavos(p.total), 0) !== centavos(bruto))
    alertas.push("A soma das linhas diverge dos produtos.");
  if (
    valor !== bruto ||
    produtos.some((p) => p.ajuste) ||
    ["vDesc", "vFrete", "vSeg", "vOutro"].some(
      (k) => numero(totais, k, 2, true) > 0,
    )
  )
    alertas.push(
      "Confira descontos, frete, encargos e rateios antes do lançamento manual.",
    );
  return {
    fornecedor,
    cnpj,
    chave,
    data,
    numeroNota,
    serie,
    valor,
    bruto,
    produtos,
    alertas,
  };
}
export type Nota = ReturnType<typeof lerNfe> & { hash: string };
export type Produto = Nota["produtos"][number];
type Material = { codigo: string | null; nome: string; unidade: string };
const normal = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
export function unidade(u: string) {
  const s = normal(u);
  return ["UN", "UND", "UNID", "UNIDADE"].includes(s) ? "UN" : s;
}
const palavras = (s: string) =>
  normal(s).match(/[A-Z]+|\d+(?:[.,]\d+)?/g) ?? [];
export function termoSugerido(p: Produto) {
  return (
    p.descricao
      .split(/\s+/)
      .find((t) => /[a-z]{3}/i.test(t))
      ?.slice(0, 100) || p.codigo.slice(0, 100)
  );
}
export function classificar(p: Produto, m: Material) {
  const a = palavras(p.descricao),
    b = new Set(palavras(m.nome));
  const comuns = [...new Set(a.filter((t) => t.length > 2 && b.has(t)))];
  const numeros = (s: string) =>
    palavras(s)
      .filter((t) => /^\d/.test(t))
      .map((t) => Number(t.replace(",", ".")))
      .sort()
      .join("|");
  const dimensao = numeros(m.nome) !== numeros(p.descricao);
  const mesmaUnidade = unidade(p.unidade) === unidade(m.unidade);
  const igual = normal(p.descricao) === normal(m.nome);
  return {
    mesmaUnidade,
    dimensao,
    pontos:
      (mesmaUnidade ? 1000 : 0) +
      (igual ? 500 : 0) +
      (dimensao ? 0 : 100) +
      comuns.length,
    motivo: igual
      ? "Descrição igual"
      : comuns.length
        ? "Em comum · " + comuns.slice(0, 3).join(", ")
        : "Confira a composição",
  };
}
