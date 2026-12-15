import { expect, test } from "@playwright/test";
import { linhasCorte } from "@/features/bim/corte-horizontal";
test("corte horizontal interpola as duas arestas e ignora faces coplanares", () => {
  const pontos = [0, 0, 0, 2, 2, 0, 2, 2, 4];
  expect([...linhasCorte(pontos, [0, 1, 2], 1)]).toEqual([1, 1, 0, 1, 1, 2]);
  expect(linhasCorte(pontos, [0, 1, 2], 3)).toHaveLength(0);
  expect(linhasCorte(pontos, [0, 1, 2], 2)).toHaveLength(0);
  expect(linhasCorte([0, 1, 0, 2, 1, 0, 2, 1, 4], [0, 1, 2], 1)).toHaveLength(
    0,
  );
});
