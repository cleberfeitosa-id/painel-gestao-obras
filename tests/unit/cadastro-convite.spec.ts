import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("a pagina publica de cadastro orienta o usuario a pedir convite", () => {
  const pagina = readFileSync(join(process.cwd(), "src/app/cadastro/page.tsx"), "utf8");
  const acoes = readFileSync(join(process.cwd(), "src/app/login/acoes.ts"), "utf8");

  expect(pagina).toContain("Cadastro por convite");
  expect(pagina).toContain("administrador da sua equipe");
  expect(pagina).toContain('href="/login"');
  expect(pagina).not.toContain("<form");
  expect(pagina).not.toContain('type="password"');
  expect(acoes).not.toContain("export async function cadastrar");
  expect(acoes).not.toContain("auth.signUp");
});
