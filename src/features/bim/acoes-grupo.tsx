import { Layers3, ScanLine } from "lucide-react";
import type { Elemento } from "@/features/bim/quantitativos";
import type { Servico } from "@/features/bim/execucao";

export type ControleGrupo = {
  destacar: (itens: Elemento[]) => void;
  isolar: (itens: Elemento[]) => void;
  isoladas?: Elemento[];
  isoladasNaVista: ReadonlySet<Elemento>;
  sair: () => void;
  usar: (itens: Elemento[], regra?: Servico) => void;
  temSelecao: boolean;
};

export function BotaoIsolar({
  nome,
  ativo,
  isolar,
  sair,
}: {
  nome: string;
  ativo: boolean;
  isolar: () => void;
  sair: () => void;
}) {
  return (
    <button
      className="isolar-grupo"
      aria-pressed={ativo}
      aria-label={"Isolar " + nome}
      title={ativo ? "Sair do isolamento" : "Isolar " + nome}
      onClick={ativo ? sair : isolar}
    >
      {ativo ? "Isolado · sair" : "Isolar"}
    </button>
  );
}

export function AcoesGrupo({
  itens,
  controle,
  regra,
}: {
  itens: Elemento[];
  controle: ControleGrupo;
  regra: Servico;
}) {
  const { isoladas } = controle;
  const n = isoladas?.length ?? 0;
  const semGeometria = !itens.some((e) => e.id !== undefined);
  return (
    <div className="acoes-grupo-ifc">
      <div>
        <button
          disabled={semGeometria}
          onClick={() => controle.destacar(itens)}
        >
          <Layers3 /> Destacar
        </button>
        <button disabled={semGeometria} onClick={() => controle.isolar(itens)}>
          <ScanLine /> Isolar grupo
        </button>
      </div>
      {isoladas && (
        <>
          <p role="status">
            {n} {n === 1 ? "peça isolada" : "peças isoladas"} na vista. Os
            totais não mudam até você trocar o escopo.
          </p>
          <div>
            <button onClick={controle.sair}>Sair do isolamento</button>
            {n > 0 && n <= 500 && !isoladas.some((e) => e.colide) && (
              <button onClick={() => controle.usar(isoladas, regra)}>
                {controle.temSelecao
                  ? "Substituir seleção"
                  : "Usar como seleção"}{" "}
                · {n}
              </button>
            )}
          </div>
          {n > 500 ? (
            <p>Refine o grupo para selecionar até 500 peças por vez.</p>
          ) : (
            isoladas.some((e) => e.colide) && (
              <p>
                Há peças com identidade ambígua. Refine o grupo para usá-lo como
                seleção.
              </p>
            )
          )}
        </>
      )}
    </div>
  );
}
