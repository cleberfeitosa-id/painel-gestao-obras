export async function buscarTodasAsPaginas<T>(
  tamanhoPagina: number,
  buscarPagina: (inicio: number, fim: number) => Promise<T[]>,
): Promise<T[]> {
  if (!Number.isInteger(tamanhoPagina) || tamanhoPagina < 1) {
    throw new RangeError("tamanhoPagina deve ser um inteiro positivo");
  }

  const resultados: T[] = [];
  for (let inicio = 0; ; inicio += tamanhoPagina) {
    const pagina = await buscarPagina(inicio, inicio + tamanhoPagina - 1);
    resultados.push(...pagina);
    if (pagina.length < tamanhoPagina) return resultados;
  }
}
