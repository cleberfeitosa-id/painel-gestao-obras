import { motivos, type Relatorio } from "@/features/bim/relatorio";
export function RelatorioImportacao({
  dados,
  local = false,
}: {
  dados: Relatorio;
  local?: boolean;
}) {
  return (
    <section className="resumo-importacao">
      <h3>
        {local ? "Prévia no navegador" : "Relatório de importação"} ·{" "}
        {dados.avisos.length ? "Com avisos" : "Sem avisos"}
      </h3>
      <p>
        {dados.schema} ·{" "}
        {dados.metros
          ? dados.metros.toLocaleString("pt-BR", {
              maximumSignificantDigits: 6,
            }) + " m por unidade"
          : "Escala pendente"}{" "}
        · {dados.niveis} {dados.niveis === 1 ? "pavimento" : "pavimentos"}
      </p>
      <p>
        {dados.total} {local ? "elementos" : "produtos"} · {dados.geometrias}{" "}
        com geometria · Representações sem malha: {dados.semGeometria}
      </p>
      <p>CRS projetado {dados.crs ? "identificado" : "não identificado"}</p>
      {dados.avisos.map((a) => (
        <p key={a} className="aviso-importacao">
          • {motivos[a]}
        </p>
      ))}
      <small>
        {local
          ? "Conferência preliminar. Não substitui a validação do servidor."
          : "Abrir para conferência mantém a revisão ativa da obra."}
      </small>
    </section>
  );
}
