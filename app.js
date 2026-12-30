const app=document.querySelector('#app'),toast=document.querySelector('#toast');
const sb=window.supabase.createClient(CONFIG.url,CONFIG.key);let session,org,member,admin=false,page='inbox',chat=null,cache={},busy=false;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function note(s){toast.textContent=s;toast.style.display='block';setTimeout(()=>toast.style.display='none',5000)}
async function rpc(n,args){const {data,error}=await sb.rpc(n,args);if(error)throw Error(error.message);return data}
async function select(t,filter){let q=sb.from(t).select('*');if(filter)q=q.eq(filter[0],filter[1]);const {data,error}=await q;if(error)throw Error(error.message);return data||[]}
async function api(path,data){const {data:{session:s}}=await sb.auth.getSession();const r=await fetch('/.netlify/functions/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.access_token},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw Error(j.error||'Falha na operação');return j}
function bind(id,fn){const el=document.getElementById(id);if(el)el.onclick=()=>Promise.resolve(fn()).catch(e=>note(e.message))}
function form(id,fn){const el=document.getElementById(id);if(el)el.onsubmit=async e=>{e.preventDefault();const b=el.querySelector('button[type=submit]');if(b)b.disabled=true;try{await fn(Object.fromEntries(new FormData(el)))}catch(x){note(x.message)}finally{if(b)b.disabled=false}}}
function authLayout(title,subtitle,body){return `<div class="auth-layout"><section class="auth-hero"><div class="hero-brand"><span class="logo-mark">A</span><span>AtendePro <small> CLOUD</small></span></div><div class="hero-content"><div class="eyebrow">PLATAFORMA DE ATENDIMENTO</div><h1>Atendimento que move sua transportadora.</h1><p>Centralize conversas, organize sua equipe e acompanhe cada atendimento em um só lugar.</p><div class="hero-features"><div><span>01</span> Central de atendimento</div><div><span>02</span> Gestão de colaboradores</div><div><span>03</span> Painel por transportadora</div></div></div><div class="hero-foot">AtendePro Cloud · Gestão de atendimento</div></section><section class="auth-side"><div class="auth-card"><div class="mobile-brand">AtendePro Cloud</div><div class="auth-kicker">ACESSO À PLATAFORMA</div><h2>${title}</h2><p class="auth-sub">${subtitle}</p>${body}</div></section></div>`}
function auth(mode='login'){page=mode;const titles={login:'Bem-vindo de volta',signup:'Criar conta',reset:'Recuperar senha',newpass:'Definir nova senha'};const subtitles={login:'Entre com suas credenciais para acessar o painel.',signup:'Cadastre o responsável para criar o painel da transportadora.',reset:'Informe seu e-mail para receber o link de recuperação.',newpass:'Escolha uma nova senha para sua conta.'};app.innerHTML=authLayout(titles[mode],subtitles[mode],`<form id="auth" class="auth-form">${mode==='signup'?'<label for="auth-name">Nome do responsável</label><input id="auth-name" name="name" autocomplete="name" required placeholder="Seu nome completo">':''}${mode!=='newpass'?'<label for="auth-email">E-mail</label><input id="auth-email" name="email" type="email" autocomplete="email" required placeholder="seu@email.com">':''}${mode!=='reset'?'<label for="auth-password">Senha</label><div class="password-wrap"><input id="auth-password" name="password" type="password" autocomplete="'+(mode==='login'?'current-password':'new-password')+'" minlength="8" required placeholder="Mínimo de 8 caracteres"><button type="button" id="toggle-pass" aria-label="Mostrar senha">Mostrar</button></div>':''}${mode==='login'?'<div class="forgot"><button type="button" id="reset" class="link-btn">Esqueci minha senha</button></div>':''}<button class="primary-auth" type="submit">${mode==='login'?'Entrar no painel':mode==='signup'?'Criar conta':mode==='reset'?'Enviar link de recuperação':'Salvar nova senha'}</button></form><div class="auth-bottom">${mode==='login'?'Nova transportadora? <button class="link-btn" id="signup">Criar conta</button>':'<button class="link-btn" id="login">Voltar ao login</button>'}</div>`);
bind('toggle-pass',()=>{const p=document.getElementById('auth-password'),b=document.getElementById('toggle-pass');p.type=p.type==='password'?'text':'password';b.textContent=p.type==='password'?'Mostrar':'Ocultar';b.setAttribute('aria-label',b.textContent+' senha')});bind('signup',()=>auth('signup'));bind('reset',()=>auth('reset'));bind('login',()=>auth());form('auth',async f=>{let r;if(mode==='login'){r=await sb.auth.signInWithPassword({email:f.email,password:f.password});if(r.error)throw r.error;await start();}else if(mode==='signup'){r=await sb.auth.signUp({email:f.email,password:f.password,options:{data:{full_name:f.name},emailRedirectTo:location.origin}});if(r.error)throw r.error;if(r.data.session)await start();else{auth();note('Confira seu e-mail para confirmar a conta.');}}else if(mode==='reset'){r=await sb.auth.resetPasswordForEmail(f.email,{redirectTo:location.origin});if(r.error)throw r.error;note('Se a conta existir, você receberá um link.');}else{r=await sb.auth.updateUser({password:f.password});if(r.error)throw r.error;note('Senha atualizada');await start();}})}
async function start(){const r=await sb.auth.getSession();session=r.data.session;if(!session){auth();return;}const uid=session.user.id;admin=await rpc('ap_is_admin',{});const ms=await select('ap_members',['user_id',uid]);member=ms[0];if(!member){if(admin){org=null;page='admin';await render();return;}provision();return;}const os=await select('ap_org',['id',member.org_id]);org=os[0];if(!org||org.status==='blocked'||(org.status==='trial'&&org.trial_end&&org.trial_end<new Date().toISOString().slice(0,10))||(org.status==='active'&&org.due_date&&org.due_date<new Date().toISOString().slice(0,10))){app.innerHTML='<div class="auth"><h2>Empresa bloqueada</h2><p>Entre em contato com o administrador.</p><button id="logout">Sair</button></div>';bind('logout',logout);return;}page='inbox';await render()}
async function provision(){
  try {
    const plans = await select('ap_subscription_plans');
    const active = plans.filter(p => p.ativo);

    app.innerHTML = `
      <div class="auth">
        <div class="brand">AtendePro Cloud</div>
        <h2>Cadastrar transportadora</h2>
        <p>Escolha o plano da sua empresa.</p>

        <form id="prov">
          <label>Nome da transportadora</label>
          <input name="company" required>

          <label>Plano mensal</label>
          <select name="plan" required>
            <option value="">Selecione um plano</option>
            ${active.map(p => `
              <option value="${esc(p.codigo)}">
                ${esc(p.nome)} - ${Number(p.valor_mensal)
                .toLocaleString('pt-BR',{
                  style:'currency',currency:'BRL'
                })}/mês
              </option>
            `).join('')}
          </select>

          <button type="submit">Criar painel</button>
        </form>

        <div class="actions">
          <button class="alt" id="logout">Sair</button>
        </div>
      </div>`;

    bind('logout',logout);

    form('prov',async f=>{
      await rpc('ap_provision_with_plan',{
        company:f.company,
        person:session.user.user_metadata.full_name
          || 'Administrador',
        plan_code:f.plan
      });
      await start();
    });

  } catch(e){
    note(e.message);
  }
}
async function logout(){await sb.auth.signOut();org=null;chat=null;auth()}
const names={aguardando:'Aguardando',em_atendimento:'Em atendimento',resolvido:'Resolvido',finalizado:'Finalizado'};
async function render(){app.innerHTML=`<div class="shell"><aside><div class="brand">AtendePro</div><p>${esc(org?.name||'Superadministração')}</p>${org?'<button id="inbox">Atendimentos</button><button id="contacts">Contatos</button><button id="team">Equipe</button><button id="billing">Assinatura</button><button id="channel">WhatsApp</button>':''}${admin?'<button id="admin">Superadmin</button>':''}<button id="logout">Sair</button></aside><main id="main"></main></div>`;bind('logout',logout);for(const p of ['inbox','contacts','team','billing','channel','admin'])bind(p,async()=>{page=p;chat=null;await render()});await content()}
async function content(){const main=document.querySelector('#main');if(!main)return;if(page==='admin'){const os=await select('ap_org');main.innerHTML='<h1>Superadministrador</h1><div class="panel">'+os.map(o=>`<form class="panel adminrow" data-id="${o.id}"><h3>${esc(o.name)}</h3><label>Status</label><select name="status">${['trial','active','blocked'].map(s=>`<option ${s===o.status?'selected':''}>${s}</option>`).join('')}</select><label>Plano</label><select name="plan">${['Básico','Profissional','Empresarial'].map(s=>`<option ${s===o.plan?'selected':''}>${s}</option>`).join('')}</select><label>Vencimento (controle manual)</label><input type="date" name="due" value="${esc(o.due_date||'')}"><button type="submit">Salvar</button></form>`).join('')+'</div>';main.querySelectorAll('form').forEach(el=>el.onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(el));try{await rpc('ap_admin_update',{o:el.dataset.id,s:f.status,p:f.plan,d:f.due||null});note('Salvo')}catch(x){note(x.message)}});return;}
if(!org)return;const oid=org.id;
if(page==='channel'){if(member.role!=='owner'){main.innerHTML='<p>Apenas o administrador pode configurar o WhatsApp.</p>';return;}main.innerHTML='<h1>Conectar WhatsApp</h1><div class="panel"><p>Informe o ID do número e o token de acesso da API oficial da Meta. O token não será exibido após salvar.</p><form id="channelForm"><label>ID do número de telefone</label><input name="phone_id" required pattern="[0-9]+"><label>Token de acesso</label><input name="token" type="password" required autocomplete="off"><div class="actions"><button type="submit">Salvar conexão</button></div></form></div>';form('channelForm',async f=>{await api('channel',{org:oid,...f});document.querySelector('#channelForm').reset();note('Conexão salva')});return;}
if(page==='contacts'){const cs=await select('ap_contacts',['org_id',oid]);main.innerHTML='<h1>Contatos</h1><div class="panel"><table><tr><th>Nome</th><th>Telefone</th></tr>'+cs.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td></tr>`).join('')+'</table></div>';return;}
if(page==='team'){const ms=await select('ap_members',['org_id',oid]);main.innerHTML='<h1>Equipe</h1><div class="panel">'+ms.map(m=>`<p>${esc(m.name)} · ${esc(m.role)}</p>`).join('')+'</div>'+(member.role==='owner'?'<div class="panel"><h3>Vincular colaborador</h3><p>O colaborador deve criar e confirmar uma conta primeiro, sem criar transportadora.</p><form id="agent"><label>E-mail</label><input name="email" type="email" required><label>Nome</label><input name="name" required><button type="submit">Vincular</button></form></div>':'');form('agent',async f=>{await rpc('ap_add_agent',{o:oid,email_input:f.email,display_name:f.name});await content()});return;}
if(page==='billing'){

  const plans=await select('ap_subscription_plans');
  const ps=await select('ap_payments',['org_id',oid]);

  const active=plans.filter(p=>p.ativo)
    .sort((a,b)=>a.valor_mensal-b.valor_mensal);

  main.innerHTML=`
    <h1>Assinatura</h1>

    <div class="panel">
      <h2>Plano atual</h2>
      <p>Plano: ${esc(org.plan||'Não definido')}</p>
      <p>Status: ${esc(org.status)}</p>
    </div>

    <div class="panel">
      <h2>Dados de faturamento</h2>

      <form id="billing-form">

        <label>Nome da empresa</label>
        <input value="${esc(org.name)}" disabled>

        <label>CPF ou CNPJ</label>
        <input id="billing-cpf"
          value="${esc(org.billing_cpf_cnpj||'')}"
          placeholder="Digite o CPF ou CNPJ"
          required>

        <label>E-mail de faturamento</label>
        <input id="billing-email" type="email"
          value="${esc(org.billing_email||'')}"
          placeholder="financeiro@empresa.com.br"
          required>

        <label>Telefone</label>
        <input id="billing-phone" type="tel"
          value="${esc(org.billing_phone||'')}"
          placeholder="(00) 00000-0000"
          required>

        <button type="submit" class="btn-primary">
          Salvar dados
        </button>

      </form>
    </div>

    <h2>Escolha seu plano</h2>

    ${active.map(p=>`
      <div class="panel">
        <h2>${esc(p.nome)}</h2>

        <h3>${Number(p.valor_mensal).toLocaleString(
          'pt-BR',
          {style:'currency',currency:'BRL'}
        )} / mês</h3>

        <p>${esc(p.descricao||'')}</p>

        ${String(member?.role||'').trim()
          .toLowerCase()==='owner'?`
          <button type="button"
            class="btn-primary"
            data-plan="${esc(p.codigo)}">
            Selecionar plano
          </button>
        `:''}

      </div>
    `).join('')}

    <div class="panel">
      <h2>Histórico de pagamentos</h2>

      ${ps.length?ps.map(p=>`
        <p>${esc(p.status)} · R$ ${esc(p.amount)}</p>
      `).join(''):'<p>Nenhum pagamento registrado.</p>'}

    </div>
  `;

  const form=main.querySelector('#billing-form');

  form.onsubmit=async(e)=>{
    e.preventDefault();

    try{
      const dados={
        billing_cpf_cnpj:form.querySelector('#billing-cpf')
          .value.replace(/\D/g,''),
        billing_email:form.querySelector('#billing-email')
          .value.trim(),
        billing_phone:form.querySelector('#billing-phone')
          .value.replace(/\D/g,'')
      };

      if(![11,14].includes(dados.billing_cpf_cnpj.length)){
        note('Informe um CPF ou CNPJ válido.');
        return;
      }

      await rpc('ap_salvar_faturamento',{
  p_org:oid,
  p_email:dados.billing_email,
  p_cpf_cnpj:dados.billing_cpf_cnpj,
  p_phone:dados.billing_phone
});

      Object.assign(org,dados);
      note('Dados de faturamento salvos!');

    }catch(e){
      note(e.message);
    }
  };

  main.querySelectorAll('[data-plan]').forEach(b=>{
  b.onclick=async()=>{
    b.disabled=true;
    const texto=b.textContent;
    b.textContent='Gerando pagamento...';

    try{
      const {data,error}=await sb.functions.invoke(
        'asaas-payment',
        {
          body:{
            org_id:oid,
            plan_code:b.dataset.plan
          }
        }
      );

      if(error) throw error;
      if(!data?.success){
        throw new Error(data?.error||'Erro ao gerar cobrança');
      }

      if(data.invoice_url){
        const link=document.createElement('a');
        link.href=data.invoice_url;
        link.target='_blank';
        link.rel='noopener noreferrer';
        link.textContent='Abrir fatura para pagamento';
        link.className='btn-primary';
        b.parentElement.appendChild(link);

        note('Cobrança gerada com sucesso!');
      }else{
        note('Assinatura criada. Fatura ainda indisponível.');
      }

    }catch(e){
      note(e.message||'Não foi possível gerar o pagamento.');
    }finally{
      b.disabled=false;
      b.textContent=texto;
    }
  };
});

  return;
}
if(page==='inbox'){await inbox()}}
async function inbox(){const main=document.querySelector('#main');if(!main||!org)return;const oid=org.id;const [cs,chs,ms]=await Promise.all([select('ap_contacts',['org_id',oid]),select('ap_chats',['org_id',oid]),select('ap_members',['org_id',oid])]);cache={cs,chs,ms};chs.sort((a,b)=>b.updated_at.localeCompare(a.updated_at));const c=chs.find(x=>x.id===chat);main.innerHTML=`<h1>Atendimentos</h1><div class="inbox"><div class="panel chatlist"><h3>Conversas</h3>${chs.length?chs.map(x=>{const p=cs.find(y=>y.id===x.contact_id);return `<button data-chat="${x.id}">${esc(p?.name||p?.phone)}<br><span class="pill">${esc(names[x.status])}</span></button>`}).join(''):'<p class="muted">Nenhuma conversa recebida.</p>'}</div><div class="panel" id="detail">${c?'<h3>'+esc(cs.find(x=>x.id===c.contact_id)?.name)+'</h3><p>'+esc(names[c.status])+'</p><div class="actions"><button id="take">Assumir</button><button class="alt" id="resolve">Resolvido</button><button class="alt" id="finish">Finalizar</button><button class="alt" id="reopen">Reabrir</button></div><label>Transferir para</label><select id="target">'+ms.map(m=>`<option value="${m.user_id}">${esc(m.name)}</option>`).join('')+'</select><button class="alt" id="transfer">Transferir</button><div class="messages" id="messages"></div><form id="sendform"><textarea name="body" placeholder="Escreva a mensagem" required maxlength="4096"></textarea><button type="submit">Enviar WhatsApp</button></form>':'<p class="muted">Selecione uma conversa.</p>'}</div></div>`;
main.querySelectorAll('[data-chat]').forEach(b=>b.onclick=()=>{chat=b.dataset.chat;inbox().catch(e=>note(e.message))});if(!c)return;
const update=async(s,u)=>{await rpc('ap_update_chat',{c:c.id,s,assignee:u});await inbox()};bind('take',()=>update('em_atendimento',session.user.id));bind('resolve',()=>update('resolvido',c.assigned));bind('finish',()=>update('finalizado',c.assigned));bind('reopen',()=>update('aguardando',null));bind('transfer',()=>update('em_atendimento',document.querySelector('#target').value));await messages();form('sendform',async f=>{await api('send',{org:oid,chat:c.id,body:f.body});document.querySelector('#sendform').reset();await messages()})}
async function messages(){const id=chat,el=document.querySelector('#messages');if(!id||!el)return;const msgs=await select('ap_messages',['chat_id',id]);msgs.sort((a,b)=>a.created_at.localeCompare(b.created_at));if(chat!==id||!el.isConnected)return;el.innerHTML=msgs.map(m=>`<div class="msg ${m.direction==='out'?'out':''}">${esc(m.body)}<br><span class="pill">${esc(new Date(m.created_at).toLocaleString('pt-BR'))}</span></div>`).join('');el.scrollTop=el.scrollHeight}
// Configuração de canal pelo proprietário, sem expor token após salvar.
setInterval(async()=>{if(busy||page!=='inbox'||!org)return;busy=true;try{await messages();const chs=await select('ap_chats',['org_id',org.id]);const sig=x=>JSON.stringify(x.map(c=>[c.id,c.status,c.assigned,c.updated_at]).sort());if(sig(chs)!==sig(cache.chs||[]))await inbox()}catch(e){console.warn(e)}finally{busy=false}},5000);
(async()=>{if(location.hash.includes('type=recovery')){auth('newpass');return;}await start()})().catch(e=>{auth();note(e.message)});
