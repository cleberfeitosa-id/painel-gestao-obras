# Ensaio local do consumidor IFC

Na raiz, instale as dependências do projeto com `npm ci`. Use um ambiente Python
com `pip install -r services/ifc-worker/requirements.txt` e Docker local.
Rode `bash services/ifc-worker/testar-local.sh`. O script precisa do commit de
laboratório `21733b2` disponível no Git. Ele lê somente a definição das tabelas
do candidato 0053, cria um PostgreSQL 17 descartável em loopback com obras e
perfis mínimos e encerra o contêiner ao sair. Não testa Supabase, RLS ou Storage.

`derivado.consumir(db, worker, raiz)` assume no máximo um job em conexão dedicada
autocommit. A raiz privada local contém obra/modelo/revisão/original.ifc, já
validado. Apenas o registro ready de bim_artefatos autoriza a leitura do cache
pelo consumidor local. O arquivo completo pode ficar órfão se houver queda
entre rename e commit. O retry repõe o arquivo na mesma chave. Não expor a
pasta em servidor estático. O manifesto usa metros nos eixos locais do Fragments
e centroide ponderado por área dos triângulos. Não representa centro de massa.

A execução Node tem limite de 120 s para a reserva de 180 s. Faltam processo
contínuo, heartbeat durante trabalhos longos, isolamento do parser, coleta de
órfãos e testes de carga. Use apenas fixtures sintéticas confiáveis. O teste
remove o original antes da reabertura, simula perda da reserva, queda e retry,
e verifica corrupção e preservação da revisão ativa.

## BIM-027 e abertura para conferência

A validação guarda a escala, schema, presença de IfcProjectedCRS, número de
pavimentos e GUIDs com representação. A transação que confirma o derivado
substitui esse resumo pelo relatório, grava o manifesto e define `ready` ou
`ready_with_warnings`. Uma representação sem malha, ausência de pavimentos ou
de CRS projetado gera aviso. O relatório não valida alinhamento geográfico.
Uma repetição sobre uma revisão pronta apenas verifica o artefato existente.
Nenhuma dessas operações altera a revisão ativa.

No piloto, a leitura requer o candidato de banco validado, acesso da sessão à
obra, par de revisor em BIM_REVISORES e original imutável no bucket privado
bim-assets em obra/modelo/revisão/original.ifc. Sem a variável não há consulta
às tabelas candidatas. Somente em ambiente de ensaio, conferir o relatório,
abrir uma revisão e conferir o SHA-256. Repetir com outra obra, revisor removido
e URL expirada. A assinatura dura 60 segundos. A retirada do revisor impede
novas assinaturas, mas uma URL já emitida pode valer até expirar.

O leitor baixa o original para memória no navegador e converte novamente para
preservar a consulta de propriedades elétricas. Ainda faltam transporte do
worker para Storage, envio pela interface, reabertura pelo cache com índice
semântico completo, testes reais de permissões e ativação explícita. Não usar
a configuração piloto na produção. O exemplo elétrico servido em desenvolvimento
é sintético, independente do bucket e da obra.
