import type { DetalheLocalizacaoLevantamento } from "@/components/plantas/tipos";
import type { MarcadorPlanta } from "@/components/relatorios/miniatura-planta";
import { situacaoDaTarefa, type SituacaoTarefa } from "@/lib/domain/rotulos";
import { obterNomeCorCabo } from "@/lib/levantamento/calculos";
import { CORES_PADRAO_CONDUTOR } from "@/lib/levantamento/tipos";


export interface LinhaCondutorPlanta {
  cor: string;
  dash?: string;
  largura: number;
  rotulo: string;
  strokeContrast?: boolean;
}

export function calcularEspacamentoCircuito(larguraBase: number, compacto: boolean, quantidadeCondutores: number) {
  const gap = compacto ? Math.max(2.2, larguraBase * 0.0075) : 6;
  const margem = compacto ? Math.max(4, larguraBase * 0.0025) : 10;
  const minimo = compacto ? Math.max(6, larguraBase * 0.003) : 14;
  return {
    gap,
    larguraCorredor: Math.max(minimo, quantidadeCondutores * gap + margem),
  };
}

export function obterLinhasCondutoresCircuito(detalhe?: DetalheLocalizacaoLevantamento | null): LinhaCondutorPlanta[] {
  const condutores = detalhe?.condutores ?? [];
  const linhas: LinhaCondutorPlanta[] = [];
  const fases = detalhe?.fases ?? [];

  if (fases.length > 0) {
    for (const fase of fases) {
      for (let indice = 0; indice < (fase.quantidade ?? 1); indice += 1) {
        const cor = fase.cor || "#FFFFFF";
        linhas.push({
          cor,
          largura: 2,
          rotulo: fase.quantidade > 1 ? `Fase ${fase.nome} (${indice + 1})` : `Fase ${fase.nome}`,
          strokeContrast: cor.toUpperCase() === "#FFFFFF",
        });
      }
    }
  } else {
    const quantidadeFases = condutores.find((condutor) => condutor.tipo === "fase")?.quantidade ?? (condutores.length === 0 ? 1 : 0);
    const cores = [detalhe?.corFaseR ?? detalhe?.corFase ?? "#FFFFFF", detalhe?.corFaseS ?? "#000000", detalhe?.corFaseT ?? "#EF4444"];
    for (let indice = 0; indice < Math.min(quantidadeFases, 3); indice += 1) {
      const cor = cores[indice];
      linhas.push({ cor, largura: 2, rotulo: `Fase ${"RST"[indice]}`, strokeContrast: cor.toUpperCase() === "#FFFFFF" });
    }
  }

  const quantidadePorTipo = (tipo: string) => condutores.find((condutor) => condutor.tipo === tipo)?.quantidade ?? (condutores.length === 0 && tipo !== "retorno" ? 1 : 0);
  for (let indice = 0; indice < quantidadePorTipo("neutro"); indice += 1) linhas.push({ cor: "#2563EB", dash: "8,4", largura: 2, rotulo: "Neutro" });
  for (let indice = 0; indice < quantidadePorTipo("terra"); indice += 1) linhas.push({ cor: "#16A34A", dash: "3,3", largura: 2, rotulo: "Terra" });
  for (let indice = 0; indice < quantidadePorTipo("retorno"); indice += 1) linhas.push({ cor: "#F59E0B", dash: "6,3", largura: 1.8, rotulo: "Retorno" });

  if (linhas.length === 0) {
    const cor = detalhe?.corFaseR ?? detalhe?.corFase ?? "#FFFFFF";
    linhas.push({ cor, largura: 2, rotulo: "Circuito", strokeContrast: cor.toUpperCase() === "#FFFFFF" });
  }
  return linhas;
}

export function estimarQuantidadeCabosCircuito(detalhe: DetalheLocalizacaoLevantamento | null | undefined) {
  return obterLinhasCondutoresCircuito(detalhe).length;
}

export interface LinhaQuantitativoPlanta {
  chave: string;
  tipo: string;
  cor: string | null;
  corNome: string | null;
  situacao: SituacaoTarefa;
  quantidadePinos?: number;
  quantidadeCabos: number;
  comprimentoMetros: number;
}

export interface TotalGeometriaPorSituacao {
  situacao: SituacaoTarefa;
  quantidadePinos: number;
  distanciaMetros: number;
  comprimentoCircuitosMetros: number;
  quantidadeCabos: number;
  comprimentoCabosMetros: number;
}

export function resumirTotaisGeometriaPorSituacao(marcadores: MarcadorPlanta[]): TotalGeometriaPorSituacao[] {
  const totais = new Map<SituacaoTarefa, TotalGeometriaPorSituacao>();
  for (const marcador of marcadores) {
    const situacao = situacaoDaTarefa(marcador);
    const total = totais.get(situacao) ?? {
      situacao,
      quantidadePinos: 0,
      distanciaMetros: 0,
      comprimentoCircuitosMetros: 0,
      quantidadeCabos: 0,
      comprimentoCabosMetros: 0,
    };
    if (marcador.localizacao_tipo === "ponto" || marcador.localizacao_tipo === "descida") total.quantidadePinos += 1;
    if (marcador.localizacao_tipo === "distancia") total.distanciaMetros += marcador.localizacao_detalhe?.comprimento ?? 0;
    if (marcador.localizacao_tipo === "circuito") {
      const info = marcador.localizacao_detalhe;
      const segmentos = info?.segmentos?.filter((segmento) => segmento.pontos.length >= 2) ?? [];
      const segmentosValidos = segmentos.length > 0
        ? segmentos
        : (info?.pontos?.length ?? 0) >= 2
          ? [{ comprimento: info?.comprimento, distanciaCabo: info?.distanciaCabo }]
          : [];
      const quantidadeCondutores = estimarQuantidadeCabosCircuito(info);
      total.comprimentoCircuitosMetros += segmentosValidos.reduce((soma, segmento) => soma + (segmento.comprimento ?? 0), 0);
      total.quantidadeCabos += quantidadeCondutores * segmentosValidos.length;
      total.comprimentoCabosMetros += segmentosValidos.reduce((soma, segmento) => soma + (segmento.distanciaCabo ?? (segmento.comprimento ?? 0) * quantidadeCondutores), 0);
    }
    totais.set(situacao, total);
  }
  return [...totais.values()].sort((a, b) => {
    const ordem: Record<SituacaoTarefa, number> = { pendente: 0, em_execucao: 1, concluido: 2, aprovado: 3, reprovado: 4 };
    return ordem[a.situacao] - ordem[b.situacao];
  });
}

function condutoresDoDetalhe(detalhe: DetalheLocalizacaoLevantamento | null | undefined) {
  const condutores: Array<{ tipo: string; cor: string; quantidade: number }> = [];
  const fases = detalhe?.fases ?? [];
  const condutoresDetalhe = detalhe?.condutores ?? [];
  if (fases.length > 0) {
    for (const fase of fases) {
      if (fase.quantidade > 0) condutores.push({ tipo: `Fase ${fase.nome}`, cor: fase.cor || CORES_PADRAO_CONDUTOR.faseR, quantidade: fase.quantidade });
    }
  }
  for (const condutor of condutoresDetalhe) {
    if (fases.length > 0 && condutor.tipo === "fase") continue;
    if (condutor.quantidade <= 0) continue;
    if (fases.length === 0 && condutor.tipo === "fase" && !condutor.fase && condutor.quantidade > 1 && condutor.quantidade <= 3) {
      const nomes = ["R", "S", "T"];
      const cores = [detalhe?.corFaseR ?? detalhe?.corFase ?? CORES_PADRAO_CONDUTOR.faseR, detalhe?.corFaseS ?? CORES_PADRAO_CONDUTOR.faseS, detalhe?.corFaseT ?? CORES_PADRAO_CONDUTOR.faseT];
      for (let i = 0; i < condutor.quantidade; i++) condutores.push({ tipo: `Fase ${nomes[i]}`, cor: cores[i], quantidade: 1 });
    } else {
      const corPadrao = condutor.tipo === "fase"
        ? detalhe?.corFaseR ?? detalhe?.corFase ?? CORES_PADRAO_CONDUTOR.faseR
        : condutor.tipo === "neutro" ? CORES_PADRAO_CONDUTOR.neutro
          : condutor.tipo === "terra" ? CORES_PADRAO_CONDUTOR.terra
            : condutor.tipo === "retorno" ? CORES_PADRAO_CONDUTOR.retorno
              : "#FFFFFF";
      const tipo = condutor.tipo === "fase" && condutor.fase
        ? `Fase ${condutor.fase}`
        : condutor.tipo === "fase" ? "Fase"
          : condutor.tipo === "neutro" ? "Neutro"
            : condutor.tipo === "terra" ? "Terra"
              : condutor.tipo === "retorno" ? "Retorno" : condutor.tipo;
      condutores.push({
        tipo,
        cor: condutor.cor ?? corPadrao,
        quantidade: condutor.quantidade,
      });
    }
  }
  if (condutores.length === 0) {
    return obterLinhasCondutoresCircuito(detalhe).map((linha) => ({ tipo: linha.rotulo, cor: linha.cor, quantidade: 1 }));
  }
  return condutores;
}

export function resumirQuantitativosPlanta(marcadores: MarcadorPlanta[]): LinhaQuantitativoPlanta[] {
  const linhas = new Map<string, LinhaQuantitativoPlanta>();
  for (const marcador of marcadores) {
    const situacao = situacaoDaTarefa(marcador);
    const detalhe = marcador.localizacao_detalhe;
    if (marcador.localizacao_tipo === "ponto" || marcador.localizacao_tipo === "descida" || marcador.localizacao_tipo === "regiao") {
      const chave = `pino:${situacao}`;
      const linha = linhas.get(chave) ?? { chave, tipo: "Pinos", cor: null, corNome: null, situacao, quantidadePinos: 0, quantidadeCabos: 0, comprimentoMetros: 0 };
      linha.quantidadePinos = (linha.quantidadePinos ?? 0) + 1;
      linhas.set(chave, linha);
      continue;
    }
    if (marcador.localizacao_tipo === "distancia") {
      const comprimento = detalhe?.comprimento ?? 0;
      const chave = `distancia:${situacao}`;
      const linha = linhas.get(chave) ?? { chave, tipo: "Distância linear", cor: null, corNome: null, situacao, quantidadeCabos: 0, comprimentoMetros: 0 };
      linha.comprimentoMetros += comprimento;
      linhas.set(chave, linha);
      continue;
    }
    if (marcador.localizacao_tipo !== "circuito") continue;

    const condutores = condutoresDoDetalhe(detalhe);
    const totalCondutores = condutores.reduce((soma, condutor) => soma + condutor.quantidade, 0);
    const segmentos = detalhe?.segmentos?.filter((segmento) => segmento.pontos.length >= 2) ?? [];
    const segmentosValidos = segmentos.length > 0
      ? segmentos
      : (detalhe?.pontos?.length ?? 0) >= 2
        ? [{ comprimento: detalhe?.comprimento, distanciaCabo: detalhe?.distanciaCabo }]
        : [];
    if (segmentosValidos.length === 0) continue;
    const distanciaCabosTotal = segmentosValidos.reduce((total, segmento) => {
      const comprimento = segmento.comprimento ?? 0;
      return total + (segmento.distanciaCabo ?? comprimento * totalCondutores);
    }, 0);
    for (const condutor of condutores) {
      const chave = `circuito:${condutor.tipo}:${condutor.cor}:${situacao}`;
      const linha = linhas.get(chave) ?? {
        chave,
        tipo: condutor.tipo,
        cor: condutor.cor,
        corNome: obterNomeCorCabo(condutor.cor),
        situacao,
        quantidadeCabos: 0,
        comprimentoMetros: 0,
      };
      linha.quantidadeCabos += condutor.quantidade * segmentosValidos.length;
      linha.comprimentoMetros += totalCondutores > 0
        ? distanciaCabosTotal * condutor.quantidade / totalCondutores
        : 0;
      linhas.set(chave, linha);
    }
  }
  const ordemSituacao: Record<SituacaoTarefa, number> = {
    pendente: 0,
    em_execucao: 1,
    concluido: 2,
    aprovado: 3,
    reprovado: 4,
  };
  return [...linhas.values()].sort((a, b) =>
    a.tipo.localeCompare(b.tipo, "pt-BR") ||
    ordemSituacao[a.situacao] - ordemSituacao[b.situacao] ||
    (a.cor ?? "").localeCompare(b.cor ?? ""),
  );
}

export interface TarefaUrgentePainel {
  id: string;
  titulo: string;
  obra_id: string;
  obra_nome: string;
  prazo: string | null;
  prioridade: "baixa" | "media" | "alta" | "urgente";
  status?: "pendente" | "em_execucao" | "concluido";
  criado_em?: string;
}

export interface GrupoTarefasUrgentes {
  chave: string;
  obraId: string;
  obraNome: string;
  titulo: string;
  quantidade: number;
  concluidas: number;
  emExecucao: number;
  pendentes: number;
  criadaMaisAntiga: string | null;
  criadaMaisRecente: string | null;
  tarefas: TarefaUrgentePainel[];
}

export type OrdenacaoObrasPainel = "completude" | "atrasadas" | "nome";

function normalizarTexto(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

function prioridade(ordem: TarefaUrgentePainel["prioridade"]) {
  return { urgente: 4, alta: 3, media: 2, baixa: 1 }[ordem];
}

export function agruparTarefasUrgentes(tarefas: TarefaUrgentePainel[], hoje: string): GrupoTarefasUrgentes[] {
  const grupos = new Map<string, GrupoTarefasUrgentes>();
  for (const tarefa of tarefas) {
    const nome = normalizarTexto(tarefa.titulo);
    const chave = `${tarefa.obra_id}:${nome}`;
    const grupo = grupos.get(chave) ?? {
      chave,
      obraId: tarefa.obra_id,
      obraNome: tarefa.obra_nome,
      titulo: tarefa.titulo.trim(),
      quantidade: 0,
      concluidas: 0,
      emExecucao: 0,
      pendentes: 0,
      criadaMaisAntiga: tarefa.criado_em ?? null,
      criadaMaisRecente: tarefa.criado_em ?? null,
      tarefas: [],
    };
    grupo.quantidade += 1;
    if (tarefa.status === "concluido") grupo.concluidas += 1;
    else if (tarefa.status === "em_execucao") grupo.emExecucao += 1;
    else grupo.pendentes += 1;
    if (tarefa.criado_em && (!grupo.criadaMaisAntiga || tarefa.criado_em < grupo.criadaMaisAntiga)) grupo.criadaMaisAntiga = tarefa.criado_em;
    if (tarefa.criado_em && (!grupo.criadaMaisRecente || tarefa.criado_em > grupo.criadaMaisRecente)) grupo.criadaMaisRecente = tarefa.criado_em;
    grupo.tarefas.push(tarefa);
    grupos.set(chave, grupo);
  }
  for (const grupo of grupos.values()) {
    grupo.tarefas.sort((a, b) => (a.prazo ?? "9999-12-31").localeCompare(b.prazo ?? "9999-12-31") || prioridade(b.prioridade) - prioridade(a.prioridade) || a.id.localeCompare(b.id));
  }
  return [...grupos.values()].filter((grupo) => grupo.quantidade > grupo.concluidas).sort((a, b) => {
    const tarefaA = a.tarefas.find((tarefa) => tarefa.status !== "concluido")!;
    const tarefaB = b.tarefas.find((tarefa) => tarefa.status !== "concluido")!;
    const atrasoA = tarefaA.prazo !== null && tarefaA.prazo < hoje;
    const atrasoB = tarefaB.prazo !== null && tarefaB.prazo < hoje;
    if (atrasoA !== atrasoB) return atrasoA ? -1 : 1;
    return (tarefaA.prazo ?? "9999-12-31").localeCompare(tarefaB.prazo ?? "9999-12-31") || prioridade(tarefaB.prioridade) - prioridade(tarefaA.prioridade) || a.obraNome.localeCompare(b.obraNome, "pt-BR") || a.titulo.localeCompare(b.titulo, "pt-BR");
  });
}

export type OrdenacaoTarefasUrgentes = "prazo" | "prioridade" | "nome";

export function ordenarTarefasUrgentes(
  grupos: GrupoTarefasUrgentes[],
  ordenar: OrdenacaoTarefasUrgentes = "prazo",
  hoje: string,
) {
  return [...grupos].sort((a, b) => {
    const tarefaA = a.tarefas.find((tarefa) => tarefa.status !== "concluido")!;
    const tarefaB = b.tarefas.find((tarefa) => tarefa.status !== "concluido")!;
    if (ordenar === "prioridade") {
      return prioridade(tarefaB.prioridade) - prioridade(tarefaA.prioridade)
        || (tarefaA.prazo ?? "9999-12-31").localeCompare(tarefaB.prazo ?? "9999-12-31")
        || a.obraNome.localeCompare(b.obraNome, "pt-BR")
        || a.titulo.localeCompare(b.titulo, "pt-BR");
    }
    if (ordenar === "nome") {
      return a.obraNome.localeCompare(b.obraNome, "pt-BR")
        || a.titulo.localeCompare(b.titulo, "pt-BR");
    }
    const atrasoA = tarefaA.prazo !== null && tarefaA.prazo < hoje;
    const atrasoB = tarefaB.prazo !== null && tarefaB.prazo < hoje;
    return Number(atrasoB) - Number(atrasoA)
      || (tarefaA.prazo ?? "9999-12-31").localeCompare(tarefaB.prazo ?? "9999-12-31")
      || prioridade(tarefaB.prioridade) - prioridade(tarefaA.prioridade)
      || a.obraNome.localeCompare(b.obraNome, "pt-BR")
      || a.titulo.localeCompare(b.titulo, "pt-BR");
  });
}

export function ordenarObrasCompletude<T extends { id: string; nome: string; percentualTarefas: number; tarefasAtrasadas: number }>(obras: T[], ordenar: OrdenacaoObrasPainel = "completude"): T[] {
  return [...obras].sort((a, b) => {
    if (ordenar === "atrasadas") return b.tarefasAtrasadas - a.tarefasAtrasadas || b.percentualTarefas - a.percentualTarefas || a.nome.localeCompare(b.nome, "pt-BR");
    if (ordenar === "nome") return a.nome.localeCompare(b.nome, "pt-BR");
    return b.percentualTarefas - a.percentualTarefas || b.tarefasAtrasadas - a.tarefasAtrasadas || a.nome.localeCompare(b.nome, "pt-BR");
  });
}

export function agruparMarcadoresPorNome<T extends { titulo: string }>(marcadores: T[]) {
  const grupos = new Map<string, { chave: string; titulo: string; quantidade: number; marcadores: T[] }>();
  for (const marcador of marcadores) {
    const titulo = marcador.titulo.trim();
    const chave = normalizarTexto(titulo);
    const grupo = grupos.get(chave) ?? { chave, titulo, quantidade: 0, marcadores: [] };
    grupo.quantidade += 1;
    grupo.marcadores.push(marcador);
    grupos.set(chave, grupo);
  }
  return [...grupos.values()];
}

function detalhe(marcador: { localizacao_detalhe?: DetalheLocalizacaoLevantamento | null }) {
  return marcador.localizacao_detalhe;
}

export function resumirGeometriasPlanta(marcadores: Array<Omit<MarcadorPlanta, "localizacao_detalhe"> & { localizacao_detalhe?: DetalheLocalizacaoLevantamento | null }>) {
  let distanciaMetros = 0;
  let comprimentoCircuitosMetros = 0;
  let quantidadeCabos = 0;
  let comprimentoCabosMetros = 0;
  for (const marcador of marcadores) {
    const info = detalhe(marcador);
    if (marcador.localizacao_tipo === "distancia") distanciaMetros += info?.comprimento ?? 0;
    if (marcador.localizacao_tipo !== "circuito") continue;
    const segmentos = info?.segmentos?.filter((segmento) => segmento.pontos.length >= 2) ?? [];
    const segmentosValidos = segmentos.length > 0 ? segmentos : (info?.pontos?.length ?? 0) >= 2 ? [{ pontos: info!.pontos!, comprimento: info?.comprimento, distanciaCabo: undefined }] : [];
    const quantidadeCondutores = estimarQuantidadeCabosCircuito(info);

    comprimentoCircuitosMetros += segmentosValidos.reduce((soma, segmento) => soma + (segmento.comprimento ?? 0), 0);
    comprimentoCabosMetros += segmentosValidos.reduce((soma, segmento) => soma + (segmento.distanciaCabo ?? (segmento.comprimento ?? 0) * quantidadeCondutores), 0);
    quantidadeCabos += quantidadeCondutores * segmentosValidos.length;
  }
  return { distanciaMetros, comprimentoCircuitosMetros, quantidadeCabos, comprimentoCabosMetros };
}
