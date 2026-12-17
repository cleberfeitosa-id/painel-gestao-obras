import { useState } from "react";
import Link from "next/link";
import { STATUS_TAREFA } from "@/lib/domain/rotulos";
import { type TarefaIfc } from "@/features/bim/avanco-ifc";
import {
  revisaoParcelas,
  type Parcela,
} from "@/features/bim/memorial-orcamento";
import { normalizar } from "@/features/bim/quantitativos";
export type Atribuir = (
  lista: Parcela[],
  tarefa: string | null | undefined,
  ambiente?: string,
) => Promise<boolean>;

export function VincularTarefa({
  parcelas,
  tarefas,
  atribuir,
}: {
  parcelas: Parcela[];
  tarefas: TarefaIfc[];
  atribuir: Atribuir;
}) {
  const [inicial, abrir] = useState<string>();
  const [busca, buscar] = useState("");
  const [tarefa, escolher] = useState("manter");
  const [ambiente, nomear] = useState("");
  const quantidade = parcelas.length;
  const elegiveis = parcelas.every(
    (p) => p.linha && p.situacao !== "Excluído" && !p.bloqueado,
  );
  if (!quantidade || !elegiveis) return null;
  function fechar() {
    abrir(undefined);
    escolher("manter");
    nomear("");
    buscar("");
  }
  if (!inicial)
    return (
      <button
        className="atribuir-ifc"
        onClick={() => abrir(revisaoParcelas(parcelas))}
      >
        Tarefa e ambiente ·{" "}
        {quantidade === 1 ? "1 peça" : quantidade + " peças"}
      </button>
    );
  if (inicial !== revisaoParcelas(parcelas))
    return (
      <div role="alert">
        A equipe alterou este grupo. Confira as peças antes de compartilhar.
        <button onClick={fechar}>Fechar</button>
      </div>
    );
  const termo = normalizar(busca);
  const filtradas = termo
    ? tarefas.filter((t) => normalizar(t.titulo + " " + t.id).includes(termo))
    : tarefas;
  return (
    <div className="escolher-linha">
      <b>Conferir e compartilhar · {quantidade}</b>
      <label>
        Ambiente
        <input
          maxLength={240}
          placeholder="Manter o ambiente de cada peça"
          value={ambiente}
          onChange={(e) => nomear(e.target.value)}
        />
      </label>
      <label>
        Buscar tarefa
        <input
          type="search"
          placeholder="Título ou identificador"
          value={busca}
          onChange={(e) => {
            buscar(e.target.value);
            escolher("manter");
          }}
        />
      </label>
      <select
        aria-label="Tarefa da obra"
        value={tarefa}
        onChange={(e) => escolher(e.target.value)}
      >
        <option value="manter">Manter vínculos atuais</option>
        <option value="">Desvincular tarefa</option>
        {filtradas.slice(0, 100).map((t) => (
          <option key={t.id} value={t.id}>
            {t.titulo} · {STATUS_TAREFA[t.status].rotulo} · {t.id.slice(0, 6)}
          </option>
        ))}
      </select>
      {!filtradas.length && <p>Nenhuma tarefa encontrada.</p>}
      {filtradas.length > 100 && (
        <p>Mostrando as primeiras 100. Refine a busca.</p>
      )}
      {tarefa && tarefa !== "manter" && (
        <Link target="_blank" href={"/tarefas/" + tarefa}>
          Ver tarefa selecionada ↗
        </Link>
      )}
      <p>
        Aplica a todas as peças deste recorte. Uma tarefa concluída projeta o
        total vinculado.
      </p>
      <div className="linha">
        <button onClick={fechar}>Cancelar</button>
        <button
          className="primario"
          onClick={async () => {
            if (
              await atribuir(
                parcelas,
                tarefa === "manter" ? undefined : tarefa || null,
                ambiente.trim() || undefined,
              )
            ) {
              fechar();
            }
          }}
        >
          Compartilhar {quantidade}
        </button>
      </div>
    </div>
  );
}
