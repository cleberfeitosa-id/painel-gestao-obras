"use client";
import { useState } from "react";
import {
  referencia,
  alertaLuminaria,
  type Candidata,
} from "@/components/compras/integracao-ifc";
import { FileText, Search } from "lucide-react";
import { Botao } from "@/components/ui";
import {
  buscarInsumosCompra,
  vincularNfeExistente,
  type InsumoCompra,
} from "@/app/(protegido)/obras/[id]/compras/acoes";
import {
  classificar,
  unidade,
  lerNfe,
  termoSugerido,
  type Nota,
  type Produto,
} from "@/components/compras/nota-fiscal";
import { formatarMoeda } from "@/lib/utils";

type Opcoes = {
  obraId: string;
  usados: number[];
  anteriores: Candidata[];
  preferido?: InsumoCompra;
  impedimento: string;
  incluir: (nota: Nota, produto: Produto, destino: InsumoCompra) => void;
};
const campo =
  "min-w-0 rounded-lg border border-borda bg-white px-3 py-2 text-sm";
export function ConferenciaNfe(props: Opcoes) {
  const [vinculadas, registrar] = useState<number[]>([]);
  const [nota, exibir] = useState<Nota>();
  const [erro, avisar] = useState("");
  const [lendo, ler] = useState(false);
  const [indice, trocar] = useState(0);
  async function abrir(f: File) {
    ler(true);
    avisar("");
    try {
      if (f.size > 5 * 1024 ** 2) throw Error();
      const bytes = await f.arrayBuffer();
      const resultado = lerNfe(new TextDecoder().decode(bytes));
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const hash = Array.from(new Uint8Array(digest), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
      registrar([]);
      trocar(0);
      exibir({ ...resultado, hash });
    } catch {
      avisar(
        "Use um XML de NF-e 4.00 modelo 55 com CNPJ, até 5 MiB. Confira a chave e os campos obrigatórios.",
      );
    } finally {
      ler(false);
    }
  }
  return (
    <section
      className="space-y-3 rounded-xl border border-borda bg-superficie-50 p-4 text-sm"
      aria-label="Conferência de NF-e"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <FileText size={17} /> Conferir NF-e
          </h3>
          <p className="text-superficie-600">
            O XML fica no navegador. Salvamos a chave, o resumo SHA-256, os
            dados de emissão e as linhas escolhidas. Confira a autenticidade na
            SEFAZ.
          </p>
        </div>
        {props.preferido && (
          <small>
            Destino IFC · {props.preferido.orcamentoCodigo} ·{" "}
            {props.preferido.nome}
          </small>
        )}
        {!nota ? (
          <label className="relative cursor-pointer overflow-hidden rounded-lg border border-borda bg-white px-3 py-2 font-medium text-azul-700 focus-within:ring-2">
            {lendo ? "Lendo…" : "Abrir XML"}
            <input
              type="file"
              aria-label="Abrir XML"
              accept=".xml,application/xml,text/xml"
              disabled={lendo}
              className="absolute inset-0 cursor-pointer opacity-0"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void abrir(f);
              }}
            />
          </label>
        ) : (
          <Botao
            type="button"
            tamanho="sm"
            variante="contorno"
            disabled={!!props.usados.length}
            onClick={() => exibir(undefined)}
          >
            Fechar XML
          </Botao>
        )}
      </div>
      {erro && (
        <p role="alert" className="text-perigo">
          {erro}
        </p>
      )}
      {nota && (
        <>
          <div className="border-t border-borda pt-3">
            <b>
              {nota.fornecedor} · NF {nota.numeroNota}/{nota.serie}
            </b>
            <p>
              CNPJ {nota.cnpj} · {nota.data} · produtos{" "}
              {formatarMoeda(nota.bruto)} · nota {formatarMoeda(nota.valor)}
            </p>
            <p className="text-xs text-superficie-600">
              Leitura assistida, sem validação fiscal ou de assinatura. Confira
              se a nota já foi lançada na obra.
            </p>
          </div>
          {nota.alertas.length > 0 && (
            <p role="alert" className="rounded-lg bg-ambar-50 p-3">
              Somente consulta. {nota.alertas.join(" ")}
            </p>
          )}
          <label className="grid gap-1 font-medium">
            Produto da nota · {props.usados.length} de {nota.produtos.length} no
            rascunho
            <select
              className={campo}
              value={indice}
              onChange={(e) => trocar(Number(e.target.value))}
            >
              {nota.produtos.map((p, i) => (
                <option key={p.n} value={i}>
                  {props.usados.includes(p.n) ? "✓ " : ""}
                  {p.n} · {p.descricao}
                </option>
              ))}
            </select>
          </label>
          <Associacao
            key={[
              indice,
              props.preferido?.orcamentoItemId,
              props.preferido?.componenteId,
            ].join("-")}
            vinculada={vinculadas.includes(nota.produtos[indice].n)}
            registrar={() => registrar((v) => [...v, nota.produtos[indice].n])}
            {...props}
            nota={nota}
            produto={nota.produtos[indice]}
          />
          {!!props.usados.length && (
            <p className="text-xs">
              Remova a linha da tabela para refazer a associação. Remova todas
              as linhas da nota para trocar o XML.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Associacao({
  obraId,
  nota,
  produto: p,
  usados,
  impedimento,
  incluir,
  anteriores,
  preferido,
  vinculada,
  registrar,
}: Opcoes & {
  vinculada: boolean;
  registrar: () => void;
  nota: Nota;
  produto: Produto;
}) {
  const [gravando, gravar] = useState(false);
  const [termo, editar] = useState(() => termoSugerido(p));
  const [lista, listar] = useState<InsumoCompra[]>();
  const [escolha, definir] = useState(-1);
  const [destino, selecionar] = useState(-1);
  const [erro, avisar] = useState("");
  const [buscando, buscar] = useState(false);
  const [revisto, revisar] = useState(false);
  async function consultar() {
    buscar(true);
    avisar("");
    listar(undefined);
    definir(-1);
    selecionar(-1);
    revisar(false);
    try {
      const r = await buscarInsumosCompra(obraId, termo.trim());
      if (r.erro || !r.insumos) avisar(r.erro || "Confira o termo de busca.");
      else listar(r.insumos.filter((i) => i.categoria === "material"));
    } catch {
      avisar("Não foi possível consultar os insumos. Tente novamente.");
    } finally {
      buscar(false);
    }
  }
  const grupos = new Map<string, InsumoCompra[]>();
  for (const i of lista ?? []) {
    const k = JSON.stringify([i.codigo, i.nome, i.unidade]);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k)!.push(i);
  }
  const opcoes = [...grupos.values()]
    .map((itens) => ({ itens, ...classificar(p, itens[0]) }))
    .sort((a, b) => b.pontos - a.pontos);
  const atual = opcoes[escolha];
  const alvo = atual?.itens[destino];
  const repetida =
    anteriores.some((c) => c.documento?.includes(nota.chave)) ||
    alvo?.comprasAnteriores.some((c) => c.documento?.includes(nota.chave));
  const candidatas = anteriores.filter(
    (c) =>
      c.servico === alvo?.orcamentoItemId &&
      c.componente === alvo.componenteId &&
      unidade(c.unidade) === unidade(p.unidade) &&
      c.quantidade === p.quantidade &&
      c.preco === p.unitario,
  );
  async function vincular(c: Candidata) {
    if (!revisto || gravando || !alvo) return;
    gravar(true);
    avisar("");
    try {
      const r = await vincularNfeExistente({
        obraId,
        item: c.id,
        servico: c.servico,
        componente: c.componente,
        nota: referencia(nota),
        produto: p,
      });
      if (r.erro) avisar(r.erro);
      else {
        registrar();
      }
    } catch {
      avisar("Confira o histórico antes de tentar de novo.");
    } finally {
      gravar(false);
    }
  }
  if (vinculada)
    return (
      <p role="status">
        Linha vinculada à compra existente. A quantidade comprada foi mantida.
      </p>
    );
  const usado = usados.includes(p.n);
  const bloqueio = usado
    ? "Linha já incluída no rascunho."
    : p.bloqueio ||
      impedimento ||
      (repetida && !candidatas.length
        ? "Chave já encontrada no histórico consultado. Confira a compra anterior."
        : atual && !atual.mesmaUnidade
          ? "Unidades diferentes. Confira a conversão antes de lançar manualmente."
          : "");
  return (
    <div className="space-y-3">
      <p>
        Ref. {p.codigo} ·{" "}
        {p.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}{" "}
        {p.unidade} × R${" "}
        {p.unitario.toLocaleString("pt-BR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 10,
        })}{" "}
        = <b>{formatarMoeda(p.total)}</b>
        <span className="block text-xs text-superficie-600">
          NCM {p.ncm} · CFOP {p.cfop}
          {p.gtin ? " · GTIN " + p.gtin : ""}
        </span>
      </p>
      {!usado && (
        <>
          {preferido && (
            <Botao
              tamanho="sm"
              type="button"
              disabled={buscando || gravando}
              onClick={() => {
                listar([preferido]);
                definir(0);
                selecionar(0);
                revisar(false);
                avisar("");
              }}
            >
              Usar destino IFC
            </Botao>
          )}
          <div className="flex gap-2">
            <input
              aria-label="Termo para buscar material"
              className={campo + " flex-1"}
              maxLength={100}
              disabled={buscando}
              value={termo}
              onChange={(e) => {
                editar(e.target.value);
                listar(undefined);
                definir(-1);
                selecionar(-1);
                revisar(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && termo.trim()) {
                  e.preventDefault();
                  void consultar();
                }
              }}
            />
            <Botao
              type="button"
              tamanho="sm"
              variante="contorno"
              carregando={buscando}
              disabled={!termo.trim()}
              onClick={consultar}
            >
              <Search size={16} /> Buscar material
            </Botao>
          </div>
          {erro && (
            <p role="alert" className="text-perigo">
              {erro}
            </p>
          )}
          {lista && !lista.length && (
            <p>
              Nenhum material encontrado. Tente um termo mais curto ou o código
              do orçamento.
            </p>
          )}
          {lista && lista.length >= 500 && (
            <p>Busca limitada a 500 resultados. Refine o termo.</p>
          )}
          {opcoes.length > 0 && (
            <div className="grid gap-3 lg:grid-cols-2">
              <label className="grid min-w-0 gap-1">
                1. Insumo
                <select
                  className={campo}
                  value={escolha}
                  onChange={(e) => {
                    definir(Number(e.target.value));
                    selecionar(-1);
                    revisar(false);
                  }}
                >
                  <option value={-1}>Escolha o material</option>
                  {opcoes.map(({ itens: [i] }, n) => (
                    <option key={n} value={n}>
                      {i.nome} · {i.unidade} · {i.codigo}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1">
                2. Destino no orçamento
                <select
                  className={campo}
                  disabled={!atual?.mesmaUnidade}
                  value={destino}
                  onChange={(e) => {
                    selecionar(Number(e.target.value));
                    revisar(false);
                  }}
                >
                  <option value={-1}>Escolha o item e a composição</option>
                  {atual?.itens.map((i, n) => (
                    <option key={n} value={n}>
                      {i.orcamentoCodigo} · {i.orcamentoDescricao} ·{" "}
                      {i.composicaoCodigo} {i.composicaoNome} ·{" "}
                      {i.orcamentoItemId.slice(-6)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {atual && (
            <p>
              {atual.motivo}
              {atual.dimensao
                ? " · Confira as especificações numéricas diferentes."
                : ""}
            </p>
          )}
          {alvo && !bloqueio && !nota.alertas.length && (
            <>
              <p>
                {alertaLuminaria(alvo.orcamentoDescricao, alvo.nome) && (
                  <strong className="block text-amber-800">
                    {alertaLuminaria(alvo.orcamentoDescricao, alvo.nome)}
                  </strong>
                )}
                {alvo.orcamentoDescricao} · {alvo.composicaoNome} · previsto{" "}
                {formatarMoeda(alvo.custoUnitario)}/{alvo.unidade}
              </p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={revisto}
                  onChange={(e) => revisar(e.target.checked)}
                />{" "}
                Conferi produto, unidade, destino e dados da nota.
              </label>
              {repetida && (
                <p>
                  Chave no histórico. Vincule à compra existente após a
                  conferência.
                </p>
              )}
              {candidatas.length > 0 && (
                <div className="space-y-2 rounded-lg border border-teal-200 bg-teal-50 p-3">
                  <b>Compras com o mesmo destino, quantidade e preço</b>
                  <p>
                    Compare o fornecedor com o emitente e confira a data e o
                    documento antes de vincular.
                  </p>
                  {candidatas.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        {c.data} · {c.fornecedor} ·{" "}
                        {c.documento || "Sem documento"} · {c.id.slice(-6)}
                      </span>
                      <Botao
                        type="button"
                        tamanho="sm"
                        disabled={!revisto || gravando}
                        onClick={() => vincular(c)}
                      >
                        Vincular sem nova compra
                      </Botao>
                    </div>
                  ))}
                </div>
              )}
              <Botao
                type="button"
                tamanho="sm"
                disabled={!revisto || gravando || repetida}
                onClick={() => {
                  if (
                    !candidatas.length ||
                    window.confirm(
                      "Já existe compra compatível. Confirmar que esta é outra aquisição?",
                    )
                  )
                    incluir(nota, p, alvo);
                }}
              >
                Incluir no rascunho
              </Botao>
            </>
          )}
        </>
      )}
      {bloqueio && (
        <p role="status" className="font-medium">
          {bloqueio}
        </p>
      )}
    </div>
  );
}
