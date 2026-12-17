// Apenas um aviso. Nenhum dado da obra transita entre abas.
export const EVENTO_AVANCO = "ifc-avanco";

export function canalAvanco() {
  try {
    return new BroadcastChannel(EVENTO_AVANCO);
  } catch {
    return null;
  }
}

export function avisarAvanco() {
  window.dispatchEvent(new Event(EVENTO_AVANCO));
  const canal = canalAvanco();
  if (!canal) return;
  try {
    canal.postMessage(null);
  } finally {
    canal.close();
  }
}
