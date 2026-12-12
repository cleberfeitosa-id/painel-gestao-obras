"use client";
import { abrirRevisao } from "@/app/(protegido)/obras/[id]/bim/acoes";
import { RelatorioImportacao } from "@/features/bim/relatorio-importacao";
import type { RevisaoObra } from "@/features/bim/relatorio";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ArrowLeft, Box, FolderOpen, X } from "lucide-react";
const Visualizador = dynamic(() => import("@/features/bim/visualizador"), {
  ssr: false,
  loading: () => (
    <div className="centro vidro" role="status">
      Preparando visualizador…
    </div>
  ),
});
export default function ConsultaLocal({
  obra,
  escopo,
  revisoes,
  indisponivel,
}: {
  obra: { id: string; nome: string };
  escopo: string;
  revisoes: RevisaoObra[];
  indisponivel: boolean;
}) {
  const [arquivo, abrir] = useState<File>();
  const [chave, mudar] = useState(0);
  const [indice, selecionar] = useState(0);
  const [busy, aguardar] = useState(false);
  const [erro, avisar] = useState("");
  const rev = revisoes[indice];
  async function carregar(r?: RevisaoObra) {
    aguardar(true);
    avisar("");
    try {
      const url = r
        ? await abrirRevisao(obra.id, r.id)
        : "/ifc-v1/exemplo-quadro.ifc";
      if (!url) throw Error();
      const resposta = await fetch(url, {
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!resposta.ok) throw Error();
      const bytes = await resposta.arrayBuffer();
      if (r) {
        const hash = await crypto.subtle.digest("SHA-256", bytes);
        if (
          bytes.byteLength !== r.tamanho_bytes ||
          Array.from(new Uint8Array(hash), (b) =>
            b.toString(16).padStart(2, "0"),
          ).join("") !== r.checksum_sha256
        )
          throw Error();
      }
      abrir(new File([bytes], r?.nome_arquivo ?? "Exemplo elétrico.ifc"));
      mudar((n) => n + 1);
    } catch {
      avisar(
        "Não foi possível verificar ou abrir o modelo. Atualize a página e tente novamente.",
      );
    } finally {
      aguardar(false);
    }
  }
  const seletor = (
    <label className="arquivo primario">
      <FolderOpen />
      Abrir IFC local
      <input
        disabled={busy}
        type="file"
        accept=".ifc"
        aria-label="Abrir IFC local"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) {
            abrir(f);
            mudar((n) => n + 1);
          }
        }}
      />
    </label>
  );
  return (
    <section className="inspecao-ifc" aria-label={"Modelo IFC de " + obra.nome}>
      <div className="arquivos">
        <div className="barra vidro">
          <Link
            className="voltar"
            aria-label="Voltar à obra"
            title={obra.nome}
            href={`/obras/${obra.id}`}
          >
            <ArrowLeft />
            <b>{arquivo?.name ?? obra.nome}</b>
          </Link>
          {arquivo && (
            <>
              {seletor}
              <button
                aria-label="Fechar modelo"
                title="Fechar modelo"
                onClick={() => abrir(undefined)}
              >
                <X />
              </button>
            </>
          )}
        </div>
      </div>
      {arquivo ? (
        <Visualizador key={chave} arquivo={arquivo} escopo={escopo} />
      ) : (
        <div className="centro vidro inicio-ifc">
          <Box />
          <h1>Modelo IFC</h1>
          <strong>{obra.nome}</strong>
          <p>
            Explore o modelo, consulte quantitativos e revise circuitos e
            quadros elétricos.
          </p>
          {indisponivel && <p role="alert">Revisões da obra indisponíveis.</p>}
          {rev && (
            <>
              <select
                aria-label="Revisão da obra"
                value={indice}
                disabled={busy}
                onChange={(e) => {
                  selecionar(+e.target.value);
                  avisar("");
                }}
              >
                {revisoes.map((v, i) => (
                  <option key={v.id} value={i}>
                    {v.nome_arquivo} · rev. {v.sequencia}
                  </option>
                ))}
              </select>
              <RelatorioImportacao dados={rev.relatorio_validacao} />
              <button
                disabled={busy}
                className="primario"
                onClick={() => carregar(rev)}
              >
                Abrir revisão da obra
              </button>
            </>
          )}
          {process.env.NODE_ENV === "development" && (
            <>
              <button disabled={busy} onClick={() => carregar()}>
                Abrir exemplo elétrico do servidor
              </button>
              <small>
                Modelo sintético para testes, sem vínculo com a obra.
              </small>
            </>
          )}
          {busy && <p role="status">Verificando modelo…</p>}
          {erro && <p role="alert">{erro}</p>}
          {seletor}
          <small>
            O IFC local de até 128 MiB fica no dispositivo. Consultas salvas
            ficam neste navegador. Estimativas exigem conferência em projeto.
          </small>
          <a href="/ifc-v1/avisos.txt" target="_blank" rel="noreferrer">
            Licenças do visualizador
          </a>
        </div>
      )}
    </section>
  );
}
