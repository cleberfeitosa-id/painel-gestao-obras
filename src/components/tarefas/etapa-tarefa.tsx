"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AreaTexto, Botao, Modal } from "@/components/ui";
import { avisarAvanco } from "@/features/bim/avisar-avanco";
import { alterarStatus, avaliarTarefa, reverterAprovacao } from "@/app/(protegido)/tarefas/acoes";
import type { etapaTarefa } from "@/lib/execucao-tarefa";

interface Props {
  id: string;
  titulo: string;
  versao: string;
  etapa: ReturnType<typeof etapaTarefa>;
  supervisor: string | null;
  podeEscrever: boolean;
  podeAvaliar: boolean;
  podeReverter: boolean;
  falta: string[];
  anexos: string[];
  indisponivel: boolean;
}

const acoes = {
  em_execucao: "Iniciar execução",
  pendente: "Voltar para não iniciada",
  reabrir: "Reabrir execução",
  concluido: "Concluir execução",
  aprovado: "Aprovar execução",
  reprovado: "Reprovar e pedir correção",
  reverter: "Reverter aprovação",
};
type Acao = keyof typeof acoes;

export function EtapaTarefa({
  id,
  titulo,
  versao,
  etapa,
  supervisor,
  podeEscrever,
  podeAvaliar,
  podeReverter,
  falta,
  anexos,
  indisponivel,
}: Props) {
  const router = useRouter();
  const [acao, escolher] = useState<Acao | null>(null);
  const [motivo, escrever] = useState("");
  const [erro, falhar] = useState<{ erro?: string; conflito?: boolean }>({});
  const [pendente, iniciar] = useTransition();
  const enviando = useRef(false);
  const gatilho = useRef<HTMLButtonElement>(null);
  const revisao = etapa === "revisao";
  const aprovada = etapa === "aprovada";
  const bloqueada = indisponivel || falta.length > 0;
  const destino = supervisor
    ? `A decisão fica com ${supervisor}.`
    : "A gestão precisa indicar um supervisor para avaliar.";
  const efeitos: Record<Acao, string> = {
    em_execucao: "A equipe verá esta tarefa em execução.",
    pendente: "A tarefa sairá de execução. Os anexos serão mantidos.",
    reabrir: aprovada
      ? "A aprovação será retirada e a execução precisará de nova avaliação."
      : "Esta tarefa sairá da fila de aprovação e voltará para execução.",
    concluido: `A execução ficará concluída, mas não aprovada. ${destino}`,
    aprovado: "Confirme que verificou a execução e as evidências. Esta aprovação não registra pagamento.",
    reprovado: "A tarefa voltará para execução com o motivo informado.",
    reverter: "A tarefa continuará concluída e aguardará nova aprovação.",
  };

  function fechar() {
    if (enviando.current) return;
    escolher(null);
    falhar({});
    escrever("");
    requestAnimationFrame(() => gatilho.current?.focus({ preventScroll: true }));
  }

  function confirmar(operacao: Acao) {
    if (enviando.current) return;
    enviando.current = true;
    falhar({});
    iniciar(async () => {
      try {
        const resultado =
          operacao === "reverter"
            ? await reverterAprovacao(id, versao, motivo)
            : operacao === "aprovado" || operacao === "reprovado"
              ? await avaliarTarefa(id, operacao, versao, anexos, motivo)
              : await alterarStatus(id, operacao === "reabrir" ? "em_execucao" : operacao, versao);
        if (resultado.erro) falhar(resultado);
        else {
          escolher(null);
          escrever("");
          avisarAvanco();
        }
      } catch {
        falhar({
          erro: "Não foi possível confirmar o resultado. Confira a tarefa antes de tentar novamente.",
          conflito: true,
        });
      } finally {
        enviando.current = false;
      }
    });
  }

  function botao(valor: Acao, principal = false, desabilitado = false) {
    return (
      <Botao
        variante={principal ? "primario" : "contorno"}
        disabled={pendente || desabilitado}
        onClick={(evento) => {
          gatilho.current = evento.currentTarget;
          escolher(valor);
        }}
      >
        {acoes[valor]}
      </Botao>
    );
  }

  return (
    <div className="space-y-3 text-sm text-superficie-700">
      {aprovada ? (
        <p>Execução aprovada. Nenhuma avaliação pendente.</p>
      ) : revisao ? (
        <p>{podeAvaliar ? "Confira as evidências antes de decidir." : `Execução concluída. ${destino}`}</p>
      ) : !podeEscrever ? (
        <p>Somente o responsável ou a gestão pode registrar a execução. A revisão vem depois da conclusão.</p>
      ) : falta.length > 0 && !indisponivel ? (
        <p>Anexe {falta.join(", ").toLowerCase()} para concluir.</p>
      ) : (
        <p>A conclusão registra a execução, não a aprovação. {destino}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {podeEscrever && !aprovada && !revisao && (
          <>
            {etapa === "inicio" && botao("em_execucao", true)}
            {botao("concluido", etapa !== "inicio", bloqueada)}
            {etapa !== "inicio" && botao("pendente")}
          </>
        )}
        {revisao && podeAvaliar && (
          <>
            {botao("aprovado", true, bloqueada)}
            {botao("reprovado", false, indisponivel)}
          </>
        )}
        {aprovada && podeReverter && botao("reverter")}
        {(revisao || aprovada) && podeEscrever && botao("reabrir")}
      </div>
      {acao && (
        <Modal aberto folhaNoCelular titulo={acoes[acao]} aoFechar={fechar}>
          <div className="space-y-4">
            <p className="break-words font-semibold text-superficie-900">{titulo}</p>
            <p>{efeitos[acao]}</p>
            {(acao === "reprovado" || acao === "reverter") && (
              <AreaTexto
                rotulo={acao === "reprovado" ? "Motivo da reprovação" : "Motivo da reversão (opcional)"}
                obrigatorio={acao === "reprovado"}
                value={motivo}
                disabled={pendente}
                onChange={(e) => escrever(e.target.value)}
                placeholder="Descreva o motivo"
              />
            )}
            {erro.erro && (
              <p role="alert" className="rounded-lg bg-perigo/5 p-3 text-perigo">
                {erro.erro}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Botao variante="contorno" disabled={pendente} onClick={fechar}>
                Cancelar
              </Botao>
              {erro.conflito ? (
                <Botao
                  onClick={() => {
                    fechar();
                    router.refresh();
                  }}
                >
                  Atualizar tarefa
                </Botao>
              ) : (
                <Botao
                  variante={["reprovado", "reverter", "reabrir"].includes(acao) ? "perigo" : "primario"}
                  carregando={pendente}
                  disabled={acao === "reprovado" && !motivo.trim()}
                  onClick={() => confirmar(acao)}
                >
                  {acoes[acao]}
                </Botao>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
