import { perfilJornada } from "@/lib/perfil-jornada";
import { FalhaConsulta, LinkJornada, RetomarPosicao, VoltarJornada } from "@/components/obras/jornada";
import { MODULOS_OBRA, destinoModulo, moduloObra } from "@/lib/navegacao";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import { retornoJornada } from "@/lib/jornada-obras";
import { buscarTodasLinhas } from "@/lib/supabase/paginacao";
import Link from "next/link";
import { HardHat, Plus, MapPin, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { STATUS_OBRA } from "@/lib/domain/rotulos";
import { Cartao, CartaoConteudo, Etiqueta, EstadoVazio, Avatar } from "@/components/ui";
import { FiltrosObras } from "@/components/obras/filtros-obras";
import type { ObraRow, PerfilRow, StatusObra } from "@/lib/supabase/database.types";

interface ObraComDados
  extends Pick<ObraRow, "id" | "nome" | "codigo" | "status" | "cliente" | "cidade" | "estado"> {
  responsavel: Pick<PerfilRow, "id" | "nome"> | null;
}

async function buscarObras(status?: StatusObra, busca?: string) {
  const supabase = await createClient();

  let query = supabase
    .from("obras")
    .select(
      "id, nome, codigo, status, cliente, cidade, estado, responsavel:perfis!obras_responsavel_id_fkey(id, nome)",
    )
    .order("criado_em", { ascending: false })
    .order("id");

  if (status) {
    query = query.eq("status", status);
  }

  if (busca) {
    const termo = busca.replace(/["\\%_]/g, (c) => `\\${c}`);
    query = query.or(`nome.ilike."%${termo}%",codigo.ilike."%${termo}%",cliente.ilike."%${termo}%"`);
  }

  const { data, error } = await buscarTodasLinhas(query);
  if (error) return null;
  return (data ?? []) as ObraComDados[];
}

async function buscarContagemTarefas(obraIds: string[]) {
  if (obraIds.length === 0) return new Map<string, { abertas: number; total: number }>();

  const supabase = await createClient();
  const { data, error } = await buscarTodasLinhas(
    supabase.from("tarefas").select("obra_id, status").in("obra_id", obraIds).order("id"),
  );
  if (error) return null;

  const mapa = new Map<string, { abertas: number; total: number }>();
  for (const tarefa of data ?? []) {
    const atual = mapa.get(tarefa.obra_id) ?? { abertas: 0, total: 0 };
    atual.total += 1;
    if (tarefa.status !== "concluido") atual.abertas += 1;
    mapa.set(tarefa.obra_id, atual);
  }
  return mapa;
}

export default async function ObrasPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; busca?: string; modulo?: string; voltar?: string }>;
}) {
  const params = await searchParams;
  const statusValido: StatusObra[] = ["planejamento", "em_andamento", "pausada", "concluida"];
  const status = statusValido.includes(params.status as StatusObra)
    ? (params.status as StatusObra)
    : undefined;
  const busca = typeof params.busca === "string" ? params.busca : undefined;
  const modulo = moduloObra(params.modulo);
  const destino = modulo && MODULOS_OBRA[modulo];
  const voltar = retornoJornada(params.voltar, ["/painel"]);
  const [resultado, { eGestor }] = await Promise.all([buscarObras(status, busca), perfilJornada()]);
  const obras = modulo === "bim" ? resultado?.filter((obra) => visualizadorAtivo(obra.id)) : resultado;
  const contagens = !modulo && obras ? await buscarContagemTarefas(obras.map((o) => o.id)) : null;
  const temFiltros = Boolean(status || busca);

  const novaObra = eGestor && !modulo && (
    <Link
      href="/obras/nova"
      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-azul-600 px-4 text-sm font-medium text-white hover:bg-azul-700"
    >
      <Plus aria-hidden className="size-4" /> Nova obra
    </Link>
  );

  return (
    <div className="space-y-5">
      <RetomarPosicao />
      {voltar && <VoltarJornada href={voltar}>Voltar ao painel</VoltarJornada>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">{destino ?? "Obras"}</h1>
          <p className="mt-1 text-sm text-superficie-600">
            {destino
              ? `Escolha uma obra para abrir ${destino}.`
              : "Encontre uma obra para acompanhar as tarefas e as plantas."}
          </p>
        </div>
        {novaObra}
      </div>

      <Cartao className="shadow-none">
        <CartaoConteudo className="p-4">
          <FiltrosObras key={`${modulo}:${busca ?? ""}`} />
        </CartaoConteudo>
      </Cartao>

      {!modulo && obras && !contagens && <FalhaConsulta>Contagem de tarefas indisponível.</FalhaConsulta>}
      {!obras ? (
        <FalhaConsulta>Não foi possível consultar as obras. Seus filtros foram mantidos.</FalhaConsulta>
      ) : obras.length === 0 ? (
        <Cartao>
          <EstadoVazio
            icone={<HardHat aria-hidden className="size-8" />}
            titulo={temFiltros ? "Nenhuma obra encontrada" : "Nenhuma obra disponível"}
            descricao={
              temFiltros
                ? "Ajuste a busca ou limpe os filtros para ver outras obras."
                : modulo === "bim"
                  ? "Não há obras disponíveis para o Modelo IFC neste acesso. Consulte a gestão."
                  : novaObra
                    ? "Cadastre uma obra para acompanhar tarefas e plantas."
                    : "Peça à gestão que confira seu acesso."
            }
          />
        </Cartao>
      ) : (
        <>
          <p role="status" className="text-sm font-medium text-superficie-600">
            {obras.length === 1 ? "1 obra encontrada" : `${obras.length} obras encontradas`}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {obras.map((obra) => {
              const contagem = contagens?.get(obra.id);
              const statusInfo = STATUS_OBRA[obra.status];
              return (
                <LinkJornada
                  key={obra.id}
                  href={modulo ? destinoModulo(modulo, obra.id) : `/obras/${obra.id}`}
                  prefetch={modulo === "bim" ? false : undefined}
                  className="group min-w-0 rounded-xl"
                >
                  <Cartao className="h-full shadow-none transition-colors group-hover:border-azul-300">
                    <CartaoConteudo className="flex h-full flex-col gap-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words text-base font-semibold text-superficie-900">
                            {obra.nome}
                          </p>
                          {obra.codigo && (
                            <p className="mt-0.5 text-xs text-superficie-500">{obra.codigo}</p>
                          )}
                        </div>
                        <Etiqueta className={statusInfo.classe}>{statusInfo.rotulo}</Etiqueta>
                      </div>

                      {obra.cliente && <p className="text-sm text-superficie-600">{obra.cliente}</p>}

                      {(obra.cidade || obra.estado) && (
                        <p className="flex items-center gap-1.5 text-xs text-superficie-500">
                          <MapPin className="h-3.5 w-3.5" />
                          {[obra.cidade, obra.estado].filter(Boolean).join(" - ")}
                        </p>
                      )}

                      <div className="mt-auto flex flex-wrap gap-2 items-center justify-between border-t border-borda pt-3">
                        <div className="flex items-center gap-2">
                          {obra.responsavel ? (
                            <>
                              <Avatar nome={obra.responsavel.nome} tamanho="sm" />
                              <span className="text-xs text-superficie-600">{obra.responsavel.nome}</span>
                            </>
                          ) : (
                            <span className="text-xs text-superficie-500">Sem responsável</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {destino && (
                            <span className="text-sm font-medium text-azul-700">Abrir {destino}</span>
                          )}
                          {contagens && (
                            <span className="text-xs text-superficie-500">
                              {contagem?.abertas ?? 0}/{contagem?.total ?? 0} tarefas abertas
                            </span>
                          )}
                          <ArrowRight aria-hidden className="size-4 text-azul-700" />
                        </div>
                      </div>
                    </CartaoConteudo>
                  </Cartao>
                </LinkJornada>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
