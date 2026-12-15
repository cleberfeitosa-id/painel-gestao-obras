import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import FormularioSenha from "./formulario";

export default async function DefinirSenhaPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) redirect("/auth/confirmar");
  return <FormularioSenha email={user.email} id={user.id} />;
}
