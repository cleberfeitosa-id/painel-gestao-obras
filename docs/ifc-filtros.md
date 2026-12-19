# IFC · Explorar, quantificar e conferir por propriedades

Contrato de produto e operação · 19/12/2026 · plano diretor IFC-first §30. Complementa [UI/UX](ui-ux.md) e [implantação](implantacao.md). A entrada do painel web continua sendo IFC. Não há habilitação de conversor RVT, fila externa nem publicação de um modelo com esta mudança.

## Roteiro para a obra

1. Abra **Modelo IFC** na obra e confira a revisão. Em **Explorar elementos**, parta da classe, da busca ou de **Filtros**. A lista inicialmente mostra categorias e contagens. O filtro não grava uma seleção de trabalho. Remova uma etiqueta para desfazer somente aquele critério.
2. Use primeiro os filtros técnicos oferecidos para o conjunto. Ex.: escolha **Conexões**, depois um sistema, uma bitola e um pavimento. Sem restringir a classe, `DN 25` inclui qualquer categoria que tenha uma referência própria compatível. Para listar somente trechos, restrinja a **Tubulações**. O material dos tubos não é uma lista de todas as classes.
3. Para um campo diferente, siga **Filtros → Dados do arquivo → Propriedades do modelo**. Pesquise nome, conjunto ou unidade; a contagem à direita é de peças com dado naquela origem, não de ocorrências. Abra o campo, escolha um valor e volte ao resultado. Uma peça pode participar de várias opções. Não some as coberturas das opções.
4. As condições de campos diferentes se cruzam. Para mudar o valor de um campo já escolhido, retire a respectiva etiqueta e escolha de novo. Um campo constante e completo não reduz a lista e não é oferecido. A ausência parcial permite selecionar **Sem informação neste campo**. Zero não significa ausência. Uma lista vazia não seleciona a obra toda.
5. **Destacar** apenas evidencia, **Isolar** altera a vista e **Quantificar** leva o resultado à medição. Confirme conjunto, regra, unidade, cobertura e exceções. **Ver tabela** permite conferir na aplicação, mudar o agrupamento, buscar, ordenar, voltar ao 3D e exportar o recorte inteiro, não só a página atual. Em Materiais, alterne entre especificação, pavimento e trecho. Confira as parcelas por peça antes de tomar decisões.
6. **Mais opções → Consultas salvas** guarda uma receita de busca por revisão neste navegador. Renomear não troca os critérios sem escolha explícita. Não é lista compartilhada, aprovação ou memória definitiva de medição. Não gravar dados sensíveis em nomes de consultas em aparelhos compartilhados. Ao trocar de revisão, confirme o escopo e os campos disponíveis novamente.

## O que conta como dado

- A classe orienta a jornada; não funciona como lista fechada de propriedades. Campos não hidráulicos, como circuito ou resistência, podem ser consultados quando **já presentes no inventário IFC** e úteis para distinguir peças. Não interpretar isso como extração de todos os parâmetros nativos ou cálculo automático. Não criar outro menu por disciplina.
- `propriedades-ifc.ts`: identidade = conjunto + nome + unidade + natureza numérica/textual. Descoberta sob demanda, com cobertura no recorte, ordem por cobertura e nome, busca e lotes curtos. Cada elemento conta uma vez por campo e uma vez por valor distinto, mesmo com dados de tipo compartilhados. Em valores múltiplos, uma coincidência exata basta; condições distintas exigem a mesma peça. Comparação sem converter unidades, arredondar ou somar. Campo ausente, texto branco e número não finito não são medidas. Identidade bruta não equivale a especificação de compra.
- `propriedades-explorador.tsx`, `filtros-explorador.ts`, `explorador-ifc.tsx`, `consulta.tsx` e `catalogo.tsx`: uma consulta, filtros que dependem dos demais, critérios removíveis, histórico local e retorno. Os campos técnicos de redes são uma camada semântica distinta dos valores brutos. Consultas legadas de tubos não devem expandir silenciosamente para outras classes.
- `rede-elemento.ts` e `tubos-dn.ts`: DN individual procura qualquer bitola nominal identificada; combinação exata compara o conjunto de bitolas distintas, independentemente de ordem. `DN 32 x 25` não prova sentido, quantidade de bocas ou código comercial. Sistemas múltiplos podem participar de mais de um filtro. Preservar a peça uma única vez na tabela. Separar polegadas comerciais, DN de referência e diâmetros geométricos. Não inferir DN de texto livre, proximidade ou do tubo vizinho. A unidade interpretada do Revit deve ser conferida. Conflitos não viram reduções. Distância entre conectores não é comprimento de corte. Conferir série, perdas, barras e catálogo antes de comprar.
- `resumo-tabela.ts`, `tabela-resumo.tsx`, `painel-quantidades.tsx` e `lista-tubos.tsx`: dados e exportação derivam do mesmo recorte. A seleção de um campo bruto não transforma esse campo em regra de cálculo nem acrescenta automaticamente uma coluna ao CSV. Não duplicar peças por número de associados ou dimensões. Cobertura parcial deve ser distinguida de quantidade nula.

## Visualização, desempenho e acesso

- Vista geral privilegia o núcleo; **Enquadrar tudo** inclui distantes. Não excluir elementos do inventário para corrigir a câmera. **Detalhe completo** prioriza leitura, **Automático** alivia a carga gráfica. Diferenciar **Do arquivo** de **Por rede**; cores inferidas não são material ou identificação oficial. Enquadramento e aparência não podem redefinir quantitativos.
- Cache de navegador `inventario-6`, limite de 208 MiB por pacote; política especial acima de 40 MiB, no máximo um pacote grande por camada, validade de uma hora. Dados repetidos de tipo têm referências compartilhadas; armazenamento persistente do derivado usa cifra e exige chave. Falha, expiração ou revisão nova devem recorrer à leitura do IFC autorizado. Consultas salvas são preferências locais separadas desse cache. Não prometer tempo de primeira abertura: sem serviço compartilhado, o navegador ainda converte na primeira leitura fria. O teto do IFC e o do derivado são diferentes.
- Vale para usuários e obras já habilitados pelo servidor. Continuam valendo `BIM_VIEWER_ENABLED`, `BIM_VIEWER_OBRAS`, revisão e autorização atuais. Nenhuma mudança em permissões, banco, buckets, credenciais, configuração de ambiente ou isolamento organizacional. Não habilitar novas empresas com base nesta entrega.

## Aceite e reversão

Em branch de trabalho, executar `npm ci`, `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`, `CANAL_NAVEGADOR=chrome node tests/integration/cache-ifc.mjs`, `node tests/integration/conversao-ifc.mjs` e `BANCO_BASE_GIT=$(git rev-parse origin/main) npm run banco:testar` (isolado). Usar dados sintéticos no repositório. Não versionar modelos de obra, dumps, capturas operacionais ou ambiente.

| Caso | Resultado necessário |
| --- | --- |
| Dois conjuntos homônimos, unidades distintas, zero e ausências | Identidades separadas, zeros presentes, ausências filtráveis, campo constante completo omitido |
| Combinar classe, pavimento e propriedade; salvar e reabrir | Mesmas peças e etiquetas, remoção individual, resultado vazio sem ampliação de escopo |
| Conexão com duas bitolas; equipamento sem DN | Busca por ponta e combinação exata, uma peça na tabela; não inventar bitola para equipamento |
| Modelo não hidráulico e celular | Dados próprios sem menus de rede irrelevantes; buscar, voltar e remover sem perder contexto |
| Quantificar, exportar e retornar | Conferir IDs, cobertura, unidade e subtotais no mesmo agrupamento; documento sem medida não vira zero |
| Pós-publicação | Confirmar SHA em main, deployment Production, domínio e jornada autenticada por papel e obra, desktop e celular. Verificar acesso negado com ambiente de homologação e perfis controlados. Não escrever dados de produção para testar. |

Se houver erro que altere recortes ou valores, suspender o uso das saídas afetadas. Reverter só o commit de entrega em branch a partir da main vigente, repetir as verificações e publicar pela via habitual. Não reverter migrations, revisões ou outras entregas. Na versão anterior, não reutilizar consultas salvas com critérios novos sem reconferir o escopo. Confirmar novo SHA, deployment e acesso pelo domínio. Detalhes e limites do ensaio ficam no plano e no cofre, fora do Git.
