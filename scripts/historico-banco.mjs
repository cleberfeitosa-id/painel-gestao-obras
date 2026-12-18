import { createHash } from 'node:crypto';

export function assinatura(texto) {
  return createHash('sha256').update(texto).digest('hex');
}

// As duas versoes curtas sao excecoes fixas do historico registrado.
export function validarFila(arquivos, base) {
  const versoes = new Set();
  const fila = [...arquivos].sort();
  for (const arquivo of fila) {
    const versao = arquivo.split('_')[0];
    if (versoes.has(versao)) throw new Error(`Versao duplicada: ${versao}`);
    versoes.add(versao);
    if (base.includes(arquivo)) continue;
    if (!/^\d{14}_[a-z][a-z0-9]*(?:_[a-z0-9]+)*\.sql$/.test(arquivo)) {
      throw new Error(`Nome invalido: ${arquivo}. Use AAAAMMDDhhmmss_descricao.sql em UTC.`);
    }
    const [ano, mes, dia, hora, minuto, segundo] = versao.match(/^\d{4}|\d{2}/g).map(Number);
    const data = new Date(Date.UTC(ano, mes - 1, dia, hora, minuto, segundo));
    if (data.toISOString().replace(/\D/g, '').slice(0, 14) !== versao) {
      throw new Error(`Data invalida: ${arquivo}`);
    }
    if (arquivo < base.at(-1)) throw new Error(`Versao retroativa: ${arquivo}`);
  }
  if (base.some((nome, i) => fila[i] !== nome)) throw new Error('Fila inicial incompleta ou alterada');
  return fila;
}

// A fila pode ter novidades, mas o banco deve ser um prefixo completo, inclusive os nomes.
export function conferirHistorico(fila, minimo, versoes) {
  const historico = Object.entries(versoes).map(([v, nome]) => `${v}_${nome}.sql`).sort();
  if (historico.length < minimo) throw new Error('Historico remoto incompleto; nao use a fila em banco vazio');
  for (const [i, nome] of historico.entries()) {
    if (nome !== fila[i]) throw new Error(`Historico divergente: remoto ${nome}, local ${fila[i] ?? 'ausente'}`);
  }
  return historico.length;
}

export function diferencas(local, remoto) {
  const chaves = new Set([...Object.keys(local), ...Object.keys(remoto)]);
  return [...chaves].filter((chave) => local[chave] !== remoto[chave]);
}

export function comparar(local, remoto) {
  const grupos = new Set([...Object.keys(local), ...Object.keys(remoto)]);
  const divergencias = [...grupos].flatMap((grupo) =>
    diferencas(local[grupo] ?? {}, remoto[grupo] ?? {}).map((nome) => `${grupo}: ${nome}`));
  if (divergencias.length) throw new Error(`Divergencia de esquema:\n${divergencias.join('\n')}`);
}

// Apos a reconciliacao, novas migracoes tambem sao imutaveis. Nao inserir no meio.
export function conferirAnexos(anteriores, fila, mesmoConteudo) {
  const atuais = fila.filter((f) => /^\d{14}_/.test(f));
  for (const [i, nome] of anteriores.entries()) {
    if (atuais[i] !== nome || !mesmoConteudo(nome)) {
      throw new Error(`Historico publicado alterado em ${nome}; apenas acrescente migracoes`);
    }
  }
}
