"use client";

import { useState } from "react";
import { FileSearch } from "lucide-react";
import { Botao } from "@/components/ui";
import { formatarMoeda } from "@/lib/utils";
import {
  compararMateriaisDanfe,
  type ComparacaoDanfe,
} from "@/app/(protegido)/obras/[id]/compras/acoes";
import { unidade } from "@/components/compras/nota-fiscal";
import {
  agruparDanfe,
  dimensoesCompativeis,
  conferirDanfe,
  destinoEntrega,
  obraDaEntrega,
  type Danfe,
  type ProdutoDanfe,
  type TextoDanfe,
} from "@/components/compras/danfe";

async function lerArquivo(f: File) {
  if (f.size > 5 * 1024 ** 2) throw Error();
  const { pdfjs } = await import("@/components/plantas/pdfjs");
  const tarefa = pdfjs.getDocument({
    data: await f.arrayBuffer(),
    isEvalSupported: false,
    stopAtErrors: true,
  });
  try {
    const doc = await tarefa.promise;
    if (doc.numPages > 30) throw Error();
    const paginas: TextoDanfe[][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pagina = await doc.getPage(i);
      const { items } = await pagina.getTextContent();
      paginas.push(
        items.flatMap((t) =>
          "str" in t && t.str.trim()
            ? [{ x: t.transform[4], y: t.transform[5], str: t.str.trim() }]
            : [],
        ),
      );
      pagina.cleanup();
    }
    return conferirDanfe(paginas);
  } finally {
    await tarefa.destroy();
  }
}

function compararTermo(descricao: string) {
  if (/^CX LUZ OCTOG/.test(descricao)) return "CAIXA OCTOGONAL";
  if (/^CX LUZ /.test(descricao)) return "CAIXA DE PASSAGEM";
  return descricao.match(/[A-ZÀ-Ú]{3,}/i)?.[0] ?? "";
}
function Comparar({
  obraId,
  produto,
}: {
  obraId: string;
  produto: ProdutoDanfe;
}) {
  const [termo, editar] = useState(() => compararTermo(produto.descricao));
  const [carregando, buscar] = useState(false);
  const [erro, avisar] = useState("");
  const [lista, exibir] = useState<ComparacaoDanfe[]>();
  async function consultar() {
    if (!termo.trim() || carregando) return;
    buscar(true);
    avisar("");
    exibir(undefined);
    try {
      const resp = await compararMateriaisDanfe(obraId, termo.trim());
      if (resp.limitado)
        avisar("Busca limitada a 500 resultados. Refine o termo.");
      if (resp.erro || !resp.insumos)
        avisar(resp.erro || "Não foi possível consultar os materiais.");
      else
        exibir(
          resp.insumos.filter(
            (i) =>
              unidade(i.unidade) === unidade(produto.unidade) &&
              dimensoesCompativeis(produto.descricao, i.nome),
          ),
        );
    } catch {
      avisar("Não foi possível consultar o orçamento.");
    } finally {
      buscar(false);
    }
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <input
          className="min-w-0 flex-1 rounded-lg border border-borda bg-white px-3 py-2"
          aria-label="Termo para comparar no orçamento"
          placeholder="Termo ou código"
          maxLength={100}
          value={termo}
          disabled={carregando}
          onChange={(e) => {
            editar(e.target.value);
            exibir(undefined);
          }}
        />
        <Botao
          type="button"
          tamanho="sm"
          disabled={carregando || !termo.trim()}
          onClick={consultar}
        >
          {carregando ? "Buscando…" : "Comparar no orçamento"}
        </Botao>
      </div>
      {erro && <p role="alert">{erro}</p>}
      {lista && (
        <>
          <p role="status">
            {lista.length} destinos encontrados com unidade equivalente. Confira
            as medidas e a especificação. O Painel não distribui a compra entre
            serviços.
          </p>
          <ul className="max-h-56 divide-y divide-borda overflow-y-auto">
            {lista.map((i) => (
              <li
                className="py-2"
                key={i.orcamentoItemId + "-" + i.componenteId}
              >
                <b>
                  {i.codigo} · {i.nome}
                </b>
                <p className="text-xs text-superficie-600">
                  {i.item} · {i.orcamentoCodigo} · {i.orcamentoDescricao} ·{" "}
                  {i.quantidadePrevista.toLocaleString("pt-BR")} {i.unidade}{" "}
                  previstas · {formatarMoeda(i.custoUnitario)} por {i.unidade}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const escolha =
  "w-full min-w-0 truncate rounded-lg border border-borda bg-white p-2";
function Detalhe({
  nota,
  obraId,
  local,
}: {
  nota: Danfe;
  obraId: string;
  local: ReturnType<typeof obraDaEntrega>;
}) {
  const [indice, selecionar] = useState(0);
  const p = nota.produtos[indice];
  const destino = destinoEntrega(nota.municipio);
  return (
    <div className="grid grid-cols-1 gap-2 rounded-lg border border-borda bg-white p-3">
      <p>
        <b>
          NF-e {nota.numero}/{nota.serie}
        </b>{" "}
        · {nota.emissao} · entrega em{" "}
        {nota.municipio ?? "município não informado"} ·{" "}
        {formatarMoeda(nota.centavos / 100)}
      </p>
      <select
        className={escolha}
        aria-label="Produto impresso"
        value={indice}
        onChange={(e) => selecionar(Number(e.target.value))}
      >
        {nota.produtos.map((l, i) => (
          <option key={i} value={i}>
            {l.codigo} · {l.descricao}
          </option>
        ))}
      </select>
      <p>
        {p.descricao} · {p.quantidade.toLocaleString("pt-BR")} {p.unidade} ×{" "}
        {formatarMoeda(p.unitario)} = <strong>{formatarMoeda(p.total)}</strong>
      </p>
      <p className="text-xs text-superficie-600">
        Página {p.pagina} · NCM {p.ncm} · CFOP {p.cfop} · ordem de impressão,
        sem identificação da linha XML
      </p>
      {destino && local === destino ? (
        <Comparar key={indice} produto={p} obraId={obraId} />
      ) : (
        <p className="text-amber-800">
          {!destino
            ? "Entrega pendente. Confira o pedido antes de atribuir a obra."
            : !local
              ? "Confira o nome e o município da obra antes de comparar."
              : "Entrega de outra obra. Abra Compras em " +
                destino +
                " para comparar."}
        </p>
      )}
    </div>
  );
}

export function ConferenciaDanfe({
  obraId,
  nome,
  cidade,
}: {
  obraId: string;
  nome: string;
  cidade: string | null;
}) {
  const local = obraDaEntrega(nome, cidade);
  const [leitura, indicar] = useState("");
  const [notas, guardar] = useState<Danfe[]>([]);
  const [falhas, avisar] = useState<string[]>([]);
  const [grupo, filtrar] = useState<string>(local ?? "Todas");
  const [indice, selecionar] = useState(0);
  const { unicas, conflitos, repetidas } = agruparDanfe(notas);
  const abas = ["Todas", "HUV", "Bloco O", "Pendente"];
  const filtrarPor = (g: string) =>
    unicas.filter(
      (n) => g === "Todas" || (destinoEntrega(n.municipio) ?? "Pendente") === g,
    );
  const exibidas = filtrarPor(grupo);
  const selecionada = exibidas[indice];
  function limpar() {
    guardar([]);
    avisar([]);
    selecionar(0);
  }
  async function abrir(arquivos: File[]) {
    if (!arquivos.length) return;
    limpar();
    if (arquivos.length > 50) {
      avisar(["Escolha até 50 arquivos por lote."]);
      return;
    }
    const lidas: Danfe[] = [],
      erros: string[] = [];
    for (const [i, f] of arquivos.entries()) {
      indicar("Conferindo " + (i + 1) + " de " + arquivos.length + "…");
      try {
        lidas.push(await lerArquivo(f));
      } catch {
        erros.push(
          f.name +
            " · confira o leiaute, o tamanho, as páginas, a chave e os valores.",
        );
      }
    }
    guardar(lidas);
    avisar(erros);
    filtrar("Todas");
    indicar("");
  }
  return (
    <details className="rounded-xl border border-borda p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        <FileSearch className="mr-2 inline" size={17} />
        Conferir DANFEs em PDF
      </summary>
      <div className="mt-3 grid grid-cols-1 gap-3">
        <p>
          Prévia local de PDFs com texto no formato SV, até 50 arquivos de 5 MiB
          cada. Crato corresponde ao HUV e Juazeiro do Norte ao Bloco O. A
          conferência não consulta a SEFAZ nem registra compras. Use o XML para
          vincular a nota.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative cursor-pointer overflow-hidden rounded-lg border border-borda px-3 py-2">
            Escolher PDFs
            <input
              type="file"
              multiple
              disabled={!!leitura}
              aria-label="Escolher PDFs de DANFE"
              className="absolute inset-0 cursor-pointer opacity-0"
              accept=".pdf,application/pdf"
              onChange={(e) => {
                const a = Array.from(e.target.files ?? []);
                e.target.value = "";
                void abrir(a);
              }}
            />
          </label>
          {leitura ? (
            <span role="status">{leitura}</span>
          ) : (
            !!(notas.length + falhas.length) && (
              <button type="button" onClick={limpar} className="text-azul-700">
                Limpar conferência
              </button>
            )
          )}
        </div>
        {falhas.length > 0 && (
          <ul
            className="max-h-36 overflow-y-auto break-words text-amber-800"
            role="alert"
          >
            {falhas.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        )}
        {!!notas.length && (
          <>
            <p role="status">
              {unicas.length} notas únicas ·{" "}
              {unicas.reduce((a, n) => a + n.produtos.length, 0)} produtos ·{" "}
              {repetidas} repetições ignoradas · {conflitos} arquivos em
              conflito excluídos da soma
            </p>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {abas.map((g) => {
                const lista = filtrarPor(g);
                return (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={grupo === g}
                    className="rounded-lg border border-borda p-2 text-left aria-pressed:border-teal-600 aria-pressed:bg-teal-50"
                    onClick={() => {
                      filtrar(g);
                      selecionar(0);
                    }}
                  >
                    {g} · {lista.length}
                    <b className="block tabular-nums">
                      {formatarMoeda(
                        lista.reduce((a, n) => a + n.centavos, 0) / 100,
                      )}
                    </b>
                  </button>
                );
              })}
            </div>
            {selecionada ? (
              <>
                <select
                  className={escolha}
                  aria-label="DANFE para conferir"
                  value={indice}
                  onChange={(e) => selecionar(Number(e.target.value))}
                >
                  {exibidas.map((n, i) => (
                    <option key={n.chave} value={i}>
                      {n.numero} · {destinoEntrega(n.municipio) ?? "Pendente"} ·{" "}
                      {n.produtos.length} produtos ·{" "}
                      {formatarMoeda(n.centavos / 100)}
                    </option>
                  ))}
                </select>
                <Detalhe
                  key={selecionada.chave}
                  nota={selecionada}
                  obraId={obraId}
                  local={local}
                />
              </>
            ) : (
              <p>Nenhum documento neste grupo.</p>
            )}
          </>
        )}
      </div>
    </details>
  );
}
