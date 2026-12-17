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
}: {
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
  const [lista, nuvem] = await Promise.all([
    consultarRevisoes(obra.id).catch(() => undefined),
    listarModelos(obra.id).catch(() => null),
  ]);
  const revisoes =
    lista?.map((r) => {
      const { storage_path, ...dto } = r;
      void storage_path;
      return dto;
    }) ?? [];
  return (
    <ConsultaLocal
      key={user.id + ":" + obra.id}
      nuvem={nuvem}
      revisoes={revisoes}
      indisponivel={lista === undefined}
      obra={obra}
      escopo={user.id + ":" + obra.id}
    />
  );
}
