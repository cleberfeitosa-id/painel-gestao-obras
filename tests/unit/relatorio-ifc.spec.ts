import { test, expect } from "@playwright/test";
import { acessoRevisoes, esquemaRevisao } from "@/features/bim/relatorio";
import { randomUUID } from "node:crypto";

test("leitura piloto restringe o par usuário e obra", () => {
  const obra = randomUUID(),
    usuario = randomUUID(),
    pares = obra + "/" + usuario;
  expect(acessoRevisoes(obra, usuario, pares)).toBe(true);
  expect(acessoRevisoes(randomUUID(), usuario, pares)).toBe(false);
  expect(acessoRevisoes(obra, randomUUID(), pares)).toBe(false);
  expect(acessoRevisoes(obra, usuario, "")).toBe(false);
});

test("revisões exigem caminho canônico, relatório coerente e hash", () => {
  const obra_id = randomUUID(),
    modelo_id = randomUUID(),
    id = randomUUID();
  const r = {
    id,
    obra_id,
    modelo_id,
    nome_arquivo: "a.ifc",
    sequencia: 1,
    tamanho_bytes: 500,
    checksum_sha256: "a".repeat(64),
    status: "ready_with_warnings",
    storage_path: [obra_id, modelo_id, id, "original.ifc"].join("/"),
    relatorio_validacao: {
      schema: "IFC4",
      metros: 0.001,
      niveis: 1,
      crs: false,
      total: 4,
      geometrias: 3,
      semGeometria: 0,
      avisos: ["SEM_CRS_PROJETADO"],
    },
  };
  expect(esquemaRevisao.safeParse(r).success).toBe(true);
  for (const alteracao of [
    { id: randomUUID() },
    { obra_id: randomUUID() },
    { modelo_id: randomUUID() },
    { status: "ready" },
    { status: "processing" },
    { checksum_sha256: "" },
    { storage_path: "../original.ifc" },
  ])
    expect(esquemaRevisao.safeParse({ ...r, ...alteracao }).success).toBe(
      false,
    );
});
