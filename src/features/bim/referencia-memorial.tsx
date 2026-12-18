import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { FileUp, X } from "lucide-react";
import {
  lerMemorialUfca,
  type MemorialPdf,
} from "@/features/bim/memorial-projetista";

export type ReferenciaMemorial = { pdf: MemorialPdf; url: string };
export function ReferenciaProjeto({
  obra,
  usar,
}: {
  obra: string;
  usar: (r?: ReferenciaMemorial) => void;
}) {
  const [documento, definir] = useState<ReferenciaMemorial>();
  const [confirmado, confirmar] = useState(false);
  const [leitura, avisar] = useState("");
  const tarefa = useRef<AbortController | null>(null);
  useEffect(() => () => tarefa.current?.abort(), []);
  useEffect(
    () => () => {
      if (documento) URL.revokeObjectURL(documento.url);
    },
    [documento],
  );
  function remover() {
    tarefa.current?.abort();
    definir(undefined);
    confirmar(false);
    usar();
    avisar("");
  }
  async function carregar(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    remover();
    const controle = new AbortController();
    tarefa.current = controle;
    avisar("Lendo no navegador…");
    try {
      const pdf = await lerMemorialUfca(
        arquivo,
        (i, total) => avisar(`Lendo página ${i} de ${total}…`),
        controle.signal,
      );
      if (controle.signal.aborted) return;
      definir({ pdf, url: URL.createObjectURL(arquivo) });
      avisar("");
    } catch {
      if (!controle.signal.aborted)
        avisar(
          "Não foi possível ler. Use um PDF textual no padrão UFCA, até 50 MB e 500 páginas.",
        );
    }
  }
  return (
    <div className="mc-referencia">
      {!documento && !leitura && (
        <>
          <label className="mc-acao">
            <FileUp size={16} /> Comparar com PDF
            <input
              className="sr-only"
              type="file"
              accept="application/pdf,.pdf"
              onChange={carregar}
            />
          </label>
          <span>Opcional · Memorial UFCA. Leitura local, sem envio.</span>
        </>
      )}
      {leitura && <span role="status">{leitura}</span>}
      {documento && (
        <>
          <div>
            <strong>{documento.pdf.arquivo}</strong> · {documento.pdf.paginas}{" "}
            páginas · {documento.pdf.servicos.length} itens
            {!!documento.pdf.falhas.length && (
              <p className="mc-aviso">
                {documento.pdf.falhas.length} cabeçalhos não lidos · páginas{" "}
                {[...new Set(documento.pdf.falhas)].join(", ")}.
              </p>
            )}
            {!confirmado && (
              <p>
                {documento.pdf.obra}
                <br />
                Confira se a obra e a revisão correspondem a{" "}
                <strong>{obra}</strong>.
              </p>
            )}
          </div>
          {!confirmado && (
            <button
              className="mc-principal"
              onClick={() => {
                confirmar(true);
                usar(documento);
              }}
            >
              Usar como referência
            </button>
          )}
        </>
      )}
      {(documento || leitura) && (
        <button aria-label="Remover referência" onClick={remover}>
          <X size={16} />
          Remover
        </button>
      )}
    </div>
  );
}
