import type { TarefaRow, TipoAnexo } from "@/lib/supabase/database.types";

export function evidenciasObrigatorias(
  tarefa: Pick<TarefaRow, "exige_foto" | "exige_video" | "exige_arquivo">,
  anexos: { tipo: TipoAnexo }[],
) {
  const tipos = new Set(anexos.map((a) => a.tipo));
  return [
    { rotulo: "Foto", exigido: tarefa.exige_foto, presente: tipos.has("imagem") },
    { rotulo: "Vídeo", exigido: tarefa.exige_video, presente: tipos.has("video") },
    { rotulo: "Arquivo", exigido: tarefa.exige_arquivo, presente: tipos.has("arquivo") },
  ].filter((r) => r.exigido);
}

export function etapaTarefa(tarefa: Pick<TarefaRow, "status" | "aprovacao">) {
  if (tarefa.aprovacao === "aprovado") return "aprovada";
  if (tarefa.status === "concluido") return "revisao";
  if (tarefa.aprovacao === "reprovado") return "correcao";
  return tarefa.status === "pendente" ? "inicio" : "execucao";
}
