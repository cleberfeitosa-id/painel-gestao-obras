import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { esquemaSolicitacao, sessaoDoFragmento } from "../../src/lib/acesso";

test("o pedido publico normaliza dados e descarta privilegios e senha", () => {
  expect(
    esquemaSolicitacao.parse({
      nome: "  Ana Lima ",
      email: " ANA@example.org ",
      papel: "admin",
      senha: "ignorar",
      ativo: true,
      pode_editar_financeiro: true,
      estado: "aprovada",
    }),
  ).toEqual({ nome: "Ana Lima", email: "ana@example.org" });
  expect(
    esquemaSolicitacao.safeParse({ nome: " ", email: "invalido" }).success,
  ).toBe(false);
  const pagina = readFileSync("src/app/cadastro/page.tsx", "utf8");
  const acoes = readFileSync("src/app/cadastro/acoes.ts", "utf8");
  expect(pagina).toContain("Enviar solicitação");
  expect(pagina).not.toContain('type="password"');
  expect(acoes).not.toMatch(/signUp|inviteUserByEmail|createUser/);
});

for (const tipo of ["invite", "recovery"]) {
  test(`link de ${tipo} com sessao no fragmento`, () => {
    expect(
      sessaoDoFragmento(
        `#access_token=a&expires_in=3600&refresh_token=b%2Bc&type=${tipo}`,
      ),
    ).toEqual({ tipo, acesso: "a", renovacao: "b+c" });
  });
}

test("descarta links incompletos, com erro ou de outro fluxo", () => {
  for (const hash of [
    "",
    "#access_token=a&type=invite",
    "#type=recovery&refresh_token=b",
    "#access_token=a&refresh_token=b&type=invite&error=expired",
    "#access_token=a&refresh_token=b&type=signup",
  ]) {
    expect(sessaoDoFragmento(hash)).toBeNull();
  }
});
