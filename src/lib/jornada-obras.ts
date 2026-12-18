// O retorno so descreve navegacao; nunca autoriza a leitura da obra ou tarefa.
export function comRetorno(destino: string, origem: string) {
  const [rota, consulta] = destino.split("?");
  const params = new URLSearchParams(consulta);
  params.set("voltar", origem);
  return `${rota}?${params}`;
}

export function retornoJornada(valor: unknown, destinos: readonly string[]) {
  if (typeof valor !== "string" || /[\p{Cc}\\#]/u.test(valor)) return null;
  const [rota] = valor.split("?");
  if (!destinos.includes(rota)) return null;
  const url = new URL(valor, "https://painel.invalid");
  if (url.pathname !== rota) return null;
  url.searchParams.delete("_rsc");
  return url.pathname + url.search;
}

export const FILTROS_TAREFAS = [
  "busca",
  "obra",
  "responsavel",
  "supervisor",
  "executor",
  "status",
  "prioridade",
  "prazo",
  "planta",
  "pagina",
  "tag",
  "localizacao",
  "medicao",
  "ordenar",
];

export function atualizarFiltrosTarefas(
  atuais: Pick<URLSearchParams, "get">,
  mudancas: Record<string, string>,
) {
  const params = new URLSearchParams();
  for (const chave of FILTROS_TAREFAS) {
    if (chave === "medicao" && mudancas.obra !== undefined) continue;
    if (chave === "pagina" && mudancas.planta !== undefined && mudancas.planta !== atuais.get("planta"))
      continue;
    const valor = mudancas[chave] ?? atuais.get(chave);
    if (valor) params.set(chave, valor);
  }
  const voltar = atuais.get("voltar");
  if (voltar && (mudancas.obra === undefined || voltar === "/painel")) params.set("voltar", voltar);
  return params.size ? `/tarefas?${params}` : "/tarefas";
}

export function escopoSelecao<T extends { id: string }>(tarefas: T[], selecionadas: Set<string>) {
  const noFiltro = tarefas.filter((t) => selecionadas.has(t.id));
  return {
    noFiltro,
    fora: selecionadas.size - noFiltro.length,
    todas: tarefas.length > 0 && tarefas.length === noFiltro.length,
  };
}
