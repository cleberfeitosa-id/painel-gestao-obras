// Executado pelo ensaio ux-01.mjs, no mesmo servidor local e com as mesmas sessoes ficticias.
import assert from "node:assert/strict";
import { expect } from "@playwright/test";

export async function testarNavegacao({ abrir, obra, cabe, botao, link, falharHistorico, consultas }) {
  const detalhe = `/obras/${obra.id}`;
  const pc = await abrir(3, 1440, 900);
  const menu = (p) => p.getByRole("navigation", { name: "Navegação principal" });
  const item = (p, name) => menu(p).getByRole("link", { name, exact: true });
  await pc.goto("/painel");
  await expect(menu(pc).locator("[aria-current]")).toHaveText("Painel");
  await cabe(pc, "depois-painel");
  await item(pc, "Compras").click();
  await expect(pc).toHaveURL(/obras\?modulo=compras/);
  await expect(menu(pc).locator("[aria-current]")).toHaveText("Compras");
  await expect(item(pc, "Obras")).toHaveAttribute("href", "/obras");
  await expect(link(pc, /Nova obra/)).toHaveCount(0);
  await expect(link(pc, /Abrir Compras/)).toBeVisible();
  await cabe(pc, "depois-compras");
  const busca = pc.getByLabel("Buscar", { exact: true });
  await busca.fill("inexistente");
  await busca.press("Enter");
  await expect(pc.getByText("Nenhuma obra encontrada")).toBeVisible();
  await botao(pc, "Limpar").click();
  await expect(link(pc, /Abrir Compras/)).toBeVisible();
  await busca.fill("piloto");
  await pc.getByLabel("Status", { exact: true }).selectOption("em_andamento");
  await pc.waitForURL(/busca=piloto/);
  const origem = pc.url();
  const abrirCompras = link(pc, /Abrir Compras/);
  await abrirCompras.press("Enter");
  await expect(pc).toHaveURL(/\/compras\?voltar=/);
  await expect(menu(pc).locator("[aria-current]")).toHaveText("Compras");
  await expect(item(pc, "Tarefas")).toHaveAttribute("href", `/tarefas?obra=${obra.id}`);
  await expect(pc.getByText(/Total comprado/)).toContainText("27,50");
  await expect(pc.getByText("Cabo piloto")).toBeVisible();
  await pc.getByLabel("Buscar no histórico").fill("Cabo");
  await pc.getByLabel("Buscar no histórico").press("Enter");
  await pc.waitForURL(/busca=Cabo/);
  await link(pc, /Voltar à seleção de obra/).click();
  await expect(pc).toHaveURL(origem);
  await expect(busca).toHaveValue("piloto");
  await expect(abrirCompras).toBeFocused();
  await pc.goto("/obras/nova");
  await expect(item(pc, "Compras")).toHaveAttribute("href", "/obras?modulo=compras");
  await item(pc, "Modelo IFC").click();
  await expect(link(pc, /Abrir Modelo IFC/)).toBeVisible();
  await link(pc, /Abrir Modelo IFC/).click();
  await expect(pc).toHaveURL(/\/bim\?voltar=/);
  await link(pc, /Voltar à seleção de obra/).click();
  await expect(pc).toHaveURL(/obras\?modulo=bim/);
  console.log("OK seletor, cadastro sem obra, filtros, histórico financeiro, foco e retorno do IFC");
  await pc.goto(`/levantamento?obra=${obra.id}`);
  await expect(item(pc, "Compras")).toHaveAttribute("href", `${detalhe}/compras`);
  await pc.getByLabel("Filtrar por obra", { exact: true }).selectOption("todas");
  await expect(item(pc, "Compras")).toHaveAttribute("href", "/obras?modulo=compras");
  await pc.setViewportSize({ width: 390, height: 844 });
  await cabe(pc, "levantamento-movel");
  await pc.context().close();

  const movel = await abrir(2, 390, 844);
  await movel.goto("/painel");
  await cabe(movel, "painel-movel");
  const abrirMenu = botao(movel, "Abrir menu");
  await abrirMenu.tap();
  await expect(botao(movel, "Fechar menu")).toBeFocused();
  await cabe(movel, "depois-menu");
  for (let i = 0; i < 22; i++) {
    await movel.keyboard.press("Tab");
    assert.ok(
      await movel.evaluate(
        () => !document.activeElement.closest("main,aside,header,[data-menu-trigger]"),
      ),
    );
  }
  await movel.keyboard.press("Escape");
  await expect(abrirMenu).toBeFocused();
  await abrirMenu.tap();
  await item(movel, "Compras").tap();
  await expect(movel.getByRole("dialog")).toHaveCount(0);
  await expect(link(movel, /Abrir Compras/)).toBeVisible();
  await cabe(movel, "seletor-movel");
  const antes = consultas();
  await link(movel, /Abrir Compras/).tap();
  await expect(movel.getByText(/Somente consulta/)).toBeVisible();
  await expect(movel.getByText("Cabo piloto")).toBeVisible();
  await expect(movel.getByRole("main")).not.toContainText("R$");
  await expect(
    movel.getByRole("button", { name: /Editar compra|Excluir compra|Nova compra/ }),
  ).toHaveCount(0);
  await cabe(movel, "consulta-movel");
  await movel.setViewportSize({ width: 320, height: 568 });
  await cabe(movel, "consulta-estreita");
  await movel.setViewportSize({ width: 390, height: 844 });
  await movel.goto(`${detalhe}/compras?historico=antigo`);
  await expect(movel.getByRole("main").getByRole("alert")).toContainText("não está disponível");
  falharHistorico(true);
  await movel.goto(`${detalhe}/compras`);
  await expect(movel.getByRole("main").getByRole("alert")).toContainText("histórico completo");
  falharHistorico(false);
  await botao(movel, "Tentar novamente").tap();
  await expect(movel.getByText("Cabo piloto")).toBeVisible();
  assert.equal(consultas(), antes);
  await abrirMenu.tap();
  await movel.setViewportSize({ width: 1024, height: 768 });
  await expect(movel.getByRole("dialog")).toHaveCount(0);
  await expect(menu(movel).locator("[aria-current]")).toHaveText("Compras");
  await cabe(movel, "consulta-tablet");
  await movel.emulateMedia({ media: "print" });
  await expect(menu(movel)).not.toBeVisible();
  await movel.emulateMedia({ media: "screen" });
  await movel.setViewportSize({ width: 320, height: 568 });
  await movel.goto("/painel");
  await cabe(movel, "painel-estreito");
  await movel.context().close();
  console.log(
    "OK toque, Tab, Escape, consulta sem preço, revisão indisponível, erro recuperável e impressão",
  );
}
