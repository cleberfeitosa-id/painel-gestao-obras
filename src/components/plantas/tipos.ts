import type {
  AprovacaoTarefa,
  ExecutorRow,
  PlantaCalibracaoRow,
  PlantaRow,
  PrioridadeTarefa,
  RegiaoPdf,
  StatusTarefa,
  TipoLocalizacao,
} from "@/lib/supabase/database.types";

export type FaseDetalheLocalizacao = {
  nome: string;
  cor: string;
  quantidade: number;
};

export type DetalheLocalizacaoLevantamento = {
  elemento?: string;
  subtipo?: string;
  categoria?: string;
  altura?: number;
  pontos?: { x: number; y: number }[];
  segmentos?: Array<{
    segmentoId?: string;
    pontos: { x: number; y: number }[];
    comprimento?: number;
    distanciaCabo?: number;
  }>;
  comprimento?: number;
  distanciaCabo?: number;
  area?: number;
  perimetro?: number;
  quantidade?: number;
  circuito?: string;
  tipoCabo?: string;
  tipoCondutor?: string;
  condutores?: { tipo: string; quantidade: number; cor?: string; fase?: string }[];
  fases?: FaseDetalheLocalizacao[];
  cor?: string;
  corFase?: string;
  corFaseR?: string;
  corFaseS?: string;
  corFaseT?: string;
  alturaOrigem?: number;
  alturaDestino?: number;
  nivelOrigemId?: string;
  nivelDestinoId?: string;
};

export function normalizarCircuito(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
}

export function extrairSegmentosCircuito(
  detalhe?: DetalheLocalizacaoLevantamento | null,
): { segmentoId?: string; pontos: { x: number; y: number }[]; comprimento?: number; distanciaCabo?: number }[] {
  if (!detalhe) return [];
  if (Array.isArray(detalhe.segmentos) && detalhe.segmentos.length > 0) {
    const segmentos = detalhe.segmentos.filter((segmento) => segmento.pontos.length >= 2);
    if (segmentos.length > 0) return segmentos;
  }
  return Array.isArray(detalhe.pontos) && detalhe.pontos.length >= 2
    ? [{ pontos: detalhe.pontos, comprimento: detalhe.comprimento, distanciaCabo: undefined }]
    : [];
}

export type TarefaPlanta = {
  id: string;
  titulo: string;
  status: StatusTarefa;
  prioridade: PrioridadeTarefa;
  aprovacao: AprovacaoTarefa;
  prazo: string | null;
  pagina: number | null;
  localizacao_tipo: TipoLocalizacao;
  ponto_x: number | null;
  ponto_y: number | null;
  regiao: RegiaoPdf | null;
  localizacao_detalhe?: DetalheLocalizacaoLevantamento | null;
  levantamento_id?: string | null;
  planta_id?: string | null;
  responsavel: { nome: string } | null;
  executor: { id: string; nome: string } | null;
  tags_tarefa: { id: string; nome: string } | null;
};

export type CircuitoQuadroFiltro = {
  id: string;
  tag: string;
  segmentoIds: string[];
  levantamentoIds: string[];
};

export type QuadroFiltro = {
  id: string;
  tag: string;
  nome: string | null;
  planta_id: string | null;
  pagina: number | null;
  ponto_x: number | null;
  ponto_y: number | null;
  circuitos: CircuitoQuadroFiltro[];
};

export type QuadroPosicionamento = Pick<QuadroFiltro, "id" | "tag" | "nome" | "planta_id" | "pagina" | "ponto_x" | "ponto_y">;

export type ExecutorFiltro = Pick<ExecutorRow, "id" | "nome">;

export type TarefaObraAssociacao = {
  id: string;
  titulo: string;
  localizacao_tipo: TipoLocalizacao;
  planta_id: string | null;
  planta_nome: string | null;
  pagina?: number | null;
  ponto_x?: number | null;
  ponto_y?: number | null;
  regiao?: RegiaoPdf | null;
};

export type PropsAreaPlanta = {
  obraId: string;
  obraNome: string;
  planta: PlantaRow;
  urlPdf: string | null;
  calibracoes: PlantaCalibracaoRow[];
  tarefas: TarefaPlanta[];
  tarefasObra: TarefaObraAssociacao[];
  quadros: QuadroFiltro[];
  quadrosPosicionamento: QuadroPosicionamento[];
  executores: ExecutorFiltro[];
  tags: { id: string; nome: string }[];
  podeEditar: boolean;
};
