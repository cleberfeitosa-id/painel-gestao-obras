import { BUCKET_PLANTAS, urlsAssinadas } from "@/lib/armazenamento";
import { apresentarPlantas } from "@/lib/painel/titulos-plantas";
import { createClient } from "@/lib/supabase/server";
import {
  ListaLevantamentos,
  type LevantamentoComRelacoes,
} from "@/components/levantamento/lista-levantamentos";
import type {
  ObraRow,
  PlantaCalibracaoRow,
  PlantaRow,
} from "@/lib/supabase/database.types";

interface LevantamentoPageProps {
  searchParams: Promise<{
    obra?: string;
  }>;
}

export default async function LevantamentoPage({
  searchParams,
}: LevantamentoPageProps) {
  const params = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [
    { data: perfil },
    { data: obrasData },
    { data: plantasData },
    { data: levantamentosData },
    { data: calibracoesData },
  ] = await Promise.all([
    user
      ? supabase.from("perfis").select("papel").eq("id", user.id).single()
      : Promise.resolve({ data: null }),
    supabase.from("obras").select("*").order("nome"),
    supabase.from("plantas").select("*").order("nome"),
    supabase
      .from("levantamentos")
      .select("*, obras(id, nome), plantas(id, nome, total_paginas)")
      .order("atualizado_em", { ascending: false }),
    supabase.from("planta_calibracoes").select("*"),
  ]);

  const obras = (obrasData ?? []) as ObraRow[];
  const plantas = apresentarPlantas((plantasData ?? []) as PlantaRow[]);
  const usados = new Set(levantamentosData?.map((l) => l.planta_id));
  const caminhos = plantas
    .filter((p) => usados.has(p.id))
    .map((p) => p.arquivo_path);
  const urls = await urlsAssinadas(BUCKET_PLANTAS, [
    ...new Set(caminhos),
  ]).catch(() => new Map<string, string>());
  const porId = new Map(plantas.map((p) => [p.id, p]));
  const levantamentos = (levantamentosData ?? []).map((l) => {
    const p = porId.get(l.planta_id);
    return {
      ...l,
      tituloPlanta: p?.nome,
      urlPdf: p ? urls.get(p.arquivo_path) : undefined,
    };
  }) as LevantamentoComRelacoes[];
  const calibracoes = (calibracoesData ?? []) as PlantaCalibracaoRow[];
  const podeEditar = perfil?.papel === "admin" || perfil?.papel === "gestor";

  return (
    <ListaLevantamentos
      levantamentos={levantamentos}
      obras={obras}
      plantas={plantas}
      calibracoes={calibracoes}
      obraFiltroId={params.obra}
      podeEditar={podeEditar}
    />
  );
}
