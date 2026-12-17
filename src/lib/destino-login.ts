// Somente rotas de (protegido). Os segmentos atuais sao nomes, datas e IDs.
const CAMINHO_INTERNO =
  /^\/(?:painel|obras|tarefas|calendario|levantamento|plantas|relatorios|rdo|usuarios)(?:\/[\w-]+)*\/?$/;

export function destinoLogin(valor: unknown): string {
  if (typeof valor !== "string" || /[\p{Cc}\\]/u.test(valor)) return "/painel";
  const caminho = valor.split(/[?#]/, 1)[0];
  if (!CAMINHO_INTERNO.test(caminho)) return "/painel";

  const url = new URL(valor, "https://painel.invalid");
  // O Next usa este parametro em navegacoes RSC. Ele nao integra o filtro da obra.
  if (url.searchParams.has("_rsc")) url.searchParams.delete("_rsc");
  return url.pathname + url.search + url.hash;
}
