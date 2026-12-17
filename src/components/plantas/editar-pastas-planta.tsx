"use client";

import { useState, useTransition } from "react";
import { FolderTree, Save } from "lucide-react";
import { atualizarPastasPlanta } from "@/app/(protegido)/plantas/acoes";
import { Botao, Campo, Modal } from "@/components/ui";

export function EditarPastasPlanta({
  titulo, original, plantaId,
  disciplina,
  subdisciplina,
  opcoesDisciplinas,
  opcoesSubdisciplinas,
}: {
  titulo: string; original:string; plantaId: string;
  disciplina: string | null;
  subdisciplina: string | null;
  opcoesDisciplinas: string[];
  opcoesSubdisciplinas: string[];
}) {
  const [aberto, setAberto] = useState(false);
  const [disciplinaAtual, setDisciplinaAtual] = useState(disciplina ?? "");
  const [subdisciplinaAtual, setSubdisciplinaAtual] = useState(subdisciplina ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciarTransicao] = useTransition();

  function abrir() {
    setDisciplinaAtual(disciplina ?? "");
    setSubdisciplinaAtual(subdisciplina ?? "");
    setErro(null);
    setAberto(true);
  }

  function salvar() {
    setErro(null);
    iniciarTransicao(async () => {
      const resultado = await atualizarPastasPlanta({
        plantaId,
        disciplina: disciplinaAtual,
        subdisciplina: subdisciplinaAtual,
      });
      if (resultado.erro) setErro(resultado.erro);
      else setAberto(false);
    });
  }

  return (
    <>
      <Botao type="button" variante="contorno" className="w-full" aria-label={"Organizar " + titulo} onClick={abrir}>
        <FolderTree className="h-4 w-4" aria-hidden="true" />
        Organizar
      </Botao>
      <Modal
        aberto={aberto}
        aoFechar={() => !salvando && setAberto(false)}
        titulo="Organizar planta em pastas"
        descricao={titulo}
      >
        <div className="space-y-4">
          <p className="break-words text-sm text-superficie-600">Nome original · {original}</p>
          <Campo rotulo="Disciplina" value={disciplinaAtual} onChange={(evento) => setDisciplinaAtual(evento.target.value)} placeholder="Ex.: Elétrica" list={`disciplinas-${plantaId}`} />
          <datalist id={`disciplinas-${plantaId}`}>
            {opcoesDisciplinas.map((item) => <option key={item} value={item} />)}
          </datalist>
          <Campo rotulo="Subdisciplina" value={subdisciplinaAtual} onChange={(evento) => setSubdisciplinaAtual(evento.target.value)} placeholder="Ex.: Iluminação" list={`subdisciplinas-${plantaId}`} />
          <datalist id={`subdisciplinas-${plantaId}`}>
            {opcoesSubdisciplinas.map((item) => <option key={item} value={item} />)}
          </datalist>
          <p className="text-xs text-superficie-500">A disciplina informada aqui tem prioridade sobre a sugestão pelo nome. Limpe para voltar à sugestão.</p>
          {erro && <p role="alert" className="text-sm text-perigo">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="contorno" onClick={() => setAberto(false)} disabled={salvando}>Cancelar</Botao>
            <Botao type="button" onClick={salvar} carregando={salvando}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Salvar pasta
            </Botao>
          </div>
        </div>
      </Modal>
    </>
  );
}
