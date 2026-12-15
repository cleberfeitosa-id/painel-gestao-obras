# Solicitações e convites

## Operação

- Em **Login → Solicitar acesso**, nome e e-mail são obrigatórios. O formulário não cria usuário nem coleta senha. Para evitar revelar contas, o retorno é igual para pedidos duplicados e e-mails já cadastrados.
- Administradores ativos encontram os pedidos em **Usuários**. Confira a identidade e o endereço antes de aprovar. **Aprovar e convidar** envia um convite de colaborador. **Arquivar** encerra o pedido sem criar conta. A pessoa pode solicitar de novo.
- Para escolher outro papel desde o início, use **Convidar usuário**. Se já houver um pedido para esse e-mail, arquive-o após o convite direto.
- **Reenviar convite** atende contas pendentes. Se o link anterior já confirmou o e-mail, use **Enviar link de senha**. O reenvio consulta o endereço no Auth e preserva o perfil. O destinatário deve conferir o e-mail exibido antes de definir a senha.
- Se houver interrupção durante o envio, confira a lista de usuários antes de repetir. Um pedido travado em envio pode ser retomado após dez minutos, atualizando a página.

## Implantação

1. Verifique o histórico remoto e o backup com restauração ensaiada. O histórico consultado em 15/12/2026 terminava em 0002 e há prefixos duplicados no repositório. Não reaplique a sequência antiga. Teste a migração isolada [0053](../supabase/migrations/0053_solicitacoes_acesso.sql) antes de promover a versão. Ela cria a fila restrita ao servidor e protege o perfil master existente. Não altera papéis ou permissões dos perfis.
2. Mantenha o cadastro direto do Auth desativado. Configure NEXT_PUBLIC_APP_URL com a origem HTTPS da implantação e autorize o endereço completo terminado em /auth/confirmar nos redirecionamentos do Supabase. Confira também a URL do site e a entrega SMTP.
3. Para evitar consumo do convite por pré-visualizações de e-mail, prefira no modelo de convite o link abaixo. A verificação só ocorre ao pressionar **Continuar**. Para recuperação, substitua invite por recovery. O callback também aceita o fluxo padrão com sessão no fragmento.

   ```html
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=invite">Criar senha</a>
   ```
4. Em homologação, confirme a entrega numa caixa de teste autorizada, abra em outro navegador, defina a senha, saia e entre novamente. Teste também reenvio antes e depois da confirmação, link vencido, arquivamento e acesso negado à fila para não administradores.
5. Para reverter, restaure a versão anterior do aplicativo, mantenha a fila privada para preservar os pedidos e, se necessário, remova apenas o trigger proteger_master em public.perfis e a função public.proteger_master() em uma transação revisada.
