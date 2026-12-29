# AtendePro Cloud — atualização comercial
Base: Layout Empresarial (tabelas ap_*). Faça backup antes de alterar o banco.
Não execute banco.sql novamente no projeto existente. Esta atualização é para o esquema deste ZIP, não para projetos com organizations/profiles.
## Instalação
1. No Supabase SQL Editor do projeto existente, execute somente migracao-comercial.sql inteiro, uma vez. Se houver erro, interrompa e envie a mensagem; não exclua tabelas.
2. Mantenha seu config.js atual (URL e chave pública). O arquivo do pacote contém apenas marcadores.
3. Publique os arquivos e funções pelo mesmo método Netlify que já utiliza (Git ou CLI com Functions). Preserve variáveis de ambiente existentes. Não publique chaves secretas no frontend.
4. Para habilitar seu usuário como superadmin, após criar e confirmar sua conta, no SQL Editor execute (substitua o e-mail):
insert into public.ap_admins(user_id) select id from auth.users where lower(email)=lower('SEU_EMAIL') on conflict do nothing;
5. Entre novamente e abra Superadmin.
## Uso
- Visão geral: valores recebidos registrados como approved e receita prevista; não são extratos bancários.
- Transportadoras: cadastre empresa e responsável. O responsável deve ter conta confirmada, ainda sem empresa vinculada. Se já criou uma empresa, não crie outra: edite a existente. É possível editar status, plano, vencimentos e forma preferida.
- Planos: crie ou edite preço, teste e limite de usuários. O nome é identificador.
- Pagamentos: registre recebimento manual e próximo vencimento para liberar acesso.
- WhatsApp: informe Phone Number ID e token autorizado da Meta. A configuração exige aplicativo e webhook Meta já descritos no LEIA-ME.md. O token permanece no banco; para produção, adote armazenamento de segredos adequado.
- Vencimento: o acesso aos dados operacionais é negado após a data de teste ou vencimento. Datas antigas nulas permanecem sem vencimento até serem preenchidas. O status exibido no painel é calculado; não há tarefa agendada.
- Mercado Pago: a assinatura pode ser iniciada pelo responsável; a notificação atualiza o estado da assinatura, mas NÃO confirma o pagamento de cada mensalidade nem libera acesso automaticamente. Registre o recebimento manualmente após conferir no provedor. A confirmação automática por cobrança exige integração adicional e validação em ambiente real.
## Validação
Teste com uma empresa de teste e duas contas antes de comercializar. Não foi executado em um projeto Supabase ou Netlify real. A configuração de pagamentos e WhatsApp depende das contas e permissões dos provedores.
