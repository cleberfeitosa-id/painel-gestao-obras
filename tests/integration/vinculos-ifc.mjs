// Teste isolado: node tests/integration/vinculos-ifc.mjs [caminho para pglite/dist/index.js]
// @electric-sql/pglite 0.3.14. Nao usa credenciais, Docker ou dump de producao.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const { PGlite } = await import(process.argv[2] || "@electric-sql/pglite");
const db = new PGlite();
const id = (n) => "30000000-0000-4000-8000-" + String(n).padStart(12, "0");
const ver = "2026-12-01T12:00:00Z";
const select = async () =>
  (await db.query("select * from public.ifc_associacoes_atuais")).rows;
const usuario = async (n) =>
  db.exec(
    "reset role; set role authenticated; set request.jwt.claim.sub='" +
      id(n) +
      "'",
  );
const insert = async (...rows) =>
  db.query(
    "insert into public.ifc_associacoes select * from jsonb_populate_recordset(null::public.ifc_associacoes,$1::jsonb)",
    [JSON.stringify(rows)],
  );
try {
  await db.exec(
    [
      "create role anon;create role authenticated;create schema auth;grant usage on schema auth to authenticated",
      "create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub',true)::uuid$$",
      "create table obras(id uuid primary key)",
      "create table perfis(id uuid primary key,nome text,ativo boolean,papel text,pode_editar_financeiro boolean)",
      "create table orcamentos(id uuid primary key,obra_id uuid,versao int,nome text)",
      "create table composicoes(id uuid primary key,obra_id uuid,atualizado_em timestamptz)",
      "create table tarefas(id uuid primary key,obra_id uuid,titulo text,status text,aprovacao text)",
      "create table orcamento_itens(id uuid primary key,orcamento_id uuid,composicao_id uuid,composicao_versao timestamptz,ativo boolean,tipo text,unidade text,valor_unitario numeric,item text,codigo text,descricao text,quantidade numeric)",
      "grant select on all tables in schema public to authenticated",
      "insert into obras values ('" + id(1) + "'),('" + id(2) + "')",
      "insert into perfis values ('" +
        id(3) +
        "','Ana',true,'admin',true),('" +
        id(4) +
        "','Rui',true,'gestor',false),('" +
        id(5) +
        "','Colab',true,'colaborador',false)",
      "insert into orcamentos values ('" +
        id(6) +
        "','" +
        id(1) +
        "',1,'Base')",
      "insert into tarefas values ('" +
        id(7) +
        "','" +
        id(1) +
        "','Instalar','pendente','pendente'),('" +
        id(8) +
        "','" +
        id(2) +
        "','Outra','pendente','pendente')",
      "insert into composicoes values ('" +
        id(9) +
        "','" +
        id(1) +
        "','" +
        ver +
        "')",
      "insert into orcamento_itens values ('" +
        id(10) +
        "','" +
        id(6) +
        "','" +
        id(9) +
        "','" +
        ver +
        "',true,'item','UN',10,'1','12','Tomada',4)",
    ].join(";"),
  );
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20261217025645_vinculos_ifc_tarefas.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const a = {
    obra_id: id(1),
    orcamento_id: id(6),
    versao: 1,
    sha: "a".repeat(64),
    modelo: "a.ifc",
    servico: "elemento",
    guid: "1".repeat(22),
    sequencia: 1,
    decisao: "conferir",
    item_id: id(10),
    composicao_id: id(9),
    composicao_versao: ver,
    tarefa_id: id(7),
    quantidade: 1,
    unidade: "UN",
    ambiente: "Copa",
    pavimento: "Térreo",
    memoria: {
      titulo: "Tomada",
      referencia: "#1",
      formula: "1 UN",
      regra: "ifc-1",
    },
    autor_id: id(5),
  };
  await usuario(3);
  await assert.rejects(
    insert(a, { ...a, guid: "2".repeat(22), tarefa_id: id(8) }),
  );
  assert.equal((await select()).length, 0);
  for (const fora of [
    { obra_id: id(2) },
    { item_id: id(9) },
    { versao: 3 },
    { sequencia: 2 },
    { unidade: "m" },
    { quantidade: -1 },
  ])
    await assert.rejects(insert({ ...a, ...fora }));
  await insert(a);
  await assert.rejects(insert(a), (e) => e.code === "23505");
  assert.equal((await select())[0].autor_id, id(3));
  assert.equal(Number((await select())[0].preco), 10);
  await usuario(4);
  assert.equal((await select())[0].autor, "Ana");
  assert.equal((await select())[0].preco, null);
  await assert.rejects(db.exec("delete from ifc_associacoes"));
  await assert.rejects(db.exec("update ifc_associacoes set quantidade=999"));
  await usuario(5);
  assert.equal((await select()).length, 0);
  await assert.rejects(insert({ ...a, sequencia: 2 }));
  for (const status of ["em_execucao", "concluido", "pendente"]) {
    await db.exec("reset role; update tarefas set status='" + status + "'");
    await usuario(4);
    assert.equal((await select())[0].status, status);
  }
  await insert({ ...a, sha: "b".repeat(64) });
  assert.ok((await select()).every((v) => v.duplicado));
  await insert({
    ...a,
    sha: "b".repeat(64),
    sequencia: 2,
    decisao: "restaurar",
    tarefa_id: null,
    item_id: null,
    quantidade: 0,
    composicao_id: null,
    composicao_versao: null,
  });
  assert.equal(
    (await select()).filter((v) => v.tarefa_id && !v.duplicado).length,
    1,
  );
  // Uma decisao posterior apaga o vinculo atual da tarefa, mas preserva o historico.
  await insert({ ...a, sequencia: 2, tarefa_id: null });
  assert.equal(
    (
      await db.query(
        "select * from ifc_associacoes_atuais where tarefa_id=$1",
        [a.tarefa_id],
      )
    ).rows.length,
    0,
  );
  await insert({ ...a, sequencia: 3 });
  await db.exec(
    "reset role; update composicoes set atualizado_em='2026-12-14T12:00:00Z'",
  );
  await usuario(3);
  assert.equal((await select()).find((v) => v.tarefa_id).vigente, false);
  await assert.rejects(insert({ ...a, sequencia: 4 }));
  await db.exec(
    "reset role; update composicoes set atualizado_em='" + ver + "'",
  );
  await usuario(3);
  assert.equal((await select()).find((v) => v.tarefa_id).vigente, true);
  await db.exec("reset role; delete from tarefas");
  await usuario(3);
  assert.equal((await select()).find((v) => v.tarefa_id).vigente, false);
  await db.exec("reset role; update orcamentos set versao=2");
  await usuario(4);
  assert.equal((await select()).length, 0);
  assert.equal(
    (await db.query("select * from ifc_associacoes")).rows.length,
    5,
  );
  console.log(
    "OK · RLS, autoria, atomicidade, concorrência, vínculo, status, duplicatas e versões",
  );
} finally {
  await db.close();
}
