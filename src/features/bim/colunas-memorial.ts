// Algumas importacoes usam a coluna ITEM como codigo interno. Resolver pelos
// titulos da planilha, nunca pela posicao nem por semelhanca de descricao.
export function colunasMemorial(colunas: unknown) {
  if (!Array.isArray(colunas)) return;
  const col = (titulo: string) => {
    const achadas = colunas.filter(
      (c) =>
        typeof c?.nome === "string" &&
        c.nome
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .trim()
          .replace(/\s+/g, " ")
          .toLowerCase() === titulo,
    );
    const c = achadas.length === 1 && achadas[0];
    return c && typeof c.id === "string" && /^coluna_\d+$/.test(c.id)
      ? c
      : undefined;
  };
  const item = col("item"),
    codigo = col("codigo da composicao"),
    fonte = col("fonte");
  if (!codigo || item?.funcao !== "codigo" || codigo.id === item.id) return;
  return (
    linha: { item: string | null; codigo: string | null },
    dados: unknown,
  ) => {
    if (linha.item || !linha.codigo || !dados || typeof dados !== "object")
      return;
    const ler = (id: string) => {
      const v = (dados as Record<string, unknown>)[id];
      return typeof v === "string" || typeof v === "number"
        ? String(v).trim()
        : "";
    };
    const cod = ler(codigo.id);
    if (ler(item.id) !== linha.codigo.trim() || !/^[\w./-]{1,80}$/.test(cod))
      return;
    return {
      item: linha.codigo.trim(),
      codigo: cod,
      fontePlanilha: fonte ? ler(fonte.id) : undefined,
    };
  };
}
