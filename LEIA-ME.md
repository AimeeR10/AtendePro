# AtendePro Cloud — versão de implantação e testes

Este projeto é uma nova base, não uma migração automática da versão anterior. Use um projeto Supabase NOVO. Não apague o banco antigo. Não foi testado em uma conta real da Meta, Mercado Pago, Supabase ou Netlify. Valide antes de vender. Não é uma cópia integral do Opasuite.

## 1. Banco e login
1. Crie projeto em https://supabase.com/dashboard. SQL Editor > New query: cole TODO o banco.sql e Run. Execute uma única vez em projeto novo.
2. Em Project Settings > API, copie Project URL e chave pública (publishable ou anon). Edite config.js. Nunca use service_role no navegador.
3. Em Authentication > URL Configuration, configure Site URL com a URL final do Netlify e Redirect URLs com essa URL. Configure SMTP próprio para e-mails de confirmação e recuperação em produção; o serviço de e-mail padrão tem limites.
4. Publique primeiro o site. Crie sua conta, confirme o e-mail e entre. Para criar o painel da empresa, informe o nome da transportadora. O vínculo é criado por RPC após login, sem editar e-mail no SQL.
5. Para tornar sua conta superadministradora, em SQL Editor execute (troque o e-mail):
   insert into public.ap_admins(user_id) select id from auth.users where lower(email)=lower('SEU_EMAIL') on conflict do nothing;
   Saia e entre novamente. Se já tiver uma empresa, o menu Superadmin aparecerá também.
6. Para colaboradores: cada pessoa cria e confirma uma conta, mas NÃO cria transportadora. O dono acessa Equipe e vincula o e-mail. Depois o colaborador entra novamente. O sistema usa uma empresa por usuário no fluxo normal.

## 2. Netlify Functions
Hospede em repositório Git conectado ao Netlify (build publish = . e functions = netlify/functions, conforme netlify.toml). Também pode usar Netlify CLI com deploy que inclua as funções. Arrastar apenas arquivos estáticos no Netlify Drop não garante deploy das funções. Confira em Functions se aparecem channel, send, webhook, billing e billing-hook.
Em Site configuration > Environment variables configure para Functions:
- SUPABASE_URL: URL do projeto
- SUPABASE_SERVICE_ROLE_KEY: chave secreta service_role do projeto (somente servidor)
- WHATSAPP_VERIFY_TOKEN: texto aleatório escolhido por você para verificação do webhook
- META_APP_SECRET: segredo do aplicativo Meta
- META_GRAPH_VERSION: versão suportada da Graph API configurada no app (ex. v23.0; confira na Meta)
- SITE_URL: URL HTTPS publicada, sem barra final
- MP_ACCESS_TOKEN: token de produção do Mercado Pago (se usar cobrança)
Nunca coloque essas chaves em config.js ou no Git. Faça novo deploy após configurar.

## 3. WhatsApp oficial
Crie um app empresarial em https://developers.facebook.com/ e adicione WhatsApp. Configure conta empresarial, número e permissões conforme a Meta. Para cada transportadora, obtenha autorização legítima, Phone Number ID e token de acesso com permissões adequadas. No painel da empresa, menu WhatsApp, salve ID e token. O token é guardado no banco e só é acessível pelo backend; para produção, implemente cofre/rotação de segredos e onboarding oficial de parceiros (Embedded Signup). Não compartilhe tokens entre empresas sem autorização.
No app Meta configure webhook: https://SEU-SITE/.netlify/functions/webhook ; verify token igual a WHATSAPP_VERIFY_TOKEN. Assine o campo messages da conta WhatsApp Business e inscreva o app na WABA correspondente. O app precisa de acesso e aprovação apropriados para números de terceiros. Envie uma mensagem de teste ao número. O contato e conversa aparecem no painel em até 5 segundos (consulta periódica). Respostas de texto são enviadas pela API dentro da janela de 24h após mensagem do cliente. Fora da janela, esta versão não envia modelos; mídia recebida aparece como marcador, sem download. Não há suporte a anexos, templates, status de entrega ou onboarding automático nesta versão. O teste da Meta pode ter destinatários limitados. Uso comercial pode gerar tarifas da Meta; consulte https://developers.facebook.com/docs/whatsapp/pricing/ . Não há garantia de uso gratuito.

## 4. Mensalidades
O superadmin altera plano, status e vencimento manual. Planos sugeridos fixos no arquivo netlify/functions/billing.js: Básico 99, Profissional 199, Empresarial 399 reais/mês. Com MP_ACCESS_TOKEN e SITE_URL configurados, o dono pode abrir uma assinatura recorrente no Mercado Pago. O webhook consulta a assinatura na API e atualiza seu estado quando autorizado, pausado ou cancelado. Autorização não comprova pagamento de cada parcela: antes de vender, implemente conciliação de cobranças, notificações de pagamentos recusados, cancelamentos, vencimento automático, validação de notificações e prevenção de assinaturas duplicadas. A data de vencimento é apenas informativa nesta versão. Consulte o painel Mercado Pago e teste em ambiente de testes antes de produção. Taxas podem ser aplicadas.

## 5. Operação e limites
Cada empresa tem dados isolados por políticas RLS. Atendentes podem consultar contatos, assumir, transferir, resolver e finalizar conversas. O dono vincula colaboradores. Atribuição e estados são compartilhados. A atualização ocorre por consulta a cada 5 segundos, não por WebSocket. O plano não impõe limites de usuários. O cadastro inicial cria empresa em período trial sem expiração automática. O superadmin pode bloquear manualmente. Não há migração automática de dados antigos. Antes de vender, valide isolamento entre duas empresas, permissões, backup, LGPD, termos de uso, monitoramento, cobrança e integração real; revise o código e faça testes de carga e segurança com profissional. Este pacote não é uma certificação de prontidão comercial.
