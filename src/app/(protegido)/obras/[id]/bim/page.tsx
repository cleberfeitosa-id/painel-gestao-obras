import { z } from "zod";
import { ancoraIfc } from "@/features/bim/selecao-integrada";
import { listarModelos } from "@/app/(protegido)/obras/[id]/bim/acoes";
import { consultarRevisoes } from "@/features/bim/repositorio-revisoes";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ConsultaLocal from "@/features/bim/consulta-local";
import "./ifc.css";
import "./orcamento.css";

export default async function ModeloIfc({
  params,
  searchParams,
}: {
  searchParams: Promise<{ tarefaIfc?: string }>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!visualizadorAtivo(id)) notFound();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: obra } = await supabase
    .from("obras")
    .select("id,nome")
    .eq("id", id)
    .single();
  if (!obra) notFound();
  const [lista, nuvem, plantas] = await Promise.all([
    consultarRevisoes(obra.id).catch(() => undefined),
    listarModelos(obra.id).catch(() => null),
    supabase
      .from("plantas")
      .select("id,nome")
      .eq("obra_id", obra.id)
      .order("nome"),
  ]);
  const tarefa = z.uuid().safeParse((await searchParams).tarefaIfc);
  const perfilLocal = !nuvem
    ? (
        await supabase
          .from("perfis")
          .select("papel,ativo")
          .eq("id", user.id)
          .maybeSingle()
      ).data
    : null;
  const podeGerir =
    nuvem?.podeEnviar ??
    (!!perfilLocal?.ativo &&
      (perfilLocal.papel === "admin" || perfilLocal.papel === "gestor"));
  const [equipe, origem] = await Promise.all([
    podeGerir
      ? supabase
          .from("perfis")
          .select("id,nome")
          .eq("ativo", true)
          .order("nome")
      : null,
    tarefa.success
      ? supabase
          .from("tarefas")
          .select("id,titulo,ancora_ifc,exige_foto,status,responsavel_id")
          .eq("obra_id", id)
          .eq("id", tarefa.data)
          .maybeSingle()
      : null,
  ]);
  const ancora = ancoraIfc.safeParse(origem?.data?.ancora_ifc);
  const foto =
    origem?.data?.exige_foto && origem.data.responsavel_id === user.id
      ? await supabase
          .from("tarefa_anexos")
          .select("id")
          .eq("tarefa_id", origem.data.id)
          .eq("tipo", "imagem")
          .limit(1)
      : null;
  const revisoes =
    lista?.map((r) => {
      const { storage_path, ...dto } = r;
      void storage_path;
      return dto;
    }) ?? [];
  return (
    <ConsultaLocal
      key={user.id + ":" + obra.id + ":" + (origem?.data?.id ?? "")}
      podeGerir={podeGerir}
      equipe={equipe?.data ?? []}
      retomar={
        ancora.success && origem?.data
          ? {
              id: origem.data.id,
              titulo: origem.data.titulo,
              ancora: ancora.data,
              campo: {
                responsavel: origem.data.responsavel_id === user.id,
                exigeFoto: origem.data.exige_foto,
                foto: !!foto?.data?.length,
                concluida: origem.data.status === "concluido",
              },
            }
          : undefined
      }
      plantas={plantas.data ?? []}
      nuvem={nuvem}
      revisoes={revisoes}
      indisponivel={lista === undefined}
      obra={obra}
      escopo={user.id + ":" + obra.id}
    />
  );
}
