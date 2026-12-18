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
  await db.exec(`
    alter table tarefas add column criado_por uuid, add column responsavel_id uuid;
    alter table composicoes add column nome text default 'Conjunto', add column unidade text default 'UN';
    create table composicao_componentes(id uuid primary key, composicao_id uuid, nome text, unidade text, codigo text, categoria text, quantidade numeric);
    insert into composicao_componentes values ('${id(22)}','${id(9)}','Tomada','UN','T1','material',2.5);
    grant select on composicao_componentes to authenticated;
    grant insert,update on tarefas to authenticated;
  `);
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20261217141000_selecao_e_aprovacao_ifc.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const anterior = (
    await db.query(
      "select pg_get_functiondef('public.validar_ancora_ifc()'::regprocedure) as ddl",
    )
  ).rows[0].ddl;
  const primeiroVinculo = await readFile(
    new URL(
      "../../supabase/migrations/20261218094500_primeiro_vinculo_ifc.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(primeiroVinculo);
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
  const criar = (n, guids, responsavel = id(4), pdf) =>
    db.query(
      "insert into tarefas(id,obra_id,titulo,criado_por,responsavel_id,ancora_ifc) values ($1,$2,'Teste',auth.uid(),$3,$4::jsonb)",
      [
        id(n),
        id(1),
        responsavel,
        JSON.stringify({
          sha: a.sha,
          modelo: a.modelo,
          pecas: guids.map((guid) => ({
            guid,
            ambiente: "Copa",
            pavimento: "Térreo",
            pdf,
          })),
        }),
      ],
    );
  const pdf = {
    hash: "e".repeat(64),
    pagina: 1,
    x: 35.4,
    y: 42,
    origem: "projecao",
  };
  await assert.rejects(criar(11, [a.guid], id(4), { ...pdf, pagina: 0 }));
  await assert.rejects(criar(11, [a.guid], id(4), { ...pdf, x: "abc" }));
  await criar(11, [a.guid], id(4), pdf);
  await assert.rejects(criar(11, [a.guid]), (e) => e.code === "23505");
  await assert.rejects(criar(12, [a.guid, a.guid]));
  await assert.rejects(criar(12, []));
  await assert.rejects(criar(12, [a.guid], id(99)));
  await assert.rejects(
    db.exec("update tarefas set ancora_ifc=null where ancora_ifc is not null"),
  );
  await assert.rejects(
    db.query("update tarefas set obra_id=$1 where ancora_ifc is not null", [
      id(2),
    ]),
  );
  await db.exec(
    "update tarefas set titulo='Edicao' where ancora_ifc is not null",
  );
  await usuario(5);
  await assert.rejects(criar(12, [a.guid]));
  await usuario(3);
  // Tarefa legada criada por outro perfil. Nao depende de status financeiro.
  await db.query("update tarefas set criado_por=$2 where id=$1", [
    id(7),
    id(3),
  ]);
  const ancora = {
    sha: a.sha,
    modelo: a.modelo,
    pecas: [{ guid: a.guid, pavimento: a.pavimento, ambiente: a.ambiente }],
    execucao: "elemento",
  };
  const vincular = (valor, obra = id(1)) =>
    db.query(
      "update tarefas set ancora_ifc=$1,obra_id=$2 where id=$3 returning ancora_ifc",
      [JSON.stringify(valor), obra, id(7)],
    );
  await usuario(5);
  await assert.rejects(vincular(ancora));
  await usuario(4);
  await assert.rejects(vincular(ancora, id(2)));
  await assert.rejects(
    vincular({ ...ancora, pecas: [...ancora.pecas, ...ancora.pecas] }),
  );
  await assert.rejects(vincular({ ...ancora, execucao: "indevido" }));
  await assert.rejects(
    db.query("update tarefas set ancora_ifc=$1, criado_por=$2 where id=$3", [
      JSON.stringify(ancora),
      id(4),
      id(7),
    ]),
  );
  // Reverter somente a funcao, testar a restricao anterior e reinstalar no banco isolado.
  await db.exec("reset role");
  await db.exec(anterior);
  await usuario(4);
  await assert.rejects(vincular(ancora), /Origem IFC imutavel/);
  await db.exec("reset role");
  await db.exec(primeiroVinculo);
  await usuario(4);
  const primeira = await vincular({ ...ancora, vinculado_por: id(5) });
  assert.equal(primeira.rows[0].ancora_ifc.vinculado_por, id(4));
  await assert.rejects(vincular({ ...ancora, sha: "b".repeat(64) }));
  await assert.rejects(
    db.query("update tarefas set ancora_ifc=null where id=$1", [id(7)]),
  );
  await usuario(3);
  await insert(a);
  const aprovar = (origens, destino = a.item_id) =>
    db.query(
      `
    insert into ifc_quantitativos(obra_id,orcamento_id,versao,sha,servico,item_id,composicao_id,
      composicao_versao,origens,quantidade,unidade,memoria)
    values ($1,$2,1,$3,'elemento',$4,$5,$6,$7::jsonb,999,'CX','{}') returning *`,
      [
        a.obra_id,
        a.orcamento_id,
        a.sha,
        destino,
        a.composicao_id,
        ver,
        JSON.stringify(origens),
      ],
    );
  const origem = { [a.guid]: 1 };
  await assert.rejects(aprovar({ ...origem, ["2".repeat(22)]: 1 }));
  await assert.rejects(aprovar(origem, id(12)));
  await assert.rejects(aprovar({ [a.guid]: 2 }));
  await usuario(4);
  await assert.rejects(aprovar(origem));
  await db.exec("reset role;update composicoes set unidade='m'");
  await usuario(3);
  await assert.rejects(aprovar(origem));
  await db.exec("reset role;update composicoes set unidade='und.'");
  await usuario(3);
  const registro = (await aprovar(origem)).rows[0];
  assert.equal(registro.autor_id, id(3));
  assert.equal(Number(registro.quantidade), 1);
  assert.equal(registro.unidade, "UN");
  assert.equal(registro.memoria.recursos[0].necessidade, 2.5);
  assert.equal(registro.memoria.pecas[0].formula, "1 UN");
  await assert.rejects(aprovar(origem), (e) => e.code === "23505");
  await assert.rejects(db.exec("update ifc_quantitativos set quantidade=5"));
  await assert.rejects(db.exec("delete from ifc_quantitativos"));
  await usuario(5);
  assert.equal(
    (await db.query("select * from ifc_quantitativos")).rows.length,
    0,
  );
  await db.exec("reset role;update composicao_componentes set quantidade=4");
  await usuario(3);
  assert.equal(
    (await db.query("select memoria from ifc_quantitativos")).rows[0].memoria
      .recursos[0].necessidade,
    2.5,
  );
  assert.equal(
    Number(
      (await db.query("select quantidade from orcamento_itens")).rows[0]
        .quantidade,
    ),
    4,
  );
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
  await usuario(3);
  await assert.rejects(aprovar({ [a.guid]: 2 }));
  await insert({ ...a, guid: "2".repeat(22), quantidade: 2 });
  await assert.rejects(aprovar({ [a.guid]: 1, ["2".repeat(22)]: 1 }));
  const novo = (await aprovar({ [a.guid]: 3, ["2".repeat(22)]: 1 })).rows[0];
  assert.equal(Number(novo.quantidade), 3);
  assert.equal(novo.memoria.recursos[0].necessidade, 12);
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
    (await db.query("select * from ifc_associacoes where guid=$1", [a.guid]))
      .rows.length,
    5,
  );
  console.log(
    "OK · tarefa IFC, aprovação, memória, RLS, autoria, atomicidade, concorrência, vínculo, status, duplicatas e versões",
  );
} finally {
  await db.close();
}
