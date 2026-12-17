"use server";
import { createHmac } from "node:crypto";
import {
  esquemaPar,
  esquemaAjuste,
  listarPares,
  nomeCompatibilizacao,
  parDaObra,
  type ParIfc,
  type Ajuste,
} from "@/features/bim/compatibilizacao";
import { z } from "zod";
import { consultarRevisoes } from "@/features/bim/repositorio-revisoes";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { visualizadorAtivo } from "@/features/bim/disponibilidade";
import { assinarUpload } from "@/lib/armazenamento";
import {
  esquemaModelo,
  modelosCompletos,
  partesModelo,
  prefixoModelo,
} from "@/features/bim/partes-ifc";
import type { ModeloIfc } from "@/features/bim/arquivo-ifc";

const esquemaAbertura = z.object({
  obra: z.string().uuid(),
  revisao: z.string().uuid(),
});
export async function abrirRevisao(obra: string, revisao: string) {
  if (!esquemaAbertura.safeParse({ obra, revisao }).success) return null;
  try {
    const r = (await consultarRevisoes(obra, revisao))?.[0];
    if (!r) return null;
    const { data, error } = await createAdminClient()
      .storage.from("bim-assets")
      .createSignedUrl(r.storage_path, 60);
    return error ? null : (data?.signedUrl ?? null);
  } catch {
    return null;
  }
}

const BUCKET = "modelos-ifc";

async function acessoModelos(obra: string) {
  if (!z.string().uuid().safeParse(obra).success || !visualizadorAtivo(obra))
    return null;
  const cliente = await createClient();
  const {
    data: { user },
  } = await cliente.auth.getUser();
  if (!user) return null;
  const [{ data: permitida }, { data: perfil }] = await Promise.all([
    cliente.from("obras").select("id").eq("id", obra).single(),
    cliente.from("perfis").select("ativo,papel").eq("id", user.id).single(),
  ]);
  if (permitida?.id !== obra || !perfil?.ativo) return null;
  return {
    podeEnviar: perfil.papel === "admin" || perfil.papel === "gestor",
    cliente,
    escopo: user.id + ":" + obra,
  };
}

export async function listarModelos(obra: string) {
  const acesso = await acessoModelos(obra);
  if (!acesso) return null;
  const bucket = createAdminClient().storage.from(BUCKET);
  const objetos = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket.list(obra, {
      offset,
      limit: 100,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) return null;
    objetos.push(...data);
    if (data.length < 100) break;
  }
  const modelos = modelosCompletos(objetos);
  return {
    podeEnviar: acesso.podeEnviar,
    modelos,
    pares: listarPares(objetos, modelos),
  };
}

export async function prepararModelo(obra: string, modelo: ModeloIfc) {
  const m = esquemaModelo.safeParse(modelo);
  if (!m.success || !(await acessoModelos(obra))?.podeEnviar) return null;
  const { data, error } = await createAdminClient()
    .storage.from(BUCKET)
    .list(obra, { search: prefixoModelo(m.data) });
  if (error) return null;
  return Promise.all(
    partesModelo(m.data).map(async (p) => {
      if (data.some((o) => o.name === p.nome && o.metadata?.size === p.tamanho))
        return null;
      return (await assinarUpload(BUCKET, obra + "/" + p.nome)).url;
    }),
  );
}

export async function abrirModelo(
  obra: string,
  modelo: ModeloIfc,
  escopo: string,
) {
  const m = esquemaModelo.safeParse(modelo);
  if (!m.success) return null;
  const acesso = await acessoModelos(obra);
  if (!acesso || acesso.escopo !== escopo) return null;
  const partes = partesModelo(m.data);
  const caminhos = partes.map((p) => obra + "/" + p.nome);
  const bucket = createAdminClient().storage.from(BUCKET);
  const [lista, assinadas] = await Promise.all([
    bucket.list(obra, { search: prefixoModelo(m.data) }),
    bucket.createSignedUrls(caminhos, 300),
  ]);
  if (lista.error || assinadas.error) return null;
  const urls: string[] = [];
  const versoes = [];
  for (const [i, parte] of partes.entries()) {
    const objeto = lista.data.find((o) => o.name === parte.nome);
    const url = assinadas.data.find((d) => d.path === caminhos[i])?.signedUrl;
    if (objeto?.metadata?.size !== parte.tamanho || !url) return null;
    urls.push(url);
    versoes.push([objeto.id, objeto.updated_at]);
  }

  // getUser e RLS ja autorizaram a abertura. A sessao fornece apenas
  // material criptografico efemero, sem enviar o token ao visualizador.
  let segredo: string | undefined;
  try {
    const { data } = await acesso.cliente.auth.getSession();
    if (data.session?.access_token)
      segredo = createHmac("sha256", data.session.access_token)
        .update(
          JSON.stringify(["derivado-ifc-1", escopo, m.data.hash, versoes]),
        )
        .digest("hex");
  } catch {
    // A abertura continua sem persistencia local.
  }
  return { urls, segredo };
}

export async function lerCompatibilizacao(obra: string, par: ParIfc) {
  const p = esquemaPar.parse(par);
  const lista = await listarModelos(obra);
  if (!lista || !parDaObra(p, lista.modelos)) throw Error("Par indisponivel");
  if (
    !lista.pares.some((item) => item.base === p.base && item.movel === p.movel)
  )
    return null;
  const { data, error } = await createAdminClient()
    .storage.from(BUCKET)
    .download(
      obra + "/" + nomeCompatibilizacao(p),
      { cacheNonce: crypto.randomUUID() },
      { cache: "no-store" },
    );
  if (error) throw Error("Falha ao carregar ajuste");
  return esquemaAjuste.parse(JSON.parse(await data.text()));
}

export async function salvarCompatibilizacao(
  obra: string,
  par: ParIfc,
  ajuste: Ajuste,
) {
  const p = esquemaPar.safeParse(par);
  const a = esquemaAjuste.safeParse(ajuste);
  if (!p.success || !a.success) return false;
  const lista = await listarModelos(obra);
  if (!lista?.podeEnviar || !parDaObra(p.data, lista.modelos)) return false;
  const { error } = await createAdminClient()
    .storage.from(BUCKET)
    .upload(
      obra + "/" + nomeCompatibilizacao(p.data),
      Buffer.from(JSON.stringify(a.data)),
      {
        contentType: "application/octet-stream",
        cacheControl: "0",
        upsert: true,
      },
    );
  return !error;
}
