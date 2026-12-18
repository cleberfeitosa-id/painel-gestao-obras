import { createClient } from "@/lib/supabase/server";

export async function perfilJornada() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = user
    ? await supabase.from("perfis").select("papel, ativo, pode_editar_financeiro").eq("id", user.id).single()
    : { data: null };
  const eAdmin = !!perfil?.ativo && perfil.papel === "admin";
  const eGestor = eAdmin || (!!perfil?.ativo && perfil.papel === "gestor");
  return {
    id: perfil?.ativo ? (user?.id ?? "") : "",
    eAdmin,
    eGestor,
    financeiro: eAdmin || (eGestor && perfil?.pode_editar_financeiro === true),
  };
}
