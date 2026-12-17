// Executar somente com o Painel e o Supabase de testes locais.
// LOGIN_TESTE_EMAIL, LOGIN_TESTE_SENHA e LOGIN_TESTE_OBRAS (JSON com duas obras
// e seus IDs de orcamento, servico aprovado e insumo). Nao grava dados da obra.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const { LOGIN_TESTE_EMAIL: email, LOGIN_TESTE_SENHA: senha } = process.env;
const obras = JSON.parse(process.env.LOGIN_TESTE_OBRAS ?? "[]");
const origem = new URL(process.env.NEXT_PUBLIC_APP_URL);
for (const url of [origem, new URL(process.env.NEXT_PUBLIC_SUPABASE_URL)]) {
  assert.equal(url.hostname, "127.0.0.1", "Use apenas o ambiente local");
}
assert.ok(email && senha);
assert.equal(obras.length, 2);
assert.notEqual(obras[0].obra_id, obras[1].obra_id);

const browser = await chromium.launch({ channel: process.env.CANAL_NAVEGADOR });
try {
  for (const obra of obras) {
    const { obra_id, orcamento_id, item_id, componente_id } = obra;
    const base = "/obras/" + obra_id;
    const compras =
      base + "/compras?servico=" + item_id + "&insumo=" + componente_id;
    const bim = base + "/bim?orcamento=" + orcamento_id;
    for (const destino of [compras, bim]) {
      const ancora =
        destino === compras && obra === obras[0]
          ? "#compra-11111111-1111-4111-8888-111111111111"
          : "";
      const context = await browser.newContext();
      const page = await context.newPage();
      const login = page
        .locator("form")
        .filter({ has: page.locator('[name="senha"]') });
      const retorno = login.locator('[name="redirecionar"]');
      const abrir = (caminho) => page.goto(new URL(caminho, origem).href);
      const entrar = async (valor) => {
        await login.locator('[name="email"]').fill(email);
        await login.locator('[name="senha"]').fill(valor);
        await login.getByRole("button", { name: "Entrar" }).click();
      };
      try {
        await abrir(destino + ancora);
        const url = new URL(page.url());
        assert.equal(url.pathname, "/login");
        assert.deepEqual([...url.searchParams], [["redirecionar", destino]]);
        await expect(retorno).toHaveValue(destino);
        if (destino === compras) {
          await entrar(senha + "-incorreta");
          await expect(login.getByRole("alert")).toBeVisible();
          await expect(retorno).toHaveValue(destino);
        }
        await entrar(senha);
        await expect(page).toHaveURL(new URL(destino + ancora, origem).href);
        if (destino === compras) {
          await expect(
            page.getByText(obra.obra + " · custo", { exact: false }),
          ).toBeVisible();
          await expect(page.getByLabel("Serviço IFC")).toHaveValue(item_id);
          const saldo = page.getByLabel("Saldo por serviço");
          await expect(saldo.locator("article.border-teal-600")).toContainText(
            obra.material,
          );
        } else {
          await expect(
            page.getByLabel("Modelo IFC de " + obra.obra),
          ).toBeVisible();
        }
        // Uma aba ja autenticada deve aproveitar o mesmo link de login.
        url.hash = "";
        await page.goto(url.href);
        await expect(page).toHaveURL(new URL(destino, origem).href);
        await abrir("/login?redirecionar=%2Flogin");
        await expect(page).toHaveURL(new URL("/painel", origem).href);
        console.log("OK", obra.obra, destino === compras ? "Compras" : "IFC");
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
