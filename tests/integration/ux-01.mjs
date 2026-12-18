// Usar apenas com Next local iniciado como descrito em docs/ux-01.md.
// Simula HTTP (Auth, PostgREST e Storage), nao testa RLS nem o banco real.
import { testarNavegacao } from "./ux-02.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chromium, expect } from "@playwright/test";

const base = "http://127.0.0.1:45742";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const obra = { id: id(1), nome: "Obra piloto", status: "em_andamento", codigo: "UX", cidade: "Teste" };
const perfis = ["Campo", "Supervisão", "Leitura", "Gestão"].map((nome, i) => ({
  id: id(10 + i),
  nome,
  papel: i === 3 ? "gestor" : "colaborador",
  ativo: true,
  pode_editar_financeiro: i === 3,
}));
const tarefas = Array.from({ length: 15 }, (_, i) => ({
  id: id(100 + i),
  obra_id: obra.id,
  obras: obra,
  titulo: `Vistoria ${i + 1}`,
  status: i === 0 ? "concluido" : "pendente",
  aprovacao: i === 0 ? "aprovado" : "pendente",
  prioridade: "alta",
  prazo: i === 14 ? "2025-02-01" : null,
  responsavel_id: perfis[0].id,
  responsavel: perfis[0],
  supervisor_id: perfis[1].id,
  supervisor: perfis[1],
  criado_em: "2025-01-01T10:00:00Z",
  atualizado_em: "2025-01-01T10:00:00Z",
  localizacao_tipo: "nenhuma",
  exige_arquivo: true,
  exige_video: false,
  exige_foto: false,
  tarefa_medicoes: [],
}));
const alvo = tarefas.at(-1);
const anexos = [],
  historico = [];
let falhaCompras = false;
let falha = false,
  lento = false,
  envios = 0,
  consultasComPreco = 0,
  decisoes = 0;
const api = createServer(async (req, res) => {
  const { pathname, searchParams: q } = new URL(req.url, base);
  const partes = [];
  for await (const parte of req) partes.push(parte);
  const json = (v, status = 200) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": base,
      "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "*",
    });
    res.end(JSON.stringify(v));
  };
  if (req.method === "OPTIONS") return json({});
  if (pathname === "/auth/v1/user")
    return json({
      id: req.headers.authorization.split(" ").at(-1),
      aud: "authenticated",
      role: "authenticated",
    });
  if (req.method === "PUT" && pathname.startsWith("/storage/")) {
    envios++;
    return json({});
  }
  const body = partes.length ? JSON.parse(Buffer.concat(partes)) : null;
  if (pathname.startsWith("/storage/v1/object/upload/sign/"))
    return json({ url: pathname.replace("/storage/v1", "") + "?token=local" });
  if (pathname === "/storage/v1/object/sign/anexos")
    return json(
      body.paths.map((path) => ({ path, signedURL: "/object/sign/anexos/" + path + "?token=local" })),
    );
  const tabela = pathname.split("/").at(-1);
  if (/valor_contrato|valor_unitario/.test(q.get("select"))) consultasComPreco++;
  if (tabela === "tarefas" && q.has("offset")) {
    if (falha) return json({ message: "Falha simulada" }, 400);
    if (lento) await new Promise((r) => setTimeout(r, 800));
  }
  if (req.method === "POST") {
    if (tabela === "tarefa_anexos") {
      const a = { id: id(500), ...body };
      anexos.push(a);
      return json(a);
    }
    if (tabela === "tarefa_aprovacoes") {
      historico.push(body);
      return json(null);
    }
    return json({ message: "Operacao inesperada" }, 400);
  }
  if (tabela === "compra_itens" && falhaCompras) return json({ message: "Itens indisponiveis" }, 400);
  const dados = {
    obras: [obra], tarefas, perfis, tarefa_anexos: anexos,
    compras: [{ id: id(800), obra_id: obra.id, data_compra: "2026-12-01", fornecedor: "Fornecedor piloto" }],
    compra_itens: [{
      id: id(801), compra_id: id(800), "compras.obra_id": obra.id, descricao: "Cabo piloto",
      unidade: "m", quantidade: 5,
      ...(q.get("select")?.includes("valor_unitario") ? { valor_unitario: 5.5 } : {}),
    }],
  };
  let linhas = dados[tabela] ?? [];
  for (const [k, v] of q) {
    if (v.startsWith("eq.")) linhas = linhas.filter((x) => String(x[k]) === v.slice(3));
    if (v.startsWith("neq.")) linhas = linhas.filter((x) => String(x[k]) !== v.slice(4));
    if (v.startsWith("lt.")) linhas = linhas.filter((x) => x[k] && x[k] < v.slice(3));
    if (k === "or" && v.includes("inexistente")) linhas = [];
  }
  if (req.method === "PATCH") {
    if (tabela !== "tarefas" || !q.has("atualizado_em") || linhas.length !== 1) return json([], 200);
    Object.assign(linhas[0], body, { atualizado_em: new Date().toISOString() });
    decisoes++;
  }
  res.setHeader("Content-Range", `*/${linhas.length}`);
  if (q.has("limit")) linhas = linhas.slice(0, Number(q.get("limit")));
  return json(req.headers.accept?.includes("vnd.pgrst.object") ? (linhas[0] ?? null) : linhas);
});
await new Promise((resolve, reject) => api.on("error", reject).listen(45741, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: process.env.CANAL_NAVEGADOR || "chrome" });
let atual;
const errosPagina = [];
async function abrir(perfil, width, height) {
  const contexto = await browser.newContext({
    baseURL: base,
    viewport: { width, height },
    hasTouch: width === 390,
  });
  const user = perfis[perfil];
  const sessao = {
    user,
    access_token: user.id,
    refresh_token: "local",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  };
  await contexto.addCookies([
    {
      name: "sb-127-auth-token",
      url: base,
      value: "base64-" + Buffer.from(JSON.stringify(sessao)).toString("base64url"),
    },
  ]);
  const pagina = await contexto.newPage();
  pagina.on("pageerror", (e) => errosPagina.push(e.message));
  pagina.setDefaultTimeout(15000);
  atual = pagina;
  return pagina;
}
const link = (p, name) => p.getByRole("main").getByRole("link", { name });
const botao = (p, name) => p.getByRole("button", { name, exact: true });
const confirmar = (p, name) => botao(p.getByRole("dialog"), name).click();
const cabe = async (p, nome) => {
  await expect.poll(() => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  if (process.env.CAPTURAS_UX) await p.screenshot({ path: `${process.env.CAPTURAS_UX}/${nome}.png` });
};
try {
  const campo = await abrir(0, 390, 844);
  await campo.goto("/painel");
  await link(campo, /Tarefas atrasadas/).tap();
  await expect(campo.getByText("1 tarefa encontrada")).toBeVisible();
  await expect(link(campo, /Vistoria 15/)).toBeVisible();
  await link(campo, /Voltar ao painel/).tap();
  await link(campo, /Ver obras/).tap();
  await campo.getByLabel("Buscar", { exact: true }).fill("piloto");
  await campo.getByLabel("Buscar", { exact: true }).press("Enter");
  await campo.waitForURL(/busca=piloto/);
  const obras = campo.url();
  await link(campo, /Obra piloto/).tap();
  await expect(link(campo, /Ver tarefas/)).toBeVisible();
  await cabe(campo, "obra");
  await link(campo, /Ver tarefas/).tap();
  const busca = campo.getByLabel("Buscar tarefa", { exact: true });
  await busca.fill("Vistoria");
  await busca.press("Enter");
  await campo.waitForURL(/busca=Vistoria/);
  await campo.getByLabel("Status", { exact: true }).selectOption("pendente");
  await campo.waitForURL(/status=pendente/);
  const lista = campo.url();
  await expect(campo.getByText("14 tarefas encontradas")).toBeVisible();
  await cabe(campo, "tarefas");
  const alvoLink = link(campo, /Vistoria 15/);
  await alvoLink.scrollIntoViewIfNeeded();
  const posicao = await campo.evaluate(() => scrollY);
  await alvoLink.tap();
  await expect(botao(campo, "Concluir execução")).toBeDisabled();
  await expect(campo.getByRole("heading", { name: alvo.titulo })).toBeInViewport({ ratio: 1 });
  await cabe(campo, "execucao");
  await botao(campo, "Iniciar execução").tap();
  await confirmar(campo, "Iniciar execução");
  await expect(campo.getByText("Em execução", { exact: true })).toBeVisible();
  await campo
    .locator("input[type=file][multiple]")
    .setInputFiles({ name: "vistoria.pdf", mimeType: "application/pdf", buffer: Buffer.from("local") });
  await expect(botao(campo, "Concluir execução")).toBeEnabled({ timeout: 15000 });
  assert.equal(envios, 1);
  await botao(campo, "Concluir execução").tap();
  const folha = campo.getByRole("dialog", { name: "Concluir execução" });
  await expect(folha).toBeInViewport({ ratio: 0.99 });
  await expect(botao(folha, "Concluir execução")).toBeInViewport({ ratio: 1 });
  await folha.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await expect(folha).toHaveCSS("opacity", "1");
  const caixa = await folha.boundingBox();
  assert.ok(Math.abs(caixa.y + caixa.height - 844) < 2);
  await cabe(campo, "confirmacao");
  await campo.keyboard.press("Escape");
  await expect(botao(campo, "Concluir execução")).toBeFocused();
  assert.equal(alvo.status, "em_execucao");
  await botao(campo, "Concluir execução").tap();
  await confirmar(campo, "Concluir execução");
  await expect(campo.getByText("Aguardando aprovação", { exact: true })).toBeVisible();
  await expect(botao(campo, "Aprovar execução")).toHaveCount(0);
  await link(campo, /Voltar para tarefas/).tap();
  await expect(campo).toHaveURL(lista);
  await expect(busca).toHaveValue("Vistoria");
  await expect(campo.getByText(/O item não aparece/)).toBeVisible();
  await expect.poll(() => campo.evaluate(() => scrollY)).toBeGreaterThan(posicao - 500);
  await link(campo, /Voltar à obra/).tap();
  await link(campo, /Voltar para obras/).tap();
  await expect(campo).toHaveURL(obras);
  await link(campo, /Voltar ao painel/).tap();
  await expect(link(campo, /Aguardando aprovação/)).toContainText("1");
  console.log("OK campo: toque, upload, conclusão, cancelamento e volta");
  const supervisor = await abrir(1, 1440, 900);
  await supervisor.goto("/painel");
  const ordenarObras = supervisor.getByLabel("Ordenar obras");
  await ordenarObras.selectOption("nome");
  await link(supervisor, /Obra piloto/)
    .first()
    .click();
  await link(supervisor, /Voltar ao painel/).click();
  await expect(ordenarObras).toHaveValue("nome");
  await supervisor.getByLabel("Ordenar tarefas").selectOption("nome");
  await supervisor.getByRole("button", { name: /Obra piloto.*tipos de tarefa/ }).click();
  await botao(supervisor, "Próxima página").click();
  await supervisor
    .getByRole("button", { name: /Vistoria / })
    .first()
    .click();
  const urgente = link(supervisor, /Não iniciada.*criada em/).first();
  await urgente.click();
  await link(supervisor, /Voltar ao painel/).click();
  await expect(urgente).toBeFocused();
  await expect(supervisor.getByText("Página 2 de 2")).toBeVisible();
  await link(supervisor, /Aguardando aprovação/).press("Enter");
  await expect(supervisor.getByText("1 tarefa encontrada")).toBeVisible();
  await link(supervisor, /Vistoria 15/).press("Enter");
  await expect(botao(supervisor, "Aprovar execução")).toBeVisible();
  await cabe(supervisor, "revisao");
  await botao(supervisor, "Aprovar execução").press("Enter");
  alvo.atualizado_em = "2026-01-01T15:00:00Z";
  await confirmar(supervisor, "Aprovar execução");
  await expect(supervisor.getByRole("dialog").getByRole("alert")).toContainText("mudou");
  assert.equal(historico.length, 0);
  await botao(supervisor, "Atualizar tarefa").click();
  await supervisor.waitForLoadState("networkidle");
  await botao(supervisor, "Reprovar e pedir correção").click();
  const dialogo = supervisor.getByRole("dialog");
  await expect(botao(dialogo, "Reprovar e pedir correção")).toBeDisabled();
  await dialogo.getByRole("textbox").fill("Refazer acabamento");
  await confirmar(supervisor, "Reprovar e pedir correção");
  await expect(supervisor.getByText(/Motivo da reprovação: Refazer/)).toBeVisible();
  await campo.goto(`/tarefas/${alvo.id}`);
  await botao(campo, "Concluir execução").tap();
  await confirmar(campo, "Concluir execução");
  await expect(campo.getByText("Aguardando aprovação", { exact: true })).toBeVisible();
  assert.equal(alvo.aprovacao, "pendente");
  await supervisor.reload();
  await botao(supervisor, "Aprovar execução").press("Enter");
  await botao(supervisor.getByRole("dialog"), "Aprovar execução").evaluate((b) => {
    b.click();
    b.click();
  });
  await expect(supervisor.getByText(/Execução aprovada/)).toBeVisible();
  assert.deepEqual(
    historico.map((h) => h.decisao),
    ["reprovado", "aprovado"],
  );
  assert.equal(decisoes, 5);
  await link(supervisor, /Voltar para tarefas/).press("Enter");
  await expect(supervisor.getByText("Nenhuma tarefa encontrada")).toBeVisible();
  console.log("OK supervisor: teclado, versão desatualizada, clique duplo, aprovação e vazio");
  const leitura = await abrir(2, 1024, 768);
  await leitura.goto(`/obras/${obra.id}`);
  await link(leitura, /Ver tarefas/).click();
  await expect(leitura.getByText("15 tarefas encontradas")).toBeVisible();
  await cabe(leitura, "tablet");
  const primeiro = link(leitura, /Vistoria 11/);
  await primeiro.scrollIntoViewIfNeeded();
  const topo = (await primeiro.boundingBox()).y;
  await primeiro.press("Enter");
  await expect(leitura.getByText(/Somente o responsável/)).toBeVisible();
  await expect(botao(leitura, "Iniciar execução")).toHaveCount(0);
  await link(leitura, /Voltar para tarefas/).press("Enter");
  await expect(primeiro).toBeFocused();
  await expect.poll(async () => Math.abs((await primeiro.boundingBox()).y - topo)).toBeLessThan(5);
  assert.equal(consultasComPreco, 0);
  await leitura.goto("/tarefas/" + id(991));
  await expect(leitura.getByText(/indisponível ou sem acesso/)).toBeVisible();
  falha = true;
  await leitura.goto("/tarefas?busca=Vistoria");
  await expect(leitura.getByText(/Não foi possível carregar as tarefas/)).toBeVisible();
  falha = false;
  await botao(leitura, "Tentar novamente").click();
  await expect(leitura.getByText("15 tarefas encontradas")).toBeVisible();
  await leitura.setViewportSize({ width: 720, height: 450 });
  await expect(leitura.getByRole("navigation", { name: "Navegação principal" })).not.toBeVisible();
  await cabe(leitura, "zoom");
  const menu = botao(leitura, "Abrir menu");
  await menu.press("Enter");
  await expect(botao(leitura, "Fechar menu")).toBeFocused();
  await leitura.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  console.log("OK leitura: tablet, foco, posição, erro recuperável, acesso negado, largura reduzida");
  const gestor = await abrir(3, 1440, 900);
  await gestor.goto(`/obras/${obra.id}`);
  await expect(link(gestor, /Ver tarefas/)).toBeVisible();
  assert.ok(consultasComPreco > 0);
  await link(gestor, /Ver tarefas/).click();
  await gestor.getByRole("checkbox", { name: "Selecionar Vistoria 1", exact: true }).check();
  lento = true;
  await gestor
    .getByRole("form", { name: "Filtros de tarefas" })
    .getByLabel("Status", { exact: true })
    .selectOption("pendente");
  await expect(gestor.locator("form[aria-busy=true]")).toBeVisible();
  await expect(gestor.getByText(/1 fora do filtro/)).toBeVisible();
  await expect(botao(gestor, "Remover fora do filtro")).toBeVisible();
  assert.deepEqual(errosPagina, []);
  console.log("OK gestão: consulta financeira, carregamento e seleção oculta");
  await testarNavegacao({
    abrir, obra, cabe, botao, link,
    falharHistorico: (falhar) => { falhaCompras = falhar; },
    consultas: () => consultasComPreco,
  });
  assert.deepEqual(errosPagina, []);
} catch (e) {
  console.error(atual?.url(), (await atual?.locator("body").innerText()).slice(0, 1400));
  throw e;
} finally {
  await browser.close();
  api.close();
  api.closeAllConnections();
}
