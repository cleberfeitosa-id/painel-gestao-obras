import type {
  AprovacaoTarefa,
  RegiaoPdf,
  StatusTarefa,
  TipoLocalizacao,
} from "@/lib/supabase/database.types";
import type { DetalheLocalizacaoLevantamento } from "@/components/plantas/tipos";
import type { MarcadorPlanta } from "@/components/relatorios/miniatura-planta";

export interface TarefaResumoPlanta {
  id: string;
  planta_id: string | null;
  pagina: number | null;
  titulo: string;
  status: StatusTarefa;
  aprovacao: AprovacaoTarefa;
  localizacao_tipo: TipoLocalizacao;
  ponto_x: number | null;
  ponto_y: number | null;
  regiao: RegiaoPdf | null;
  localizacao_detalhe?: DetalheLocalizacaoLevantamento | null;
  prazo: string | null;
}

export interface ResumoPaginaPlanta {
  chave: string;
  plantaId: string;
  pagina: number;
  total: number;
  concluidas: number;
  emExecucao: number;
  pendentes: number;
  atrasadas: number;
  percentual: number;
  marcadores: MarcadorPlanta[];
}

export interface PlantaComResumoPainel {
  id: string;
  nome: string;
  obraNome: string;
  total: number;
  concluidas: number;
  emExecucao: number;
  pendentes: number;
  atrasadas: number;
  percentual: number;
  criadoEm: string;
}

export function contarTarefasPorPlanta(
  tarefas: Array<{
    planta_id: string | null;
    status: StatusTarefa;
    prazo: string | null;
  }>,
  hoje: string,
) {
  const contagens = new Map<
    string,
    Pick<PlantaComResumoPainel, "total" | "concluidas" | "emExecucao" | "pendentes" | "atrasadas">
  >();
  for (const tarefa of tarefas) {
    if (!tarefa.planta_id) continue;
    const contagem = contagens.get(tarefa.planta_id) ?? {
      total: 0,
      concluidas: 0,
      emExecucao: 0,
      pendentes: 0,
      atrasadas: 0,
    };
    contagem.total += 1;
    if (tarefa.status === "concluido") contagem.concluidas += 1;
    else if (tarefa.status === "em_execucao") contagem.emExecucao += 1;
    else contagem.pendentes += 1;
    if (tarefa.status !== "concluido" && tarefa.prazo !== null && tarefa.prazo < hoje) {
      contagem.atrasadas += 1;
    }
    contagens.set(tarefa.planta_id, contagem);
  }
  return contagens;
}

export function selecionarPlantasPainel<T extends PlantaComResumoPainel>(
  plantas: T[],
  idsSalvos: string[] | null,
  limitePadrao = 6,
): T[] {
  const plantasPorId = new Map(plantas.map((planta) => [planta.id, planta]));
  if (idsSalvos !== null) {
    return [...new Set(idsSalvos)]
      .map((id) => plantasPorId.get(id))
      .filter((planta): planta is T => planta !== undefined);
  }

  const comTarefas = [...plantas]
    .filter((planta) => planta.total > 0)
    .sort(
      (a, b) =>
        b.concluidas - a.concluidas ||
        b.pendentes - a.pendentes ||
        b.total - a.total ||
        b.criadoEm.localeCompare(a.criadoEm) ||
        a.nome.localeCompare(b.nome),
    );
  const maiorVolumePendente = comTarefas
    .filter((planta) => planta.pendentes > 0)
    .sort((a, b) => b.pendentes - a.pendentes || b.total - a.total)[0];
  const selecionadas = comTarefas.slice(0, Math.max(0, limitePadrao));
  if (
    maiorVolumePendente &&
    !selecionadas.some((planta) => planta.id === maiorVolumePendente.id)
  ) {
    selecionadas.splice(Math.max(0, limitePadrao - 1), 1, maiorVolumePendente);
  }
  return selecionadas;
}

export function organizarPlantasSelecionadas<T extends PlantaComResumoPainel>(
  plantas: T[],
) {
  const maiorVolumePendente = [...plantas]
    .filter((planta) => planta.pendentes > 0)
    .sort(
      (a, b) =>
        b.pendentes - a.pendentes ||
        b.total - a.total ||
        a.nome.localeCompare(b.nome),
    )[0];
  const concluidas = plantas
    .filter((planta) => planta.concluidas > 0 && planta.id !== maiorVolumePendente?.id)
    .sort(
      (a, b) =>
        b.concluidas - a.concluidas ||
        b.percentual - a.percentual ||
        b.total - a.total ||
        a.nome.localeCompare(b.nome),
    );
  const idsDestaque = new Set([
    ...concluidas.slice(0, 3).map((planta) => planta.id),
    ...(maiorVolumePendente ? [maiorVolumePendente.id] : []),
  ]);
  const outras = plantas
    .filter((planta) => !idsDestaque.has(planta.id))
    .sort(
      (a, b) =>
        b.concluidas - a.concluidas ||
        b.total - a.total ||
        a.nome.localeCompare(b.nome),
    );

  return {
    concluidas: concluidas.slice(0, 3),
    maiorPendente: maiorVolumePendente,
    outras,
  };
}

export function paginaInicialPlanta(valor: string | null, totalPaginas: number) {
  const pagina = Number(valor);
  if (!Number.isInteger(pagina) || pagina < 1 || pagina > totalPaginas) return 1;
  return pagina;
}

export function montarResumoPlantas(
  tarefas: TarefaResumoPlanta[],
  hoje: string,
): ResumoPaginaPlanta[] {
  const grupos = new Map<string, ResumoPaginaPlanta>();

  for (const tarefa of tarefas) {
    if (!tarefa.planta_id) continue;
    const pagina = tarefa.pagina ?? 1;
    const chave = `${tarefa.planta_id}:${pagina}`;
    const resumo = grupos.get(chave) ?? {
      chave,
      plantaId: tarefa.planta_id,
      pagina,
      total: 0,
      concluidas: 0,
      emExecucao: 0,
      pendentes: 0,
      atrasadas: 0,
      percentual: 0,
      marcadores: [],
    };

    resumo.total += 1;
    if (tarefa.status === "concluido") resumo.concluidas += 1;
    else if (tarefa.status === "em_execucao") resumo.emExecucao += 1;
    else resumo.pendentes += 1;
    if (
      tarefa.status !== "concluido" &&
      tarefa.prazo !== null &&
      tarefa.prazo < hoje
    ) {
      resumo.atrasadas += 1;
    }
    if (
      (tarefa.localizacao_tipo === "ponto" || tarefa.localizacao_tipo === "descida")
        ? tarefa.ponto_x !== null && tarefa.ponto_y !== null
        : tarefa.localizacao_tipo === "regiao"
          ? tarefa.regiao !== null
          : tarefa.localizacao_tipo === "distancia"
            ? (tarefa.localizacao_detalhe?.pontos?.length ?? 0) >= 2
            : tarefa.localizacao_tipo === "circuito"
              ? (tarefa.localizacao_detalhe?.segmentos?.some((segmento) => segmento.pontos.length >= 2) ?? false) ||
                (tarefa.localizacao_detalhe?.pontos?.length ?? 0) >= 2
              : tarefa.localizacao_tipo === "area" &&
                (tarefa.localizacao_detalhe?.pontos?.length ?? 0) >= 3
    ) {
      resumo.marcadores.push({
        numero: resumo.marcadores.length + 1,
        titulo: tarefa.titulo,
        localizacao_tipo: tarefa.localizacao_tipo,
        ponto_x: tarefa.ponto_x,
        ponto_y: tarefa.ponto_y,
        regiao: tarefa.regiao,
        localizacao_detalhe: tarefa.localizacao_detalhe,
        status: tarefa.status,
        aprovacao: tarefa.aprovacao,
      });
    }

    grupos.set(chave, resumo);
  }

  for (const resumo of grupos.values()) {
    resumo.percentual = Math.round((resumo.concluidas / resumo.total) * 100);
  }

  return [...grupos.values()].sort(
    (a, b) => a.plantaId.localeCompare(b.plantaId) || a.pagina - b.pagina,
  );
}
