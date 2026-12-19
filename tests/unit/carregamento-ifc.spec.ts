import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { PARTE_IFC } from "@/features/bim/arquivo-ifc";
import { guardarCacheIfc, lerCacheIfc } from "@/features/bim/cache-ifc";
import {
  desempacotarIfc,
  empacotarIfc,
  type LeituraIfc,
} from "@/features/bim/derivado-ifc";
import { baixarModeloIfc } from "@/features/bim/transporte-ifc";

const leitura: LeituraIfc = {
  dados: new Uint8Array([0, 255, 2, 0]),
  itens: [
    {
      exp: 14,
      guid: "ABC",
      nome: "Parede térrea",
      classe: "IFCWALL",
      local: "Térreo",
      tipo: "Alvenaria",
      materiais: ["Bloco cerâmico"],
      colide: false,
      caixas: [],
      faces: 12,
      campos: [{ conjunto: "Paredes", nome: "Área", valor: 12, unidade: "m²" }],
    },
  ],
  meta: {
    schema: "IFC4",
    metros: 1,
    crs: false,
    niveis: 1,
    representados: [14],
  },
};
const hash = "a".repeat(64);
const pacote = empacotarIfc(leitura)!;

test("reutiliza geometria e quantitativos, sem compartilhar objetos mutáveis ou IDs da cena", async () => {
  await guardarCacheIfc("ana:obra", hash, pacote);
  const inicial = await lerCacheIfc("ana:obra", hash);
  expect(inicial).toEqual(leitura);
  inicial!.itens[0].id = 42;
  structuredClone(inicial!.dados, { transfer: [inicial!.dados.buffer] });
  expect(await lerCacheIfc("ana:obra", hash)).toEqual(leitura);
  expect(await lerCacheIfc("outra:obra", hash)).toBeUndefined();
  expect(await lerCacheIfc("ana:outra", hash)).toBeUndefined();
  expect(await lerCacheIfc("ana:obra", "b".repeat(64))).toBeUndefined();
});

test("mantém quatro derivados locais, expira após uma hora e ignora dados truncados", async () => {
  const escopo = "ana:teste";
  for (let i = 0; i < 5; i++) await guardarCacheIfc(escopo, String(i), pacote);
  expect(await lerCacheIfc(escopo, "0")).toBeUndefined();
  expect(await lerCacheIfc(escopo, "1")).toEqual(leitura);
  const agora = Date.now;
  try {
    Date.now = () => agora() + 61 * 60 * 1000;
    expect(await lerCacheIfc(escopo, "4")).toBeUndefined();
  } finally {
    Date.now = agora;
  }
  expect(() => desempacotarIfc(pacote.slice(0, 5))).toThrow();
  await guardarCacheIfc(escopo, hash, pacote.slice(0, 5));
  expect(await lerCacheIfc(escopo, hash)).toBeUndefined();
});

test("sem IndexedDB, a aba só recupera o pacote com o mesmo escopo, modelo e chave", async () => {
  const escopo = "ana:nuvem";
  const chave = "b".repeat(64);
  await guardarCacheIfc(escopo, hash, pacote, chave);
  expect(await lerCacheIfc(escopo, hash, chave)).toEqual(leitura);
  expect(await lerCacheIfc(escopo, hash)).toBeUndefined();
  expect(await lerCacheIfc("outra:nuvem", hash, chave)).toBeUndefined();
  expect(await lerCacheIfc(escopo, "d".repeat(64), chave)).toBeUndefined();
  expect(await lerCacheIfc(escopo, hash, "c".repeat(64))).toBeUndefined();
});

test("baixa até três partes em paralelo, recompõe na ordem original e verifica o hash", async () => {
  const sha = createHash("sha256");
  const partes = ["0", "1", "2", "3"].map((_, i) => {
    const bytes = new Uint8Array(i === 3 ? 17 : PARTE_IFC).fill(i);
    sha.update(bytes);
    return new Blob([bytes]);
  });
  const modelo = {
    hash: sha.digest("hex"),
    nome: "A.ifc",
    tamanho: 3 * PARTE_IFC + 17,
  };
  const progresso: number[] = [];
  const ordem: number[] = [];
  let ativas = 0;
  let pico = 0;
  const {
    original,
    bytes,
    hash: conferido,
  } = await baixarModeloIfc(
    modelo,
    ["0", "1", "2", "3"],
    new AbortController().signal,
    (n) => progresso.push(n),
    async (url, init) => {
      expect(init).toMatchObject({
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      const i = Number(url);
      pico = Math.max(pico, ++ativas);
      await Promise.resolve();
      if (i === 0) await Promise.resolve();
      ativas--;
      ordem.push(i);
      return new Response(partes[i]);
    },
  );
  expect(pico).toBe(3);
  expect(ordem[0]).not.toBe(0);
  expect(original.size).toBe(modelo.tamanho);
  expect(bytes.byteLength).toBe(modelo.tamanho);
  expect(conferido).toBe(modelo.hash);
  expect(progresso).toEqual([0, 1, 2, 3, 4]);
});

test("rejeita partes ausentes, parciais e conteúdo adulterado de tamanho correto", async () => {
  const modelo = { hash, nome: "A.ifc", tamanho: 2 };
  const baixar = (urls: string[], conteudo: string) =>
    baixarModeloIfc(
      modelo,
      urls,
      new AbortController().signal,
      () => {},
      async () => new Response(conteudo),
    );
  await expect(baixar([], "")).rejects.toThrow("Partes");
  await expect(baixar(["1"], "x")).rejects.toThrow("Tamanho");
  await expect(baixar(["1"], "xx")).rejects.toThrow("Integridade");
});

test("cancelamento e erro interrompem as partes pendentes", async () => {
  for (const cancelar of [true, false]) {
    const controle = new AbortController();
    let abortadas = 0;
    const pendente = baixarModeloIfc(
      { hash, nome: "A.ifc", tamanho: PARTE_IFC * 3 + 1 },
      ["0", "1", "2", "3"],
      controle.signal,
      () => {},
      async (url, init) => {
        if (!cancelar && url === "0") throw Error("Falha de rede");
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            abortadas++;
            reject(Error("Cancelado"));
          });
        });
      },
    );
    if (cancelar) controle.abort();
    await expect(pendente).rejects.toThrow();
    expect(abortadas).toBe(cancelar ? 3 : 2);
  }
});

test("reutiliza campos comuns no pacote e conserva os dados em cada leitura", () => {
  const texto = "Ficha do fabricante".repeat(100);
  const comum = { conjunto: "Tipo", nome: "Catálogo", valor: texto };
  const itens = [1, 2, 3].map((exp) => ({
    ...leitura.itens[0],
    exp,
    campos: [comum, { conjunto: "Instância", nome: "Número", valor: exp }],
  }));
  const pacote = empacotarIfc({ ...leitura, itens })!;
  expect(new TextDecoder().decode(pacote).split(texto)).toHaveLength(2);
  expect(desempacotarIfc(pacote).itens).toEqual(itens);
});

test("conserva apenas um pacote grande por aba sem expulsar um pequeno recente", async () => {
  const grande = empacotarIfc({
    ...leitura,
    dados: new Uint8Array(40 * 1024 ** 2),
  })!;
  const escopo = "teste:grande";
  await guardarCacheIfc(escopo, "pequeno", pacote);
  await guardarCacheIfc(escopo, "anterior", grande);
  await guardarCacheIfc(escopo, "atual", grande);
  expect(await lerCacheIfc(escopo, "anterior")).toBeUndefined();
  expect((await lerCacheIfc(escopo, "atual"))?.itens).toEqual(leitura.itens);
  expect(await lerCacheIfc(escopo, "pequeno")).toEqual(leitura);
});
