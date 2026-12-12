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
