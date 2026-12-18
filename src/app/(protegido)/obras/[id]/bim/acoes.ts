"use server";
import { ancoraIfc } from "@/features/bim/selecao-integrada";
import { producaoUnica } from "@/features/bim/tarefas-existentes";
import { revalidatePath } from "next/cache";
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
  catalogoModelos,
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
  const { modelos, desvinculados } = catalogoModelos(objetos);
  return {
    podeEnviar: acesso.podeEnviar,
    modelos,
    desvinculados: acesso.podeEnviar ? desvinculados : [],
    pares: listarPares(objetos, modelos),
  };
}

export async function prepararModelo(obra: string, modelo: ModeloIfc) {
  const m = esquemaModelo.safeParse(modelo);
  if (!m.success || !(await acessoModelos(obra))?.podeEnviar) return null;
  const { data, error } = await createAdminClient()
    .storage.from(BUCKET)
    .list(obra, { search: prefixoModelo(m.data) });
  if (
    error ||
    data.some((o) => o.name === "desvinculado." + prefixoModelo(m.data))
  )
    return null;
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
  if (
    lista.error ||
    assinadas.error ||
    lista.data.some((o) => o.name === "desvinculado." + prefixoModelo(m.data))
  )
    return null;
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

export async function configurarModelo(
  obra: string,
  modelo: ModeloIfc,
  operacao: "padrao" | "desvincular" | "restaurar",
) {
  const m = esquemaModelo.safeParse(modelo);
  if (!m.success || !["padrao", "desvincular", "restaurar"].includes(operacao))
    return null;
  const lista = await listarModelos(obra);
  if (!lista?.podeEnviar) return null;
  const prefixo = prefixoModelo(m.data);
  const origens =
    operacao === "restaurar" ? lista.desvinculados : lista.modelos;
  if (!origens.some((a) => prefixoModelo(a) === prefixo)) return null;
  const bucket = createAdminClient().storage.from(BUCKET);
  const suspenso = obra + "/desvinculado." + prefixo;
  const padrao = obra + "/padrao." + prefixo;
  const { error } =
    operacao === "restaurar"
      ? await bucket.remove([suspenso])
      : await bucket.upload(
          operacao === "padrao" ? padrao : suspenso,
          Buffer.from("1"),
          {
            contentType: "application/octet-stream",
            cacheControl: "0",
            upsert: true,
          },
        );
  if (error) return null;
  return listarModelos(obra);
}

// Apenas os campos necessarios para diferenciar servicos repetidos, sem anexos ou custos.
export async function buscarTarefasSemIfc(
  obra: string,
  texto: string,
  planta?: string,
  pagina?: number,
) {
  const filtro = z
    .object({
      texto: z.string().trim().max(120),
      planta: z.uuid().optional(),
      pagina: z.number().int().positive().optional(),
    })
    .safeParse({ texto, planta, pagina });
  if (!filtro.success) return null;
  const acesso = await acessoModelos(obra);
  if (!acesso?.podeEnviar) return null;
  const lista = [];
  for (let i = 0; i < 5000; i += 500) {
    const q = acesso.cliente
      .from("tarefas")
      .select(
        "id,titulo,status,aprovacao,atualizado_em,planta_id,pagina,ponto_x,ponto_y",
      )
      .eq("obra_id", obra)
      .is("ancora_ifc", null)
      .order("id")
      .range(i, i + 499);
    if (planta) q.eq("planta_id", planta);
    if (pagina) q.eq("pagina", pagina);
    if (filtro.data.texto)
      q.ilike(
        "titulo",
        "%" + filtro.data.texto.replace(/[\\%_]/g, "\\$&") + "%",
      );
    const { data, error } = await q;
    if (error) return null;
    lista.push(...data);
    if (data.length < 500) break;
  }
  return lista;
}
export async function vincularTarefaExistente(entrada: unknown) {
  const pedido = z
    .object({
      obra: z.uuid(),
      usuario: z.uuid(),
      id: z.uuid(),
      versao: z.iso.datetime({ offset: true }),
      ancora: ancoraIfc,
    })
    .safeParse(entrada);
  if (!pedido.success)
    return { erro: "Confira a tarefa e as peças da seleção." };
  const p = pedido.data;
  const acesso = await acessoModelos(p.obra);
  if (!acesso?.podeEnviar || acesso.escopo !== p.usuario + ":" + p.obra)
    return { erro: "Sem acesso à gestão desta obra." };
  const { ancora } = p;
  const modelos = await listarModelos(p.obra);
  if (
    !modelos?.modelos.some(
      (m) => m.hash === ancora.sha && m.nome === ancora.modelo,
    )
  )
    return { erro: "Abra a revisão cadastrada nos modelos ativos da obra." };
  const { data, error } = await acesso.cliente
    .from("tarefas")
    .update({ ancora_ifc: ancora })
    .eq("id", p.id)
    .eq("obra_id", p.obra)
    .eq("atualizado_em", p.versao)
    .is("ancora_ifc", null)
    .select("id,titulo,exige_foto,status,responsavel_id")
    .maybeSingle();
  if (error)
    return {
      erro: error.message.includes("Origem IFC imutavel")
        ? "O banco ainda não permite o primeiro vínculo. É necessário aplicar a migração de tarefas existentes."
        : "Não foi possível confirmar o vínculo. Consulte a tarefa antes de tentar novamente.",
    };
  if (!data)
    return {
      erro: "Tarefa alterada, vinculada ou indisponível. Atualize a busca.",
    };
  revalidatePath("/tarefas");
  revalidatePath("/tarefas/" + data.id);
  revalidatePath("/obras/" + p.obra + "/bim");
  const foto =
    data.exige_foto && data.responsavel_id === p.usuario
      ? await acesso.cliente
          .from("tarefa_anexos")
          .select("id")
          .eq("tarefa_id", data.id)
          .eq("tipo", "imagem")
          .limit(1)
      : null;
  return {
    tarefa: {
      id: data.id,
      titulo: data.titulo,
      ancora,
      campo: {
        foto: !!foto?.data?.length,
        exigeFoto: data.exige_foto,
        responsavel: data.responsavel_id === p.usuario,
        concluida: data.status === "concluido",
      },
    },
  };
}

export async function producaoIfc(obra: string, sha: string) {
  if (
    !z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .safeParse(sha).success
  )
    return null;
  const acesso = await acessoModelos(obra);
  if (!acesso?.podeEnviar) return null;
  const pecas: string[] = [];
  const parcelas = [];
  for (let inicio = 0; ; inicio += 200) {
    const { data, error } = await acesso.cliente
      .from("tarefas")
      .select("ancora_ifc")
      .eq("obra_id", obra)
      .eq("ancora_ifc->>sha", sha)
      .eq("ancora_ifc->>execucao", "elemento")
      .eq("status", "concluido")
      .eq("aprovacao", "aprovado")
      .order("id")
      .range(inicio, inicio + 199);
    if (error) return null;
    for (const r of data) {
      const a = ancoraIfc.safeParse(r.ancora_ifc);
      if (a.success) for (const p of a.data.pecas) pecas.push(p.guid);
    }
    if (data.length < 200) break;
  }
  for (let inicio = 0; ; inicio += 500) {
    const { data, error } = await acesso.cliente
      .from("ifc_associacoes_atuais")
      .select("servico,guid,quantidade,unidade")
      .eq("obra_id", obra)
      .eq("sha", sha)
      .eq("vigente", true)
      .eq("duplicado", false)
      .eq("decisao", "conferir")
      .eq("status", "concluido")
      .eq("aprovacao", "aprovado")
      .not("tarefa_id", "is", null)
      .order("orcamento_id")
      .order("servico")
      .order("guid")
      .range(inicio, inicio + 499);
    if (error) return null;
    parcelas.push(...data);
    if (data.length < 500) break;
  }
  return producaoUnica(pecas, parcelas);
}
