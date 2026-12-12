import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import { acessoRevisoes, esquemaRevisao } from "@/features/bim/relatorio";

// O candidato 0053 concede leitura BIM somente ao servidor. Conferir a obra
// com a sessao humana e exigir o par explicitamente habilitado no piloto.
export async function consultarRevisoes(obra: string, revisao?: string) {
  if (!process.env.BIM_REVISORES || !visualizadorAtivo(obra)) return null;
  const sessao = await createClient();
  const {
    data: { user },
  } = await sessao.auth.getUser();
  if (!user || !acessoRevisoes(obra, user.id)) return null;
  const { data: permitida } = await sessao
    .from("obras")
    .select("id")
    .eq("id", obra)
    .single();
  if (permitida?.id !== obra) return null;
  // O schema candidato ainda nao integra os tipos gerados. Validar o DTO na fronteira.
  const servidor: SupabaseClient = createAdminClient();
  let consulta = servidor
    .from("bim_revisoes")
    .select(
      "id,modelo_id,obra_id,nome_arquivo,sequencia,status,relatorio_validacao,tamanho_bytes,checksum_sha256,storage_path",
    )
    .eq("obra_id", obra)
    .in("status", ["ready", "ready_with_warnings"]);
  if (revisao) consulta = consulta.eq("id", revisao);
  const { data, error } = await consulta
    .order("processado_em", { ascending: false })
    .limit(100);
  if (error) throw Error("Revisoes indisponiveis");
  return esquemaRevisao
    .array()
    .parse(data)
    .filter((r) => r.obra_id === obra && (!revisao || r.id === revisao));
}
