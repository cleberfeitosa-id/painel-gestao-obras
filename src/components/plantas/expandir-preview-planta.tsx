"use client";

import { useState } from "react";
import Link from "next/link";
import { Maximize2 } from "lucide-react";
import { Botao, Modal } from "@/components/ui";
import { MiniaturaPlanta } from "@/components/relatorios/miniatura-planta-dinamica";
import type { MarcadorPlanta } from "@/components/relatorios/miniatura-planta";
import { STATUS_TAREFA } from "@/lib/domain/rotulos";
import type { ResumoPaginaPlanta } from "@/lib/painel/plantas";
import type { LinhaQuantitativoPlanta } from "@/lib/painel/visualizacao";

export function ExpandirPreviewPlanta({
  urlPdf,
  titulo,
  pagina,
  marcadores,
  resumo,
  quantitativos = [],
  hrefPlanta,
}: {
  urlPdf: string;
  titulo: string;
  pagina: number;
  marcadores: MarcadorPlanta[];
  resumo?: Pick<ResumoPaginaPlanta, "total" | "concluidas" | "emExecucao" | "pendentes">;
  quantitativos?: LinhaQuantitativoPlanta[];
  hrefPlanta: string;
}) {
  const [aberto, setAberto] = useState(false);
  const mostrarQuantitativos = quantitativos.length > 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={`Expandir pré-visualização de ${titulo}`}
        className="absolute right-2 top-2 z-10 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-borda bg-white/95 px-3 text-xs font-medium text-superficie-700 shadow-sm transition hover:bg-white focus-visible:outline-2 focus-visible:outline-azul-500"
      >
        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        Expandir
      </button>
      <Modal
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo={titulo}
        descricao={`Página ${pagina} · resumo da folha e lista das ${marcadores.length} tarefas localizadas`}
        tamanho="xl"
      >
        {aberto && (
          <div className="space-y-4">
            <MiniaturaPlanta
              urlPdf={urlPdf}
              titulo={`${titulo}, página ${pagina}`}
              pageNumber={pagina}
              marcadores={marcadores}
              quantitativos={quantitativos}
              mostrarQuantitativos
            />
            {mostrarQuantitativos ? (
              <p className="text-xs text-superficie-500">A situação considera a aprovação quando houver; no circuito, a metragem é distribuída entre os condutores pela quantidade cadastrada. A lista abaixo contém as {marcadores.length} tarefas localizadas.</p>
            ) : resumo && (
              <section aria-label="Resumo de tarefas da página" className="space-y-2 border-t border-borda pt-3">
                <h3 className="text-sm font-semibold text-superficie-900">Resumo da página · {resumo.total} tarefas no total</h3>
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-superficie-700">
                  <li>{resumo.pendentes} não iniciadas</li>
                  <li>{resumo.emExecucao} {STATUS_TAREFA.em_execucao.rotulo.toLocaleLowerCase("pt-BR")}</li>
                  <li>{resumo.concluidas} {STATUS_TAREFA.concluido.rotulo.toLocaleLowerCase("pt-BR")}</li>
                </ul>
                <p className="text-xs text-superficie-500">Totais da página, inclusive tarefas sem localização. A lista abaixo contém apenas as {marcadores.length} tarefas com localização.</p>
              </section>
            )}
            <div className="flex justify-end border-t border-borda pt-3">
              <Link href={hrefPlanta} prefetch>
                <Botao type="button" variante="contorno">Abrir esta página da planta</Botao>
              </Link>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
