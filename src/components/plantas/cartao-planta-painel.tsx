import Link from "next/link";
import { Cartao, CartaoConteudo } from "@/components/ui";
import { MiniaturaPlanta } from "@/components/relatorios/miniatura-planta-dinamica";
import { ExpandirPreviewPlanta } from "@/components/plantas/expandir-preview-planta";
import type { ResumoPaginaPlanta } from "@/lib/painel/plantas";
import { resumirQuantitativosPlanta } from "@/lib/painel/visualizacao";

export interface PlantaPainelCard {
  id: string;
  obra_id: string;
  nome: string;
  obraNome: string;
  urlPdf: string | null;
  total: number;
  concluidas: number;
  emExecucao: number;
  pendentes: number;
  atrasadas: number;
  percentual: number;
  paginaPreview?: ResumoPaginaPlanta;
}

export function CartaoPlantaPainel({
  planta,
  href,
  pagina,
  acao,
  original,
}: {
  planta: PlantaPainelCard;
  href: string;
  pagina: number;
  acao?: React.ReactNode;
  original?: string;
}) {
  const rotuloProgresso = planta.total > 0
    ? `${planta.concluidas} de ${planta.total} tarefas concluídas`
    : "Nenhuma tarefa associada";

  return (
    <Cartao className="group flex min-w-0 h-full flex-col overflow-hidden transition-all hover:border-azul-300 hover:shadow-md">
      <div className="relative aspect-[16/10] [container-type:inline-size] overflow-hidden bg-superficie-50">
        {planta.urlPdf && planta.paginaPreview ? (
          <MiniaturaPlanta
            urlPdf={planta.urlPdf}
            titulo={`${planta.nome}, página ${pagina}`}
            pageNumber={pagina}
            marcadores={planta.paginaPreview.marcadores}
            compact
          />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-superficie-500">
            {planta.urlPdf
              ? planta.total > 0
                ? "Há tarefas, mas nenhuma está marcada nesta planta."
                : "Nenhuma tarefa associada a esta planta."
              : "Pré-visualização indisponível. Abra para acessar a planta."}
          </div>
        )}
        {planta.urlPdf && planta.paginaPreview && (
          <ExpandirPreviewPlanta
            urlPdf={planta.urlPdf}
            titulo={`${planta.nome} · ${planta.obraNome}`}
            pagina={pagina}
            marcadores={planta.paginaPreview.marcadores}
            resumo={planta.paginaPreview}
            quantitativos={resumirQuantitativosPlanta(planta.paginaPreview.marcadores)}
            hrefPlanta={href}
          />
        )}
      </div>
      <CartaoConteudo className="space-y-3">
        <Link
          href={href}
          aria-label={`Abrir planta ${planta.nome}, obra ${planta.obraNome}`}
          className="block min-w-0 rounded-sm focus-visible:outline-2 focus-visible:outline-azul-500"
        >
          <p title={original} className="break-words text-sm font-semibold text-superficie-900 group-hover:text-azul-700">
            {planta.nome}
          </p>
          <p className="mt-0.5 truncate text-xs text-superficie-500">{planta.obraNome}</p>
        </Link>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
            <span className="text-superficie-600">{rotuloProgresso}</span>
            {planta.total > 0 && (
              <span className="font-semibold text-superficie-900">{planta.percentual}%</span>
            )}
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-superficie-100"
            role="progressbar"
            aria-label={`Tarefas concluídas em ${planta.nome}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={planta.percentual}
          >
            <div className="h-full rounded-full bg-sucesso" style={{ width: `${planta.percentual}%` }} />
          </div>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-superficie-600">
          <span>{planta.emExecucao} em execução</span>
          <span>{planta.pendentes} pendentes</span>
          {planta.atrasadas > 0 && (
            <span className="font-medium text-perigo">{planta.atrasadas} atrasadas</span>
          )}
        </div>
      </CartaoConteudo>
      {acao && <div className="mt-auto border-t border-borda px-4 py-2">{acao}</div>}
    </Cartao>
  );
}
