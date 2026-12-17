import { ExcluirUsuario } from "@/components/usuarios/excluir-usuario";
import { AcoesAcesso } from "@/components/usuarios/acoes-acesso";
import { limiteEnvioExpirado, EMAIL_MASTER } from "@/lib/acesso";
import { createAdminClient } from "@/lib/supabase/admin";
import { ShieldAlert, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PAPEL_USUARIO } from "@/lib/domain/rotulos";
import {
  Cartao,
  CartaoConteudo,
  Etiqueta,
  EstadoVazio,
  Avatar,
  Tabela,
  Cabecalho,
  LinhaCabecalho,
  CelulaCabecalho,
  Corpo,
  Linha,
  Celula,
} from "@/components/ui";
import { EditarPapel } from "@/components/usuarios/editar-papel";
import { ConvidarUsuario } from "@/components/usuarios/convidar-usuario";
import type { PerfilRow } from "@/lib/supabase/database.types";

async function buscarPerfilAtual() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data } = await supabase
    .from("perfis")
    .select("*")
    .eq("id", user.id)
    .single();

  return data as PerfilRow | null;
}

async function buscarUsuarios() {
  const supabase = await createClient();
  const { data } = await supabase.from("perfis").select("*").order("nome");
  return (data ?? []) as PerfilRow[];
}

export default async function UsuariosPage() {
  const perfilAtual = await buscarPerfilAtual();

  if (!perfilAtual?.ativo || perfilAtual.papel !== "admin") {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">Usuários</h1>
          <p className="mt-1 text-sm text-superficie-500">
            Gerenciamento de acesso ao sistema.
          </p>
        </div>
        <Cartao>
          <EstadoVazio
            icone={<ShieldAlert className="h-8 w-8" />}
            titulo="Acesso restrito"
            descricao="Somente administradores podem visualizar e gerenciar os usuarios do sistema."
          />
        </Cartao>
      </div>
    );
  }

  const [usuarios, { data: pedidos, error }] = await Promise.all([
    buscarUsuarios(),
    createAdminClient()
      .from("solicitacoes_acesso")
      .select("id, nome, email, cargo, telefone, estado, atualizado_em")
      .in("estado", ["pendente", "enviando"])
      .order("criado_em"),
  ]);
  const limite = limiteEnvioExpirado();

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-superficie-900">Usuários</h1>
          <p className="mt-1 text-sm text-superficie-500">
            Gerencie os acessos e papéis da equipe. Para excluir uma conta sem
            histórico, desative-a primeiro.
          </p>
        </div>
        <ConvidarUsuario />
      </div>

      {error ? (
        <p role="alert" className="text-perigo">
          Não foi possível consultar as solicitações de acesso.
        </p>
      ) : (
        <Cartao>
          <CartaoConteudo className="space-y-3">
            <h2 className="font-semibold">
              Solicitações de acesso ({pedidos.length})
            </h2>
            <p className="text-sm text-superficie-600">
              {pedidos.length
                ? "Confira os dados antes de aprovar. O convite dará acesso como colaborador."
                : "Nenhuma solicitação pendente."}
            </p>
            {pedidos.map((pedido) => (
              <div
                key={pedido.id}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-borda pt-3"
              >
                <div className="min-w-0 break-words text-sm">
                  <strong>{pedido.nome}</strong>
                  <p>{pedido.email}</p>
                  <p>
                    {[pedido.cargo, pedido.telefone]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {pedido.estado === "enviando" &&
                Date.parse(pedido.atualizado_em) > Date.parse(limite) ? (
                  <span>Enviando convite…</span>
                ) : (
                  <AcoesAcesso id={pedido.id} tipo="pedido" />
                )}
              </div>
            ))}
          </CartaoConteudo>
        </Cartao>
      )}

      {usuarios.length === 0 ? (
        <Cartao>
          <EstadoVazio
            icone={<Users className="h-8 w-8" />}
            titulo="Nenhum usuario cadastrado"
            descricao="Os perfis dos usuarios aparecerao aqui a medida que forem criados."
          />
        </Cartao>
      ) : (
        <Cartao>
          <CartaoConteudo className="p-0">
            <Tabela className="min-w-full max-xl:block">
              <Cabecalho className="max-xl:sr-only">
                <LinhaCabecalho>
                  <CelulaCabecalho>Usuário</CelulaCabecalho>
                  <CelulaCabecalho>Cargo</CelulaCabecalho>
                  <CelulaCabecalho>Telefone</CelulaCabecalho>
                  <CelulaCabecalho>Papel</CelulaCabecalho>
                  <CelulaCabecalho>Status</CelulaCabecalho>
                  <CelulaCabecalho className="text-right">
                    Ações
                  </CelulaCabecalho>
                </LinhaCabecalho>
              </Cabecalho>
              <Corpo className="max-xl:block">
                {usuarios.map((usuario) => (
                  <Linha
                    key={usuario.id}
                    className="max-xl:grid max-xl:gap-2 max-xl:p-4 md:max-xl:grid-cols-2 max-xl:[&>td]:block max-xl:[&>td]:min-w-0 max-xl:[&>td]:p-0"
                  >
                    <Celula>
                      <div className="flex items-center gap-3">
                        <Avatar nome={usuario.nome} tamanho="sm" />
                        <div className="min-w-0">
                          <p className="font-medium text-superficie-900">
                            {usuario.nome}
                          </p>
                          <p className="truncate text-xs text-superficie-500">
                            {usuario.email}
                          </p>
                        </div>
                      </div>
                    </Celula>
                    <Celula className={!usuario.cargo ? "max-xl:sr-only" : ""}>
                      <span className="xl:hidden">Cargo · </span>
                      {usuario.cargo || "—"}
                    </Celula>
                    <Celula
                      className={!usuario.telefone ? "max-xl:sr-only" : ""}
                    >
                      <span className="xl:hidden">Telefone · </span>
                      {usuario.telefone || "—"}
                    </Celula>
                    <Celula>
                      <Etiqueta className="bg-superficie-100 text-superficie-700 ring-superficie-600/20">
                        {PAPEL_USUARIO[usuario.papel].rotulo}
                      </Etiqueta>
                    </Celula>
                    <Celula>
                      {usuario.aceito_em === null ? (
                        <Etiqueta className="bg-amber-100 text-amber-800 ring-amber-600/25">
                          Convite pendente
                        </Etiqueta>
                      ) : usuario.ativo ? (
                        <Etiqueta className="bg-emerald-100 text-emerald-800 ring-emerald-600/25">
                          Ativo
                        </Etiqueta>
                      ) : (
                        <Etiqueta className="bg-red-100 text-red-800 ring-red-600/25">
                          Inativo
                        </Etiqueta>
                      )}
                    </Celula>
                    <Celula className="text-left max-xl:col-span-full">
                      <div className="flex flex-wrap items-center gap-2">
                        {usuario.email.toLowerCase() === EMAIL_MASTER ? (
                          <Etiqueta>Master</Etiqueta>
                        ) : (
                          <>
                            <EditarPapel
                              userId={usuario.id}
                              papel={usuario.papel}
                              ativo={usuario.ativo}
                            />
                            {!usuario.ativo &&
                              usuario.id !== perfilAtual.id && (
                                <ExcluirUsuario
                                  id={usuario.id}
                                  nome={usuario.nome}
                                  email={usuario.email}
                                />
                              )}
                            {usuario.ativo && (
                              <AcoesAcesso
                                id={usuario.id}
                                tipo={usuario.aceito_em ? "senha" : "convite"}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </Celula>
                  </Linha>
                ))}
              </Corpo>
            </Tabela>
          </CartaoConteudo>
        </Cartao>
      )}
    </div>
  );
}
