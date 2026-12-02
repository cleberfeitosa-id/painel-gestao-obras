"use client";

import { useState, useTransition } from "react";
import { Settings2 } from "lucide-react";
import { salvarPlantasPainel } from "@/app/(protegido)/painel/acoes";
import { Botao, Modal } from "@/components/ui";
import type { PlantaComResumoPainel } from "@/lib/painel/plantas";

interface SeletorPlantasPainelProps {
  plantas: PlantaComResumoPainel[];
  selecionadas: string[];
}

export function SeletorPlantasPainel({
  plantas,
  selecionadas,
}: SeletorPlantasPainelProps) {
  const [aberto, setAberto] = useState(false);
  const [idsMarcados, setIdsMarcados] = useState<string[]>(selecionadas);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciarTransicao] = useTransition();

  function abrir() {
    setIdsMarcados(selecionadas);
    setErro(null);
    setAberto(true);
  }

  function alternar(id: string) {
    setIdsMarcados((atuais) =>
      atuais.includes(id) ? atuais.filter((item) => item !== id) : [...atuais, id],
    );
  }

  function salvar() {
    setErro(null);
    iniciarTransicao(async () => {
      const resultado = await salvarPlantasPainel(idsMarcados);
      if (resultado.erro) {
        setErro(resultado.erro);
        return;
      }
      setAberto(false);
    });
  }

  return (
    <>
      <Botao variante="contorno" onClick={abrir}>
        <Settings2 className="h-4 w-4" aria-hidden="true" />
        Personalizar plantas
      </Botao>
      <Modal
        aberto={aberto}
        aoFechar={() => !salvando && setAberto(false)}
        titulo="Plantas no painel"
        descricao="Escolha as plantas que quer acompanhar. A seleção é individual e pode ser alterada quando os interesses da obra mudarem."
        tamanho="lg"
      >
        {plantas.length === 0 ? (
          <p className="text-sm text-superficie-600">Não há plantas disponíveis em obras não concluídas.</p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="mb-3 text-sm font-medium text-superficie-700">
              {idsMarcados.length} de {plantas.length} selecionadas
            </legend>
            {plantas.map((planta) => {
              const marcado = idsMarcados.includes(planta.id);
              return (
                <label
                  key={planta.id}
                  className="flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border border-borda p-3 hover:bg-superficie-50"
                >
                  <input
                    type="checkbox"
                    checked={marcado}
                    onChange={() => alternar(planta.id)}
                    disabled={salvando}
                    className="mt-1 h-4 w-4 accent-azul-600"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-superficie-900">{planta.nome}</span>
                    <span className="mt-0.5 block text-xs text-superficie-500">
                      {planta.obraNome} · {planta.total} tarefas · {planta.concluidas} concluídas · {planta.pendentes} não iniciadas
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}
        {erro && <p className="mt-3 text-sm text-perigo" role="alert">{erro}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Botao variante="contorno" onClick={() => setAberto(false)} disabled={salvando}>
            Cancelar
          </Botao>
          <Botao onClick={salvar} carregando={salvando}>
            Salvar seleção
          </Botao>
        </div>
      </Modal>
    </>
  );
}
