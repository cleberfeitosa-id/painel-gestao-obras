"use client";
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
}: {
  obra: { id: string; nome: string };
  escopo: string;
}) {
  const [arquivo, abrir] = useState<File>();
  const [chave, mudar] = useState(0);
  const seletor = (
    <label className="arquivo primario">
      <FolderOpen />
      Abrir IFC local
      <input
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
          {seletor}
          <small>
            Arquivo .ifc de até 128 MiB. A leitura acontece neste dispositivo,
            sem envio à obra. Consultas salvas ficam neste navegador.
            Estimativas exigem conferência em projeto.
          </small>
          <a href="/ifc-v1/avisos.txt" target="_blank" rel="noreferrer">
            Licenças do visualizador
          </a>
        </div>
      )}
    </section>
  );
}
