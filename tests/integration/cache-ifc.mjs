// CANAL_NAVEGADOR=chrome node tests/integration/cache-ifc.mjs
// Perfil descartavel do Playwright. Sem Next, servidor HTTP, credenciais ou rede.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import ts from "typescript";

const browser = await chromium.launch({ channel: process.env.CANAL_NAVEGADOR });
try {
  const page = await browser.newPage();
  const origem = "https://ifc.invalid/";
  const scripts = new Map();
  for (const nome of ["arquivo-ifc", "derivado-ifc", "cache-ifc"]) {
    const fonte = new URL(
      "../../src/features/bim/" + nome + ".ts",
      import.meta.url,
    );
    const { outputText } = ts.transpileModule(await readFile(fonte, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    });
    scripts.set(origem + nome, outputText);
  }
  await page.route("**/*", (rota) => {
    const url = rota.request().url();
    if (url === origem)
      return rota.fulfill({
        contentType: "text/html",
        body: '<script type="importmap">{"imports":{"@/features/bim/":"/"}}</script>',
      });
    if (scripts.has(url))
      return rota.fulfill({
        contentType: "text/javascript",
        body: scripts.get(url),
      });
    return rota.abort();
  });
  await page.goto(origem);
  const inicializar = () =>
    page.evaluate(async () => {
      const { guardarCacheIfc, lerCacheIfc } = await import("/cache-ifc");
      const { empacotarIfc } = await import("/derivado-ifc");
      const dados = new Uint8Array([4, 7, 9]);
      const itens = [{ nome: "Nome confidencial", campos: [{ valor: 13 }] }];
      const meta = { representados: [77] };
      const pacote = empacotarIfc({ dados, itens, meta });
      const segredo = "a".repeat(64);
      const escopo = "usuario:obra";
      const hash = "b".repeat(64);
      window.salvarGrande = async (h) => {
        const bytes = new Uint8Array(140 * 1024 ** 2);
        bytes.set([5, 8, 9]);
        const grande = empacotarIfc({ dados: bytes, itens, meta });
        await guardarCacheIfc(escopo, h, grande, segredo);
      };
      window.lerGrande = async (h) => {
        const leitura = await lerCacheIfc(escopo, h, segredo);
        return leitura && [leitura.dados.length, leitura.dados[0]];
      };
      window.salvar = (h = hash) => guardarCacheIfc(escopo, h, pacote, segredo);
      window.ler = async (s = escopo, h = hash, k = segredo) => {
        const r = await lerCacheIfc(s, h, k);
        return r && [r.itens, r.meta, ...r.dados];
      };
      window.registros = (adulterar = false) =>
        new Promise((resolve, reject) => {
          const abertura = indexedDB.open("bim-derivados", 1);
          abertura.onerror = () => reject(abertura.error);
          abertura.onsuccess = () => {
            const db = abertura.result;
            const tx = db.transaction("modelos", "readwrite");
            const tabela = tx.objectStore("modelos");
            const lista = tabela.getAll();
            lista.onsuccess = () => {
              if (adulterar) {
                const item = lista.result[0];
                new Uint8Array(item.pacote)[0] ^= 1;
                tabela.put(item);
              }
            };
            tx.oncomplete = () => resolve(lista.result);
            tx.onabort = () => reject(tx.error);
            db.close();
          };
        });
      return [itens, meta, ...dados];
    });
  const esperado = await inicializar();
  await page.evaluate(() => window.salvar());
  const campos = await page.evaluate(async () => {
    const [item] = await window.registros();
    if (
      !item ||
      item.id.includes("usuario:obra") ||
      item.id.includes("b".repeat(64))
    )
      throw Error("Identificador invalido");
    if (new TextDecoder().decode(item.pacote).includes("confidencial"))
      throw Error("Pacote em texto claro");
    return Object.keys(item).sort();
  });
  assert.deepEqual(campos, ["criado", "id", "iv", "pacote"]);
  await page.reload();
  await inicializar();
  assert.deepEqual(await page.evaluate(() => window.ler()), esperado);
  assert.equal(await page.evaluate(() => window.ler("outra:obra")), undefined);
  assert.equal(
    await page.evaluate(() => window.ler("usuario:outra")),
    undefined,
  );
  assert.equal(
    await page.evaluate(() => window.ler(undefined, "d".repeat(64))),
    undefined,
  );
  assert.equal(
    await page.evaluate(() => window.ler(undefined, undefined, "c".repeat(64))),
    undefined,
  );
  assert.equal(
    await page.evaluate(() => window.ler(undefined, undefined, null)),
    undefined,
  );
  await page.evaluate(async () => {
    await window.registros(true);
  });
  assert.equal(await page.evaluate(() => window.ler()), undefined);
  await page.evaluate(() => window.salvar());
  assert.deepEqual(await page.evaluate(() => window.ler()), esperado);
  const quantidade = await page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await window.salvar(String(i).repeat(64));
    return (await window.registros()).length;
  });
  assert.equal(quantidade, 4);
  await page.evaluate(() => {
    const antes = Date.now();
    Date.now = () => antes + 61 * 60 * 1000;
  });
  assert.equal(
    await page.evaluate(() => window.ler(undefined, "4".repeat(64))),
    undefined,
  );
  assert.equal(
    await page.evaluate(async () => (await window.registros()).length),
    0,
  );
  await page.reload();
  await inicializar();
  await page.evaluate(() => window.salvarGrande("a".repeat(64)));
  await page.reload();
  await inicializar();
  assert.deepEqual(
    await page.evaluate(() => window.lerGrande("a".repeat(64))),
    [140 * 1024 ** 2, 5],
  );
  await page.evaluate(() => window.salvarGrande("b".repeat(64)));
  assert.equal(
    await page.evaluate(() => window.lerGrande("a".repeat(64))),
    undefined,
  );
  console.log(
    "OK · IndexedDB, recarga, escopo, chave, integridade, recuperação, limite e expiração",
  );
} finally {
  await browser.close();
}
