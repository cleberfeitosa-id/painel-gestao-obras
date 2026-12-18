import {
  type CatalogoIfc,
  type FonteMemorial,
  type GrupoMemorial,
  equacao,
  numero,
  moeda,
  referenciaLinha,
  VERSAO_REGRA,
} from "@/features/bim/memorial-orcamento";
import { unidadeOrcamento } from "@/features/bim/correspondencia-orcamento";
import { situacaoVinculo } from "@/features/bim/avanco-ifc";

type Valor = string | number | undefined | null;
function campo(valor: Valor) {
  const s =
    typeof valor === "number"
      ? String(valor).replace(".", ",")
      : (valor ?? "")
          .replace(/\s+/g, " ")
          .trim()
          .replace(/^(?=[=+\-@])/, "'");
  return '"' + s.replace(/"/g, '""') + '"';
}

export function csvMemorial(
  f: FonteMemorial,
  cat: CatalogoIfc,
  grupos: GrupoMemorial[],
) {
  const linhas: Valor[][] = [
    [
      "Obra",
      "Modelo",
      "Revisão IFC (SHA-256)",
      "Recorte",
      "Serviço IFC",
      "Orçamento",
      "Versão",
      "Revisão do catálogo",
      "Regra",
      "Situação",
      "Item",
      "Código",
      "Grupo",
      "Descrição",
      "Composição",
      "Versão da composição",
      "Peça",
      "Local",
      "Características",
      "Referência",
      "GUID",
      "Método",
      "Fórmula",
      "Parcela incluída",
      "Unidade",
      "Motivo",
      "Identificador da linha",
      "Identificador da composição",
      "Responsável",
      "Pavimento",
      "Ambiente",
      "Tarefa",
      "Situação da tarefa",
      "Avanço projetado",
      "Subtotal projetado no ambiente",
      "ID da tarefa",
      "Versão da decisão",
      "Cálculo do subtotal",
      "Quantidade orçada",
      "Subtotal conferido",
      "Subtotal da prévia",
    ],
  ];
  const financeiro = cat.linhas.some((l) => l.preco !== null);
  if (financeiro)
    linhas[0].push(
      "Preço unitário",
      "Valor de referência da parcela",
      "Valor projetado da parcela",
    );
  const orcados = new Set<string>();
  for (const g of grupos)
    for (const [posicao, p] of g.parcelas.entries()) {
      const i = g.linha,
        id = p.identidade;
      const linha = [
        f.obra.nome,
        f.modelo,
        f.sha,
        f.recorte,
        f.servico,
        cat.atual.nome,
        cat.atual.versao,
        cat.revisao,
        VERSAO_REGRA,
        p.situacao,
        i?.item,
        i?.codigo,
        i?.grupo,
        i?.descricao,
        i?.composicao,
        i?.composicao_versao ?? i?.atualizacaoComposicao,
        id.titulo,
        id.local,
        id.detalhe,
        id.referencia,
        p.elemento.guid,
        p.situacao === "Conferido" && i?.id !== p.item?.id ? "manual" : p.regra,
        p.calculo?.formula,
        p.parcela,
        p.calculo?.unidade,
        p.justificativa,
        i?.id,
        i?.composicao_id,
        p.vinculo
          ? (p.vinculo.autor ?? p.vinculo.autor_id)
          : cat.responsavel || cat.usuario,
        p.pavimento,
        p.ambiente,
        p.vinculo?.tarefa,
        p.vinculo ? situacaoVinculo(p.vinculo) : "",
        p.avanco,
        i && !posicao ? g.avanco : null,
        p.vinculo?.tarefa_id,
        p.vinculo?.sequencia,
        // Uma unica vez por linha para nao duplicar ao somar as colunas.
        i && !posicao ? equacao(g) : null,
        i && !posicao && !orcados.has(i.id) ? i.quantidade : null,
        i && !posicao ? g.conferido : null,
        i && !posicao ? g.total : null,
      ];
      if (i) orcados.add(i.id);
      if (financeiro)
        linha.push(
          i?.preco,
          i?.preco == null ? null : p.parcela * i.preco,
          i?.preco == null ? null : p.avanco * i.preco,
        );
      linhas.push(linha);
    }
  return csvLinhas(linhas);
}

export function csvLinhas(linhas: Valor[][]) {
  return "\uFEFF" + linhas.map((l) => l.map(campo).join(";")).join("\r\n");
}

export function baixarMemorial(
  f: FonteMemorial,
  cat: CatalogoIfc,
  grupos: GrupoMemorial[],
) {
  baixarCsv(
    csvMemorial(f, cat, grupos),
    "memorial-ifc-" + f.sha.slice(0, 10) + "-v" + cat.atual.versao + ".csv",
  );
}

export function baixarCsv(csv: string, nome: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function comparacao(g: GrupoMemorial) {
  if (!g.linha) return "";
  const un = unidadeOrcamento(g.linha.unidade);
  const diferenca = g.linha.quantidade - g.totalServico;
  return (
    "Conferido " +
    numero(g.conferido) +
    " " +
    un +
    (g.local
      ? " · Serviço no filtro " + numero(g.totalServico) + " " + un
      : "") +
    " · Orçado na obra " +
    numero(g.linha.quantidade) +
    " " +
    un +
    (diferenca < -1e-9 ? " · Excede em " : " · Diferença ") +
    numero(Math.abs(diferenca)) +
    " " +
    un
  );
}
export function valorReferencia(g: GrupoMemorial) {
  const preco = g.linha?.preco;
  return preco == null
    ? ""
    : numero(g.total) +
        " × " +
        preco.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
          maximumFractionDigits: 12,
        }) +
        " = " +
        moeda(preco * g.total);
}
export function textoAvanco(g: GrupoMemorial) {
  if (!g.linha || !g.parcelas.some((p) => p.vinculo?.tarefa_id)) return "";
  return (
    "Avanço projetado · " +
    numero(g.avanco) +
    " " +
    unidadeOrcamento(g.linha.unidade) +
    (g.linha.preco === null ? "" : " · " + moeda(g.avanco * g.linha.preco))
  );
}

// Construir somente a pedido, sem montar o inventario inteiro no visualizador.
// textContent tambem preserva nomes de arquivos e campos externos como texto.
export function imprimirMemorial(
  f: FonteMemorial,
  cat: CatalogoIfc,
  grupos: GrupoMemorial[],
) {
  const janela = window.open("", "_blank");
  if (!janela) return false;
  janela.opener = null;
  const doc = janela.document;
  function adicionar(tag: string, texto: string, pai: HTMLElement = doc.body) {
    const el = doc.createElement(tag);
    el.textContent = texto;
    pai.appendChild(el);
    return el;
  }
  doc.title = "Memorial de cálculo · " + f.obra.nome;
  adicionar(
    "style",
    "@page{size:A4;margin:14mm}body{font:10pt/1.4 sans-serif;color:#173441;max-width:190mm;margin:auto;overflow-wrap:anywhere}h1,h2{color:#085d54}h2{margin-top:2em;font-size:13pt}article,section{break-inside:avoid}article{padding:7pt 0;border-top:1px solid #ccd6da}small{font-size:8pt;color:#496173}p{margin:4pt 0}",
    doc.head,
  );
  adicionar("h1", "Memorial de cálculo · " + f.obra.nome);
  adicionar("p", f.modelo + " · " + f.recorte + " · " + f.servico);
  adicionar(
    "p",
    cat.atual.nome +
      " · v" +
      cat.atual.versao +
      " · " +
      new Date().toLocaleString("pt-BR"),
  );
  adicionar(
    "small",
    "IFC " +
      f.sha +
      " · Catálogo " +
      cat.revisao +
      " · Regra " +
      VERSAO_REGRA +
      " · Usuário " +
      (cat.responsavel || cat.usuario),
  );
  adicionar(
    "p",
    "A prévia inclui sugestões e conferidos. O avanço considera tarefas concluídas sem reprovação e não certifica produção. O orçamento é integral da obra, sem rateio por ambiente.",
  );
  let local = "";
  for (const g of grupos) {
    if (g.local !== local) {
      local = g.local;
      adicionar("h2", local);
    }
    const i = g.linha;
    const bloco = adicionar("section", "");
    adicionar(
      "h2",
      i
        ? referenciaLinha(i) + " · " + i.descricao
        : g.parcelas[0].justificativa,
      bloco,
    );
    if (i) {
      adicionar(
        "p",
        "Composição · " +
          i.composicao +
          " · " +
          (i.composicao_versao ?? i.atualizacaoComposicao ?? ""),
        bloco,
      );
      adicionar("strong", equacao(g), bloco);
      adicionar("p", comparacao(g), bloco);
      if (textoAvanco(g)) adicionar("strong", textoAvanco(g), bloco);
      if (valorReferencia(g))
        adicionar("p", "Referência · " + valorReferencia(g), bloco);
    }
    for (const p of g.parcelas) {
      const id = p.identidade,
        item = adicionar("article", "");
      adicionar(
        "strong",
        p.situacao + " · " + id.titulo + " · " + id.referencia,
        item,
      );
      adicionar(
        "div",
        [id.local, id.detalhe].filter(Boolean).join(" · "),
        item,
      );
      adicionar("div", p.justificativa, item);
      if (p.vinculo)
        adicionar(
          "div",
          [
            p.vinculo.tarefa,
            situacaoVinculo(p.vinculo),
            "Avanço " + numero(p.avanco) + " " + p.vinculo.unidade,
            p.vinculo.autor,
            "Revisão " + p.vinculo.sequencia,
          ]
            .filter(Boolean)
            .join(" · "),
          item,
        );
      adicionar("div", p.parcela ? p.calculo!.formula : "Fora da soma", item);
      adicionar("small", "GUID " + p.elemento.guid, item);
    }
  }
  janela.focus();
  janela.print();
  return true;
}
