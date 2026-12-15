import { test, expect } from "@playwright/test";
import {
  erroArquivoIfc,
  hashIfc,
  LIMITE_IFC,
  PARTE_IFC,
} from "@/features/bim/arquivo-ifc";
import {
  esquemaModelo,
  modelosCompletos,
  partesModelo,
} from "@/features/bim/partes-ifc";

const modelo = {
  nome: "Elétrica – Bloco A.IFC",
  tamanho: 51 * 1024 ** 2,
  hash: "a".repeat(64),
};
const criado = "2026-12-15T10:00:00Z";
const objetos = partesModelo(modelo).map((p) => ({
  name: p.nome,
  metadata: { size: p.tamanho },
  created_at: criado,
}));

test("IFC maior que 50 MiB aparece somente com todas as partes íntegras em tamanho", () => {
  expect(objetos.map((o) => o.metadata.size)).toEqual([
    PARTE_IFC,
    PARTE_IFC,
    PARTE_IFC,
    3 * 1024 ** 2,
  ]);
  expect(modelosCompletos([...objetos].reverse())).toEqual([
    { ...modelo, criado },
  ]);
  expect(modelosCompletos(objetos.slice(0, -1))).toEqual([]);
  expect(
    modelosCompletos([
      ...objetos.slice(0, -1),
      { ...objetos[3], metadata: { size: 1 } },
    ]),
  ).toEqual([]);
});

test("o mesmo nome admite outros conteúdos e o limite de 500 MiB permite uma última parte de 4 MiB", () => {
  expect(partesModelo({ ...modelo, tamanho: LIMITE_IFC })).toHaveLength(32);
  expect(partesModelo({ ...modelo, hash: "b".repeat(64) })[0].nome).not.toBe(
    objetos[0].name,
  );
  expect(partesModelo({ ...modelo, tamanho: LIMITE_IFC }).at(-1)?.tamanho).toBe(
    4 * 1024 ** 2,
  );
  expect(partesModelo({ ...modelo, tamanho: PARTE_IFC * 2 })).toHaveLength(2);
  for (const invalido of [
    { nome: "../a.ifc" },
    { nome: "a.exe" },
    { hash: "a/b" },
    { tamanho: 0 },
    { tamanho: LIMITE_IFC + 1 },
  ])
    expect(esquemaModelo.safeParse({ ...modelo, ...invalido }).success).toBe(
      false,
    );
});

test("verifica assinatura STEP e detecta alteração de conteúdo de mesmo tamanho", async () => {
  const arquivo = new File(["ISO-10303-21;\nEND-ISO-10303-21;"], modelo.nome);
  expect(await erroArquivoIfc(arquivo)).toBeUndefined();
  expect(
    await erroArquivoIfc(new File(["incompleto"], modelo.nome)),
  ).toBeTruthy();
  const bytes = await arquivo.arrayBuffer();
  const hash = await hashIfc(bytes);
  new Uint8Array(bytes)[0]++;
  expect(await hashIfc(bytes)).not.toBe(hash);
});
