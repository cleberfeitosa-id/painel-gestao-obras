import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { assinatura, comparar, conferirAnexos, conferirHistorico, diferencas, validarFila } from './historico-banco.mjs';

const raiz = resolve(import.meta.dirname, '..');
const ler = (nome) => readFileSync(resolve(raiz, nome), 'utf8');
const ativos = 'supabase/migrations';
const legado = 'banco/legado';
const lab = 'tests/integration/banco';
const base = JSON.parse(ler('banco/referencia.json'));
const consulta = ler('banco/catalogo.sql').trimEnd().replace(/;$/, '');

function listar(pasta) {
  return readdirSync(resolve(raiz, pasta), { withFileTypes: true }).map((entrada) => {
    if (!entrada.isFile() || !entrada.name.endsWith('.sql')) throw new Error(`Entrada invalida em ${pasta}: ${entrada.name}`);
    return entrada.name;
  });
}

function conferirGit(commit, fila) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Commit de referencia invalido');
  const git = (...args) => execFileSync('git', args, { cwd: raiz, encoding: 'utf8' });
  const anteriores = git('ls-tree', '--name-only', `${commit}:${ativos}`)
    .split('\n').filter((f) => /^\d{14}_/.test(f)).sort();
  conferirAnexos(anteriores, fila, (nome) => git('show', `${commit}:${ativos}/${nome}`) === ler(`${ativos}/${nome}`));
}

function consultar(projeto) {
  if (!/^[a-z0-9]{20}$/.test(projeto)) throw new Error('Informe a referencia explicita do projeto Supabase');
  // Um unico snapshot para o historico e as assinaturas. Nenhuma escrita ou RPC da aplicacao.
  const sql = `select * from (${consulta}) catalogo union all
    select 'historico', jsonb_object_agg(version, name) from supabase_migrations.schema_migrations`;
  const saida = execFileSync('supabase', ['db', 'query', `--remote=${projeto}`, '--read-only', '-o', 'json', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 60000 });
  return objetos(JSON.parse(saida));
}

function objetos(linhas) {
  return Object.fromEntries(linhas.map(({ grupo, hashes }) => [grupo, hashes]));
}

async function catalogo(db) {
  return objetos((await db.query(consulta)).rows);
}

async function aplicarNoEnsaio(db, arquivo, sql = ler(arquivo)) {
  if (!sql.trim()) throw new Error(`Migracao vazia: ${arquivo}`);
  try {
    await db.exec(sql);
  } catch (erro) {
    throw new Error(`${arquivo}: ${erro.message}`);
  }
}

async function reconstruir(db) {
  const arquivos = [...base.fila.map((f) => `${ativos}/${f}`), ...listar(legado).map((f) => `${legado}/${f}`)]
    .sort((a, b) => a.split('/').at(-1) < b.split('/').at(-1) ? -1 : 1);
  const resumo = assinatura(arquivos.map((f) => `${f}:${assinatura(ler(f))}`).join('\n'));
  if (resumo !== base.arquivos) throw new Error('Historico SQL alterado; crie uma nova migracao');

  await db.exec(ler(`${lab}/plataforma.sql`));
  for (const arquivo of arquivos) {
    if (arquivo.endsWith('/0043_backfill_custos_ufca.sql')) continue; // somente dados, sem DDL
    let sql = ler(arquivo);
    // O Postgres do PGlite ja inclui gen_random_uuid e nao empacota pgcrypto.
    if (arquivo.endsWith('/0001_schema_inicial.sql')) sql = sql.replace('create extension if not exists "pgcrypto";', '');
    // Na 0008 a temporaria so e criada dentro de um loop que nao roda na base vazia.
    if (arquivo.endsWith('/0008_entidade_medicao.sql')) {
      sql = `begin; create temp table tmp_medicao_obra(obra_id uuid primary key, medicao_id uuid not null) on commit drop;\n${sql}\ncommit;`;
    }
    await aplicarNoEnsaio(db, arquivo, sql);
  }
  await db.exec(ler(`${lab}/ajustes-manuais.sql`));
  const inicial = await catalogo(db);
  const grupos = Object.fromEntries(Object.entries(inicial).map(([grupo, hashes]) =>
    [grupo, assinatura(JSON.stringify(Object.entries(hashes).sort()))]));
  const alterados = diferencas(base.catalogo, grupos);
  if (alterados.length) throw new Error(`Reconstrucao diverge da referencia: ${alterados.join(', ')}`);
}

async function verificar(args) {
  if (args.length && (args.length !== 1 || !args[0].startsWith('--remoto='))) {
    throw new Error('Uso: npm run banco:verificar [-- --remoto=REFERENCIA]');
  }
  const fila = validarFila(listar(ativos), base.fila);
  if (process.env.BANCO_BASE_GIT) conferirGit(process.env.BANCO_BASE_GIT, fila);
  const db = new PGlite({ extensions: { pg_trgm } });
  try {
    await reconstruir(db);
    const avancar = async (inicio, fim) => {
      for (const arquivo of fila.slice(inicio, fim)) {
        await aplicarNoEnsaio(db, `${ativos}/${arquivo}`);
      }
    };
    if (!args.length) {
      await avancar(base.fila.length, fila.length);
      console.log(`Ensaio isolado concluido: ${fila.length} migracoes ativas. Nenhum acesso remoto.`);
      return;
    }
    const { historico, ...remoto } = consultar(args[0].slice('--remoto='.length));
    const n = conferirHistorico(fila, base.fila.length, historico ?? {});
    await avancar(base.fila.length, n);
    comparar(await catalogo(db), remoto);
    console.log(`${n} versoes e ${Object.keys(remoto).length} grupos do catalogo conferidos (somente leitura).`);
    if (n < fila.length) {
      await avancar(n, fila.length);
      throw new Error(`Pendentes, ensaiadas apenas em memoria: ${fila.slice(n).join(', ')}`);
    }
    console.log('Nenhuma migracao pendente.');
  } finally {
    await db.close();
  }
}

verificar(process.argv.slice(2)).catch((erro) => {
  console.error(erro.message);
  process.exitCode = 1;
});
