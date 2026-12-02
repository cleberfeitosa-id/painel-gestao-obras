import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import {
  calcularProximaVersaoPatch,
  filtrarArquivosDoSprint,
  proximoNumeroSprint,
  resolverRaizRepositorio,
  registrarSprint,
} from "../../scripts/registro-sprint.mjs";

test.describe("registro padronizado de sprints", () => {
  test("mantem dump de producao e refs locais fora do Git", () => {
    const ignorado = (caminho: string) => {
      try {
        execFileSync("git", ["check-ignore", "--no-index", "-q", caminho], {
          cwd: process.cwd(),
        });
        return true;
      } catch (erro) {
        if (typeof erro === "object" && erro !== null && "status" in erro && erro.status === 1) {
          return false;
        }
        throw erro;
      }
    };

    expect(ignorado("supabase/db.sql")).toBe(true);
    expect(ignorado("supabase/.temp/cli-latest")).toBe(true);
    expect(ignorado("sprints/ref/medicao.csv")).toBe(true);
    expect(ignorado("supabase/migrations/0001_schema_inicial.sql")).toBe(false);
  });

  test("incrementa somente a versão patch", () => {
    expect(calcularProximaVersaoPatch("0.1.0")).toBe("0.1.1");
    expect(calcularProximaVersaoPatch("1.4.9")).toBe("1.4.10");
  });

  test("rejeita versões fora do formato estável esperado", () => {
    expect(() => calcularProximaVersaoPatch("v0.1.0")).toThrow("Versão inválida.");
  });

  test("converte de forma portátil o URL do script em raiz do repositório", () => {
    expect(resolverRaizRepositorio(pathToFileURL("/tmp/Projeto/scripts/registro-sprint.mjs").href))
      .toBe("/tmp/Projeto");
    expect(resolverRaizRepositorio("file:///tmp/Painel%20de%20Obras/scripts/registro-sprint.mjs"))
      .toBe("/tmp/Painel de Obras");
  });

  test("numera sprints sequencialmente sem sobrescrever o histórico", () => {
    expect(proximoNumeroSprint(["sprint2.txt", "sprint21.txt", "sprint3.txt"])).toBe(22);
  });

  test("filtra exports/dados e inclui configurações e caminhos rastreáveis", () => {
    expect(filtrarArquivosDoSprint([
      "src/lib/orcamento/formulas.ts",
      "scripts/registro-sprint.d.mts",
      "scripts/registro-sprint.mjs",
      "scripts/.env.local/secret.ts",
      "src/.env.local/config.ts",
      "sprints/ref/medicao.csv",
      "sprints/sprint1.txt",
      "sprints/sprint23.txt",
      "sprints/modelo.csv",
      "supabase/db.sql",
      "supabase/.temp/cli-latest",
      ".env.local",
      ".env.local.ts",
      "AGENTS.md",
      ".vercelignore",
      "playwright.config.ts",
      "scripts/.env.production",
      "supabase/.env.development.local",
      ".vercel/.env",
      ".gitignore",
      "README.md",
      "tests/unit/formulas.spec.ts",
    ])).toEqual([
      ".gitignore",
      ".vercelignore",
      "AGENTS.md",
      "playwright.config.ts",
      "README.md",
      "scripts/registro-sprint.d.mts",
      "scripts/registro-sprint.mjs",
      "src/lib/orcamento/formulas.ts",
      "tests/unit/formulas.spec.ts",
    ]);
  });

  test("inclui alterações staged de código e omite secrets, dump, refs e o próprio registro", async () => {
    const root = mkdtempSync(join(tmpdir(), "painel-sprint-staged-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
    const escrever = (caminho: string, conteudo: string) => {
      const destino = join(root, caminho);
      mkdirSync(join(destino, ".."), { recursive: true });
      writeFileSync(destino, conteudo);
    };

    try {
      mkdirSync(join(root, "sprints"), { recursive: true });
      escrever("package.json", JSON.stringify({ version: "0.1.0" }));
      escrever("package-lock.json", JSON.stringify({ version: "0.1.0", packages: { "": { version: "0.1.0" } } }));
      escrever(".gitignore", ".env*\n");
      escrever("sprints/sprint1.txt", "Sprint 1\n");
      git("init", "--initial-branch=chore/staged-manifest");
      git("config", "user.email", "sprint-test@example.invalid");
      git("config", "user.name", "Sprint Test");
      git("add", ".gitignore", "package.json", "package-lock.json", "sprints/sprint1.txt");
      git("commit", "-m", "fixture");

      escrever("src/lib/staged.ts", "export const staged = true;\n");
      escrever(".env.local", "DUMMY_SECRET_FOR_TEST_ONLY\n");
      escrever("supabase/db.sql", "DUMMY_REMOTE_SCHEMA_FOR_TEST_ONLY\n");
      escrever("sprints/ref/source.csv", "reference\n");
      git("add", "src/lib/staged.ts", "sprints/ref/source.csv");
      git("add", "-f", ".env.local", "supabase/db.sql");

      const resultado = await registrarSprint(root, {
        titulo: "Manifest staged",
        verificacoes: ["npm test: OK"],
      });
      const sprint = readFileSync(join(root, resultado.caminho), "utf8");

      expect(sprint).toContain("`src/lib/staged.ts`");
      expect(sprint).not.toContain(".env.local");
      expect(sprint).not.toContain("DUMMY_SECRET_FOR_TEST_ONLY");
      expect(sprint).not.toContain("db.sql");
      expect(sprint).not.toContain("DUMMY_REMOTE_SCHEMA_FOR_TEST_ONLY");
      expect(sprint).not.toContain("sprints/ref/source.csv");
      expect(sprint).not.toContain("sprints/sprint2.txt");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("gera a sprint, sincroniza as versões e não lista dumps nem referências", async () => {
    const root = mkdtempSync(join(tmpdir(), "painel-sprint-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
    const escrever = (caminho: string, conteudo: string) => {
      const destino = join(root, caminho);
      mkdirSync(join(destino, ".."), { recursive: true });
      writeFileSync(destino, conteudo);
    };

    try {
      mkdirSync(join(root, "sprints"), { recursive: true });
      escrever("package.json", JSON.stringify({ version: "0.1.0" }));
      escrever("package-lock.json", JSON.stringify({
        version: "0.1.0",
        packages: { "": { version: "0.1.0" } },
      }));
      escrever("sprints/sprint3.txt", "Sprint 3");
      escrever("sprints/sprint21.txt", "Sprint 21");
      git("init", "--initial-branch=main");
      git("config", "user.email", "sprint-test@example.invalid");
      git("config", "user.name", "Sprint Test");
      git("add", "package.json", "package-lock.json", "sprints");
      git("commit", "-m", "fixture");
      git("switch", "-c", "chore/registro-sprint");

      escrever("src/lib/orcamento/formulas.ts", "export {};\n");
      escrever("sprints/ref/medicao.csv", "conteúdo de referência não sensível\n");
      escrever("supabase/db.sql", "snapshot de schema local\n");
      escrever(".env.local", "CREDENCIAL_TESTE_NAO_USAR\n");

      const resultado = await registrarSprint(root, {
        titulo: "Registro testado",
        implementado: ["Correção verificável."],
        verificacoes: ["npm test: OK"],
      });
      const sprint = readFileSync(join(root, resultado!.caminho), "utf8");
      const pacote = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };
      const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")) as {
        version: string;
        packages: { "": { version: string } };
      };

      expect(resultado).toMatchObject({ numero: 22, versao: "0.1.1", branch: "chore/registro-sprint" });
      expect(pacote.version).toBe("0.1.1");
      expect(lock).toMatchObject({ version: "0.1.1", packages: { "": { version: "0.1.1" } } });
      expect(sprint).toContain("`src/lib/orcamento/formulas.ts`");
      expect(sprint).not.toContain("medicao.csv");
      expect(sprint).not.toContain("db.sql");
      expect(sprint).not.toContain(".env.local");
      expect(sprint).not.toContain("CREDENCIAL_TESTE_NAO_USAR");
      expect(sprint).toContain("npm test: OK");
      expect(sprint).toContain("snapshots/dumps de banco");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("interrompe sem alterar sprint e versões se um gate falhar", async () => {
    const root = mkdtempSync(join(tmpdir(), "painel-sprint-gate-fail-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
    const packageOriginal = JSON.stringify({ version: "0.1.0", scripts: { test: "node -e \"process.exit(1)\"" } });
    const lockOriginal = JSON.stringify({ version: "0.1.0", packages: { "": { version: "0.1.0" } } });
    try {
      mkdirSync(join(root, "sprints"), { recursive: true });
      writeFileSync(join(root, "package.json"), packageOriginal);
      writeFileSync(join(root, "package-lock.json"), lockOriginal);
      git("init", "--initial-branch=chore/gate-fail");
      git("config", "user.email", "sprint-test@example.invalid");
      git("config", "user.name", "Sprint Test");
      git("add", "package.json", "package-lock.json");
      git("commit", "-m", "fixture");

      await expect(registrarSprint(root)).rejects.toThrow("Gate \"npm run test\" falhou");
      expect(readFileSync(join(root, "package.json"), "utf8")).toBe(packageOriginal);
      expect(readFileSync(join(root, "package-lock.json"), "utf8")).toBe(lockOriginal);
      expect(() => readFileSync(join(root, "sprints/sprint1.txt"), "utf8")).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("se recusa a registrar diretamente na main sem alterar versões", async () => {
    const root = mkdtempSync(join(tmpdir(), "painel-sprint-main-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
    try {
      mkdirSync(join(root, "sprints"), { recursive: true });
      writeFileSync(join(root, "package.json"), JSON.stringify({ version: "0.1.0" }));
      writeFileSync(join(root, "package-lock.json"), JSON.stringify({ version: "0.1.0", packages: { "": { version: "0.1.0" } } }));
      git("init", "--initial-branch=main");
      git("config", "user.email", "sprint-test@example.invalid");
      git("config", "user.name", "Sprint Test");
      git("add", "package.json", "package-lock.json");
      git("commit", "-m", "fixture");

      await expect(registrarSprint(root)).rejects.toThrow("nunca diretamente em main");
      expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version).toBe("0.1.0");
      expect(JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")).version).toBe("0.1.0");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
