import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ConsultaLocal from "@/features/bim/consulta-local";
import "./ifc.css";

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
  return <ConsultaLocal obra={obra} escopo={user.id + ":" + obra.id} />;
}
