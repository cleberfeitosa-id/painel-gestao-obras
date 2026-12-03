import { expect, test } from "@playwright/test";
import { buscarTodasAsPaginas } from "../../src/lib/paginacao";

test("carrega e preserva ordenacao dos resultados alem de 600 itens", async () => {
  const todos = Array.from({ length: 650 }, (_, indice) => ({
    id: indice + 1,
    ordem: indice + 1,
  }));
  const offsets: number[] = [];

  const resultado = await buscarTodasAsPaginas(200, async (inicio, fim) => {
    offsets.push(inicio);
    return todos.slice(inicio, fim + 1);
  });

  expect(resultado).toHaveLength(650);
  expect(resultado[0].ordem).toBe(1);
  expect(resultado.at(-1)?.ordem).toBe(650);
  expect(offsets).toEqual([0, 200, 400, 600]);
});
