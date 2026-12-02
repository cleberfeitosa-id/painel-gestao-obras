import { execFileSync } from "node:child_process";
import { readFile, writeFile, readdir, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export function calcularProximaVersaoPatch(versao) {
  const correspondencia = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(versao);
  if (!correspondencia) throw new Error("Versão inválida.");
  const [, principal, secundario, patch] = correspondencia;
  return `${principal}.${secundario}.${Number(patch) + 1}`;
}

export function resolverRaizRepositorio(urlScript) {
  return resolve(fileURLToPath(new URL("..", urlScript)));
}

export function proximoNumeroSprint(nomes) {
  const numeros = nomes.flatMap((nome) => {
    const correspondencia = /^sprint(\d+)\.(?:txt|md)$/.exec(nome);
    return correspondencia ? [Number(correspondencia[1])] : [];
  });
  return Math.max(0, ...numeros) + 1;
}

export function filtrarArquivosDoSprint(caminhos) {
  const proibido = /(?:^|\/)(?:\.env(?:\.|$)|\.vercel(?:\/|$))|^sprints(?:\/|$)|^supabase\/(?:db\.sql|\.temp(?:\/|$))/i;
  const relevante = /^(?:src\/|tests\/|scripts\/|supabase\/migrations\/|docs\/|(?:AGENTS\.md|README\.md|package\.json|package-lock\.json|playwright\.config\.ts|playwright\.config\.[cm]?js|eslint\.config\.[cm]?js|tsconfig\.json|\.gitignore|\.vercelignore)$)/i;
  return [...new Set(caminhos)]
    .filter((caminho) => !proibido.test(caminho) && relevante.test(caminho))
    .filter((caminho) => /\.(?:ts|tsx|js|jsx|mjs|mts|cjs|cts|sql|css|json|yaml|yml|toml|md|txt)$/i.test(caminho)
      || caminho === ".gitignore"
      || caminho === ".vercelignore")
    .sort((a, b) => a.localeCompare(b, "en"));
}

function lerAlteracoesSeguras(root) {
  const git = (...argumentos) => execFileSync("git", argumentos, {
    cwd: root,
    encoding: "utf8",
  }).trim();
  const alterados = git("diff", "--name-only", "HEAD").split("\n").filter(Boolean);
  const novos = git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean);
  const staged = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
  return filtrarArquivosDoSprint([...alterados, ...novos, ...staged]);
}

export async function registrarSprint(root = process.cwd(), opcoes = {}) {
  const packagePath = join(root, "package.json");
  const lockPath = join(root, "package-lock.json");
  const pacoteOriginal = await readFile(packagePath, "utf8");
  const lockOriginal = await readFile(lockPath, "utf8");
  const pacote = JSON.parse(pacoteOriginal);
  const lock = JSON.parse(lockOriginal);
  const arquivos = await readdir(join(root, "sprints"));
  const numero = proximoNumeroSprint(arquivos);
  const versao = calcularProximaVersaoPatch(pacote.version);
  const branch = execFileSync("git", ["branch", "--show-current"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
  if (!branch || branch === "main") {
    throw new Error("Registre a sprint numa branch de trabalho, nunca diretamente em main.");
  }
  const sprintPath = `sprints/sprint${numero}.txt`;
  try {
    await readFile(join(root, sprintPath));
    throw new Error(`O arquivo ${sprintPath} já existe; nada foi alterado.`);
  } catch (erro) {
    if (erro.code !== "ENOENT") throw erro;
  }

  const verificacoes = opcoes.verificacoes ?? executarVerificacoes(root);
  const arquivosSprint = lerAlteracoesSeguras(root);
  pacote.version = versao;
  lock.version = versao;
  lock.packages[""].version = versao;
  const dia = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const titulo = opcoes.titulo ?? "Base de testes e confiabilidade do produto";
  const implementado = opcoes.implementado ?? [
    "Adicionado um comando unitário reproduzível usando Playwright, já presente como dependência de desenvolvimento.",
    "Testados com lógica real do repositório os cálculos de orçamento, importação de planilha e fórmulas.",
    "Corrigido o parser de fórmulas para aceitar espaços em branco depois de uma expressão válida.",
    "Atualizados AGENTS.md, README e guia de implantação; registrado o estado atual de segurança do dump remoto e do single-tenant.",
    "Direção arquitetural confirmada: banco compartilhado com identidade única por organização e papel scoped; isolamento ainda não implementado e segue bloqueado até gates de segurança e cutover.",
  ];

  const listaArquivos = [...new Set([...arquivosSprint, "package.json", "package-lock.json"])]
    .sort((a, b) => a.localeCompare(b, "en"));
  const linhas = [
    `# Sprint ${numero} — ${titulo}`,
    "",
    `- Data: ${dia}`,
    `- Versão: ${versao}`,
    `- Branch: ${branch}`,
    "",
    "## Entregas",
    ...implementado.map((item) => `- ${item}`),
    "",
    "## Arquivos registrados",
    ...listaArquivos.map((caminho) => `- \`${caminho}\``),
    "",
    "## Verificações",
    ...verificacoes.map((item) => `- ${item}`),
    "",
    "## Segurança e limites",
    "- Arquivos locais já existentes, env files, `.vercel/`, qualquer entrada em `sprints/` e snapshots/dumps de banco são excluídos do registro ou incremento de sprint/versionamento.",
    "- Não exibir secrets nem linhas de dados do banco. Mantenha o dump remoto de produção fora do Git/deploy; manifeste apenas código, documentação, testes e configuração versionáveis.",
    "",
  ];

  await writeFile(join(root, sprintPath), linhas.join("\n"), { flag: "wx" });
  try {
    await writeFile(packagePath, `${JSON.stringify(pacote, null, 2)}\n`);
    await writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  } catch (erro) {
    await writeFile(packagePath, pacoteOriginal);
    await writeFile(lockPath, lockOriginal);
    await unlink(join(root, sprintPath)).catch(() => {});
    throw erro;
  }
  return { numero, versao, branch, caminho: sprintPath };
}

function executarVerificacoes(root) {
  const comandos = [
    ["npm run test", "npm", ["run", "test"]],
    ["npm run lint", "npm", ["run", "lint"]],
    ["npx tsc --noEmit", "npx", ["tsc", "--noEmit"]],
    ["npm run build", "npm", ["run", "build"]],
  ];
  return comandos.map(([nome, comando, argumentos]) => {
    console.log(`\n▶ ${nome}`);
    try {
      const saida = execFileSync(comando, argumentos, {
        cwd: root,
        encoding: "utf8",
        timeout: 600_000,
        stdio: "pipe",
      });
      const output = saida.stdout ?? saida;
      process.stdout.write(output);
      const testes = nome === "npm run test" ? output.match(/(\d+) passed \(/) : null;
      const avisos = nome === "npm run lint" ? output.match(/✖ (\d+) problems \(0 errors?, (\d+) warnings?\)/) : null;
      if (testes) return `${nome}: ${testes[1]} testes aprovados`;
      if (avisos && Number(avisos[2]) > 0) {
        return `${nome}: aprovado, ${avisos[2]} avisos do lint`;
      }
      return `${nome}: aprovado`;
    } catch (erro) {
      process.stderr.write(erro.stdout?.toString() ?? "");
      process.stderr.write(erro.stderr?.toString() ?? "");
      throw new Error(`Gate "${nome}" falhou; sprint e versão não foram registradas.`, { cause: erro });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolverRaizRepositorio(import.meta.url);
  registrarSprint(root).then((resultado) => {
    console.log(`Registrada ${resultado.caminho}, versão ${resultado.versao}, branch ${resultado.branch}.`);
  }).catch((erro) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  });
}
