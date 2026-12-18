// Avaliar somente no servidor. A lista limita o rollout, sem substituir a RLS.
export function navegacaoIfc(
  ativo = process.env.BIM_VIEWER_ENABLED,
  obras = process.env.BIM_VIEWER_OBRAS,
) {
  if (ativo !== undefined && ativo.trim().toLowerCase() !== "true") return "oculto";
  return obras?.trim() ? "seletor" : "direto";
}

export function visualizadorAtivo(
  obra: string,
  ativo = process.env.BIM_VIEWER_ENABLED,
  obras = process.env.BIM_VIEWER_OBRAS,
) {
  if (navegacaoIfc(ativo, obras) === "oculto") return false;
  if (!obras?.trim()) return true;
  const permitidas = obras
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);
  return permitidas.includes(obra.toLowerCase());
}
