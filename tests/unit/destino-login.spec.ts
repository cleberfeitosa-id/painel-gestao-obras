import { expect, test } from "@playwright/test";
import { destinoLogin } from "@/lib/destino-login";

test("mantem a obra, o servico e os filtros da navegacao", () => {
  for (const destino of [
    "/obras/abc-123/compras?servico=123&insumo=456",
    "/obras/abc-123/bim?orcamento=789",
    "/obras/abc-123/compras?busca=Caixa%20%26%20a%C3%A7o#compra-1",
    "/tarefas?tag=a&tag=b",
    "/relatorios/2026-12-17",
    "/painel",
  ]) {
    expect(destinoLogin(destino)).toBe(destino);
  }
});

test("descarta o identificador de transporte do Next", () => {
  expect(destinoLogin("/obras/x/bim?_rsc=a&orcamento=b&_rsc=c")).toBe(
    "/obras/x/bim?orcamento=b",
  );
});

test("usa o painel quando falta destino ou o caminho nao e interno e protegido", () => {
  for (const destino of [
    null,
    undefined,
    {},
    "",
    "obras/123",
    "https://example.invalid",
    "//example.invalid",
    "/\\example.invalid",
    "/%2Fexample.invalid",
    "/obras/../login",
    "/obras/%2e%2e/auth",
    "/obras/\nfora",
    "/login",
    "/auth/confirmar",
    "/cadastro",
    "/definir-senha",
    "/obras-falsas",
  ]) {
    expect(destinoLogin(destino)).toBe("/painel");
  }
});
