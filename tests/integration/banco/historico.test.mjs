import assert from 'node:assert/strict';
import test from 'node:test';
import { comparar, conferirAnexos, conferirHistorico, validarFila } from '../../../scripts/historico-banco.mjs';

const base = ['0001_inicio.sql', '0002_convites.sql', '20261218094500_ifc.sql'];
const atual = { '0001': 'inicio', '0002': 'convites', '20261218094500': 'ifc' };
const nova = '20261219120140_compra.sql';

test('nao permite a volta da segunda 0002 nem trocar o nome da registrada', () => {
  assert.throws(() => validarFila([...base, '0002_modulo_medicao.sql'], base), /duplicada/);
  assert.throws(() => conferirHistorico(base, 3, { ...atual, '0002': 'modulo_medicao' }), /divergente/);
});

test('recusa lacuna, prefixo curto, data impossivel, retroativa e repetida', () => {
  assert.throws(() => validarFila(base.slice(1), base), /incompleta/);
  for (const nome of ['0052_busca.sql', '20260230000100_a.sql', '20261218094000_b.sql', '20261218094500_c.sql']) {
    assert.throws(() => validarFila([...base, nome], base));
  }
});

test('so aceita um prefixo completo de nomes e versoes a partir da base', () => {
  const fila = validarFila([nova, ...base], base);
  assert.deepEqual(fila, [...base, nova]);
  assert.equal(conferirHistorico(fila, 3, atual), 3);
  assert.equal(conferirHistorico(fila, 3, { ...atual, '20261219120140': 'compra' }), 4);
  assert.throws(() => conferirHistorico(fila, 3, {}), /incompleto/);
  assert.throws(() => conferirHistorico(fila, 3, { ...atual, '0003': 'manual' }), /divergente/);
});

test('protege arquivos publicados inclusive apos a base inicial', () => {
  const antes = [base.at(-1), nova];
  const fila = [...base, nova];
  conferirAnexos(antes, [...fila, '20261220120000_extra.sql'], () => true);
  assert.throws(() => conferirAnexos(antes, base, () => true), /alterado/);
  assert.throws(() => conferirAnexos(antes, fila, (f) => f !== nova), /alterado/);
  assert.throws(() => conferirAnexos(antes, [...base, '20261219001000_extra.sql', nova], () => true), /alterado/);
});

test('edicao manual, remocao ou objeto extra divergem mesmo com historico identico', () => {
  const local = { indices: { idx: 'a' }, funcoes: { fn: 'b' } };
  comparar(local, { funcoes: { fn: 'b' }, indices: { idx: 'a' } });
  assert.throws(() => comparar(local, { ...local, indices: { idx: 'x' } }), /indices: idx/);
  assert.throws(() => comparar(local, { ...local, politicas: { rls: 'x' } }), /politicas: rls/);
  assert.throws(() => comparar(local, { indices: local.indices }), /funcoes: fn/);
});
