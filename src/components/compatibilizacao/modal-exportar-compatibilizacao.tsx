"use client";

import { useState } from "react";
import {
  FileDown,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { Modal, Botao } from "@/components/ui";
import {
  exportarCompatibilizacaoPdf,
  type OpcoesExportacaoCompatibilizacao,
} from "@/lib/pdf/exportador-compatibilizacao-pdf";
import { baixarArquivoBlob } from "@/lib/pdf/exportador-planta-pdf";
import type { ChoqueItem, PlantaItem, TarefaItem } from "./visualizador-compatibilizacao";
import type { RetanguloPdf } from "./math";

interface ModalExportarProps {
  aberto: boolean;
  aoFechar: () => void;
  plantasComp: PlantaItem[];
  tarefas: TarefaItem[];
  choques: ChoqueItem[];
  compatibilizacaoNome: string;
  obraNome: string;
  transparenciaTarefas?: number;
  transparenciaBordas?: number;
  plantaDestaque: string | null;
  viewportExportacao: RetanguloPdf | null;
}

export function ModalExportarCompatibilizacao({
  aberto,
  aoFechar,
  plantasComp,
  tarefas,
  choques,
  compatibilizacaoNome,
  obraNome,
  transparenciaTarefas = 0,
  transparenciaBordas = 0,
  plantaDestaque,
  viewportExportacao,
}: ModalExportarProps) {
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<{ etapa: string; pct: number } | null>(null);
  const [concluido, setConcluido] = useState(false);
  const [tamanhoFolha, setTamanhoFolha] = useState<OpcoesExportacaoCompatibilizacao["tamanhoFolha"]>("livre");
  const [orientacao, setOrientacao] = useState<OpcoesExportacaoCompatibilizacao["orientacao"]>("paisagem");

  const aoExportar = async () => {
    setExportando(true);
    setErro(null);
    setProgresso({ etapa: "Preparando...", pct: 0 });
    setConcluido(false);

    try {
      const { blob } = await exportarCompatibilizacaoPdf(
        plantasComp,
        tarefas,
        choques,
        compatibilizacaoNome,
        obraNome,
        transparenciaTarefas,
        transparenciaBordas,
        plantaDestaque,
        (etapa, pct) => setProgresso({ etapa, pct }),
        { viewport: viewportExportacao, tamanhoFolha, orientacao },
      );
      
      const nomeArquivo = `Compatibilizacao_${compatibilizacaoNome.replace(/[^a-z0-9]/gi, '_')}.pdf`;
      baixarArquivoBlob(blob, nomeArquivo);
      
      setConcluido(true);
      setTimeout(() => {
        aoFechar();
        setConcluido(false);
        setProgresso(null);
      }, 2000);
    } catch (error) {
      console.error("Erro na exportação:", error);
      setErro(error instanceof Error ? error.message : "Ocorreu um erro ao exportar o PDF.");
    } finally {
      setExportando(false);
    }
  };

  return (
    <Modal
      aberto={aberto}
      aoFechar={() => !exportando && aoFechar()}
      titulo="Exportar Compatibilização (Alta Qualidade)"
      tamanho="md"
    >
      <div className="space-y-6">
        <p className="text-sm text-superficie-600">
          O PDF manterá as plantas em formato vetorial, aplicará a transparência e o destaque de composição selecionado e incluirá as marcações conforme os filtros atuais. Os tons de cinza são um tratamento visual da tela e não são convertidos no PDF vetorial.
        </p>

        <div className="space-y-4">
          <div className="rounded-md border border-azul-200 bg-azul-50/50 p-4">
             <p className="text-sm font-medium text-azul-900">Enquadramento da prancha</p>
             <p className="text-sm text-azul-800 mt-1">{viewportExportacao ? "A área selecionada será usada como recorte e expandida sem distorção quando uma folha for escolhida." : "Sem seleção, a composição completa será exportada."}</p>
           </div>
           <div className="grid grid-cols-2 gap-3">
             <label className="text-sm">Folha
               <select className="mt-1 w-full rounded border p-2" value={tamanhoFolha} onChange={(e) => setTamanhoFolha(e.target.value as OpcoesExportacaoCompatibilizacao["tamanhoFolha"])}>
                 <option value="livre">Recorte exato</option>
                 <option value="A0">A0</option>
                 <option value="A1">A1</option>
                 <option value="A2">A2</option>
                 <option value="A3">A3</option>
               </select>
             </label>
             <label className="text-sm">Orientação
               <select className="mt-1 w-full rounded border p-2" value={orientacao} onChange={(e) => setOrientacao(e.target.value as OpcoesExportacaoCompatibilizacao["orientacao"])}>
                 <option value="paisagem">Paisagem</option>
                 <option value="retrato">Retrato</option>
               </select>
             </label>
           </div>
        </div>

        {erro && (
          <div className="rounded-md border border-perigo bg-perigo/5 p-3 text-sm text-perigo flex gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p>{erro}</p>
          </div>
        )}

        {progresso && !erro && !concluido && (
          <div className="space-y-2 rounded-md border border-azul-200 bg-azul-50/50 p-4">
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-azul-600" />
              <div className="flex-1">
                <p className="text-sm font-medium text-azul-900">{progresso.etapa}</p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-azul-200">
                  <div
                    className="h-full bg-azul-600 transition-all duration-300 ease-out"
                    style={{ width: `${progresso.pct}%` }}
                  />
                </div>
              </div>
              <span className="w-10 text-right text-sm font-semibold text-azul-700">
                {progresso.pct}%
              </span>
            </div>
          </div>
        )}

        {concluido && (
          <div className="rounded-md border border-sucesso bg-sucesso/5 p-4 flex items-center justify-center gap-2 text-sucesso">
            <CheckCircle2 className="h-5 w-5" />
            <span className="font-medium">Download iniciado com sucesso!</span>
          </div>
        )}

        <div className="flex justify-end gap-3 border-t pt-4">
          <Botao variante="fantasma" onClick={aoFechar} disabled={exportando}>
            Cancelar
          </Botao>
          <Botao onClick={aoExportar} carregando={exportando} disabled={concluido}>
            <FileDown className="mr-2 h-4 w-4" />
            {exportando ? "Processando PDF..." : "Exportar e Baixar"}
          </Botao>
        </div>
      </div>
    </Modal>
  );
}
