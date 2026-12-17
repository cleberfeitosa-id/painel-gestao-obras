import { apresentarPlantas } from "@/lib/painel/titulos-plantas";
import Link from "next/link";
import { ChevronRight, FileText, Folder, FolderTree } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { urlsAssinadas, BUCKET_PLANTAS } from "@/lib/armazenamento";
import { montarResumoPlantas } from "@/lib/painel/plantas";
import type { TarefaResumoPlanta } from "@/lib/painel/plantas";
import { hojeChave } from "@/lib/datas";
import { buscarTodasLinhas } from "@/lib/supabase/paginacao";
import { Botao, Cartao, CartaoConteudo, EstadoVazio } from "@/components/ui";
import type { PlantaRow } from "@/lib/supabase/database.types";
import { CartaoPlantaPainel } from "@/components/plantas/cartao-planta-painel";
import { EditarPastasPlanta } from "@/components/plantas/editar-pastas-planta";
import { organizarPlantasEmPastas } from "@/lib/painel/pastas";
import type { PlantaPainelCard } from "@/components/plantas/cartao-planta-painel";

type PlantaComObra = PlantaRow &
  Omit<PlantaPainelCard, "obraNome"> & {
    obras: { id: string; nome: string } | null;
    obraNome: string;
  };

export default async function PlantasPage({
  searchParams,
}: {
  searchParams: Promise<{ obra?: string }>;
}) {
  const selecionada = (await searchParams).obra;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: perfil } = user
    ? await supabase
        .from("perfis")
        .select("papel,ativo")
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };
  const editar =
    perfil?.ativo && (perfil.papel === "admin" || perfil.papel === "gestor");
  const { data } = await supabase
    .from("plantas")
    .select("*, obras(id, nome)")
    .order("criado_em", { ascending: false });

  const plantasDb = (data ?? []) as Array<
    PlantaRow & { obras: { id: string; nome: string } | null }
  >;
  const [tarefasResult, urls] = await Promise.all([
    plantasDb.length > 0
      ? buscarTodasLinhas(
          supabase
            .from("tarefas")
            .select(
              "id, planta_id, pagina, titulo, status, aprovacao, localizacao_tipo, ponto_x, ponto_y, regiao, localizacao_detalhe, prazo",
            )
            .in(
              "planta_id",
              plantasDb.map((planta) => planta.id),
            ),
        )
      : Promise.resolve({ data: [] }),
    urlsAssinadas(
      BUCKET_PLANTAS,
      plantasDb.map((planta) => planta.arquivo_path),
    ),
  ]);
  const resumos = montarResumoPlantas(
    (tarefasResult.data ?? []) as unknown as TarefaResumoPlanta[],
    hojeChave(),
  );
  const porPlanta = new Map(
    plantasDb.map((planta) => {
      const paginas = resumos.filter((resumo) => resumo.plantaId === planta.id);
      const selecionada = [...paginas].sort(
        (a, b) =>
          b.marcadores.length - a.marcadores.length ||
          b.total - a.total ||
          a.pagina - b.pagina,
      )[0];
      const total = paginas.reduce((soma, pagina) => soma + pagina.total, 0);
      const concluidas = paginas.reduce(
        (soma, pagina) => soma + pagina.concluidas,
        0,
      );
      const obra = planta.obras;
      return [
        planta.id,
        {
          ...planta,
          obras: obra,
          urlPdf: urls.get(planta.arquivo_path) ?? null,
          total,
          concluidas,
          emExecucao: paginas.reduce(
            (soma, pagina) => soma + pagina.emExecucao,
            0,
          ),
          pendentes: paginas.reduce(
            (soma, pagina) => soma + pagina.pendentes,
            0,
          ),
          atrasadas: paginas.reduce(
            (soma, pagina) => soma + pagina.atrasadas,
            0,
          ),
          percentual: total > 0 ? Math.round((concluidas / total) * 100) : 0,
          paginaPreview: selecionada,
        } as PlantaComObra,
      ] as const;
    }),
  );
  const plantas = apresentarPlantas([...porPlanta.values()]);
  const opcoesDisciplinas = [
    ...new Set(
      plantas
        .map((planta) => planta.disciplina?.trim())
        .filter(
          (valor): valor is string =>
            Boolean(valor) && valor !== "A classificar",
        ),
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const opcoesSubdisciplinas = [
    ...new Set(
      plantas
        .map((planta) => planta.subdisciplina?.trim())
        .filter((valor): valor is string => Boolean(valor)),
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const plantasPorPasta = plantas.map((planta) => ({
    ...planta,
    obraNome: planta.obras?.nome ?? "Obra",
    disciplina: planta.disciplina,
    subdisciplina: planta.subdisciplina,
  }));
  const pastas = organizarPlantasEmPastas(plantasPorPasta);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-superficie-900">Plantas</h1>
        <p className="mt-1 text-sm text-superficie-500">
          Todas as plantas em PDF enviadas para as obras.
        </p>
      </div>

      {plantas.length === 0 ? (
        <Cartao>
          <CartaoConteudo>
            <EstadoVazio
              icone={<FileText className="h-8 w-8" />}
              titulo="Nenhuma planta enviada"
              descricao="O envio é feito dentro de cada obra. Abra uma obra e use “Enviar plantas”."
              acao={
                <Link href="/obras">
                  <Botao variante="primario">Ir para obras</Botao>
                </Link>
              }
            />
          </CartaoConteudo>
        </Cartao>
      ) : (
        <div className="space-y-6">
          {pastas.map((obra) => (
            <Cartao key={obra.id}>
              <details
                id={"obra-" + obra.id}
                open={selecionada === obra.id}
                className="group scroll-mt-24"
              >
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-6 py-4">
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-superficie-500 transition-transform group-open:rotate-90"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 text-lg font-semibold text-superficie-900">
                    {obra.nome}
                  </span>
                  <span className="text-xs text-superficie-500">
                    {obra.disciplinas.reduce(
                      (total, disciplina) =>
                        total +
                        disciplina.subdisciplinas.reduce(
                          (soma, subdisciplina) =>
                            soma + subdisciplina.plantas.length,
                          0,
                        ),
                      0,
                    )}{" "}
                    plantas
                  </span>
                </summary>
                <CartaoConteudo className="space-y-4 border-t border-borda">
                  {obra.disciplinas.map((disciplina) => (
                    <details
                      key={disciplina.nome}
                      open
                      className="rounded-lg border border-borda bg-superficie-50/60"
                    >
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 font-medium text-superficie-800">
                        <FolderTree
                          className="h-4 w-4 text-azul-600"
                          aria-hidden="true"
                        />
                        <span>{disciplina.nome}</span>
                        <span className="text-xs text-superficie-500">
                          {disciplina.subdisciplinas.reduce(
                            (total, pasta) => total + pasta.plantas.length,
                            0,
                          )}
                        </span>
                      </summary>
                      <div className="space-y-4 border-t border-borda p-4">
                        {disciplina.subdisciplinas.map((subdisciplina) => (
                          <details
                            key={
                              subdisciplina.nome === "Sem subdisciplina"
                                ? "Pranchas"
                                : subdisciplina.nome
                            }
                            open
                          >
                            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-medium text-superficie-700">
                              <Folder
                                className="h-4 w-4 text-ambar-600"
                                aria-hidden="true"
                              />
                              {subdisciplina.nome}
                              <span className="text-xs text-superficie-500">
                                {subdisciplina.plantas.length}
                              </span>
                            </summary>
                            <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                              {subdisciplina.plantas.map((planta) => {
                                const pagina =
                                  planta.paginaPreview?.pagina ?? 1;
                                return (
                                  <CartaoPlantaPainel
                                    key={planta.id}
                                    original={planta.nomeOriginal}
                                    planta={planta}
                                    pagina={pagina}
                                    href={`/obras/${planta.obra_id}/plantas/${planta.id}?pagina=${pagina}`}
                                    acao={
                                      editar && (
                                        <EditarPastasPlanta
                                          titulo={planta.nome}
                                          original={planta.nomeOriginal}
                                          plantaId={planta.id}
                                          disciplina={
                                            porPlanta.get(planta.id)
                                              ?.disciplina ?? null
                                          }
                                          subdisciplina={planta.subdisciplina}
                                          opcoesDisciplinas={opcoesDisciplinas}
                                          opcoesSubdisciplinas={
                                            opcoesSubdisciplinas
                                          }
                                        />
                                      )
                                    }
                                  />
                                );
                              })}
                            </div>
                          </details>
                        ))}
                      </div>
                    </details>
                  ))}
                </CartaoConteudo>
              </details>
            </Cartao>
          ))}
        </div>
      )}
    </div>
  );
}
