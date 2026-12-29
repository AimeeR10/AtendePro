
// Extensão comercial do painel existente
const oldContent=content;
let adminTab='overview';
const field=(label,name,value='',type='text',extra='')=>`<label>${label}</label><input name="${name}" type="${type}" value="${esc(value??'')}" ${extra}>`;
const opts=(items,val)=>items.map(([v,l])=>`<option value="${esc(v)}" ${String(v)===String(val)?'selected':''}>${esc(l)}</option>`).join('');
const selectField=(label,name,items,val)=>`<label>${label}</label><select name="${name}">${opts(items,val)}</select>`;
const statusOptions=[['trial','Em teste'],['active','Ativa'],['blocked','Bloqueada']];
const methods=[['','Não definida'],['Pix','Pix'],['Cartão','Cartão'],['Boleto','Boleto'],['Dinheiro','Dinheiro'],['Mercado Pago','Mercado Pago']];
const money=x=>Number(x||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const today=()=>new Date().toISOString().slice(0,10);
function effective(o){return o.status==='blocked'||(o.status==='trial'&&o.trial_end&&o.trial_end<today())||(o.status==='active'&&o.due_date&&o.due_date<today())?'blocked':o.status}
const planOpts=ps=>ps.map(p=>[p.name,p.name+' · '+money(p.price)]);
const statusLabel=s=>statusOptions.find(x=>x[0]===s)?.[1]||s;
function companyFields(o,ps,create){return field('Nome da transportadora','company',o.name,'text','required')+
 (create?field('E-mail do responsável (conta confirmada)','owner_email','','email','required'):'')+
 field('CNPJ','cnpj',o.cnpj)+field('E-mail comercial','email',o.email,'email')+field('Telefone','phone',o.phone,'tel')+field('Endereço','address',o.address)+
 selectField('Plano','plan',planOpts(ps.filter(p=>p.enabled||p.name===o.plan)),o.plan||ps[0]?.name)+
 selectField('Status','status',statusOptions,o.status||'trial')+
 field('Vencimento da mensalidade','due',o.due_date,'date')+
 (!create?field('Fim do teste gratuito','trial',o.trial_end,'date')+selectField('Forma de pagamento preferida','method',methods,o.billing_method):'');
}
content=async function(){
 if(page!=='admin')return oldContent();
 const main=document.querySelector('#main'); if(!main)return;
 const [os,ps,pm,ms]=await Promise.all([select('ap_org'),select('ap_plans'),select('ap_payments'),select('ap_members')]);
 const tabs=[['overview','Visão geral'],['companies','Transportadoras'],['plans','Planos'],['payments','Pagamentos'],['team','Responsáveis'],['channel','WhatsApp']];
 main.innerHTML=`<h1>Gestão comercial</h1><div class="actions commercial-tabs">${tabs.map(([k,v])=>`<button class="${adminTab===k?'':'alt'}" data-tab="${k}">${v}</button>`).join('')}</div><section id="commercial"></section>`;
 main.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{adminTab=b.dataset.tab;content().catch(e=>note(e.message))});
 const area=main.querySelector('#commercial');
 if(adminTab==='channel'){
 area.innerHTML='<div class="panel"><h2>Conectar WhatsApp</h2><p>Informe as credenciais oficiais da Meta para a empresa. O token não será exibido após salvar.</p><form id="adminchannel">'+selectField('Transportadora','org',os.map(o=>[o.id,o.name]),'')+field('Phone Number ID','phone_id','','text','required pattern="[0-9]+"')+field('Token de acesso','token','','password','required autocomplete="off"')+'<button type="submit">Salvar conexão</button></form></div>';
 form('adminchannel',async f=>{await api('channel',f);document.querySelector('#adminchannel').reset();note('Conexão salva')});return;
 }
 if(adminTab==='overview'){
 const approved=pm.filter(p=>p.status==='approved'),month=today().slice(0,7);
 const sum=approved.filter(p=>(p.paid_at||p.created_at||'').startsWith(month)).reduce((a,p)=>a+Number(p.amount),0);
 const metrics=[['Recebido no mês',money(sum)],['Transportadoras',os.length],['Ativas',os.filter(o=>effective(o)==='active').length],['Em teste',os.filter(o=>effective(o)==='trial').length],['Bloqueadas / vencidas',os.filter(o=>effective(o)==='blocked').length],['Receita mensal prevista',money(os.filter(o=>effective(o)==='active').reduce((a,o)=>a+Number(ps.find(p=>p.name===o.plan)?.price||0),0))]];
 area.innerHTML='<div class="metric-grid">'+metrics.map(([k,v])=>`<div class="panel"><small>${k}</small><h2>${v}</h2></div>`).join('')+'</div><div class="panel"><h3>Próximos vencimentos</h3>'+os.filter(o=>o.due_date||o.trial_end).map(o=>`<p>${esc(o.name)} · ${esc(o.status==='trial'?o.trial_end:o.due_date)} · ${statusLabel(effective(o))}</p>`).join('')+'</div>';return;
 }
 if(adminTab==='companies'){
 area.innerHTML=`<div class="panel"><h2>Nova transportadora</h2><p>O responsável precisa criar e confirmar sua conta antes do vínculo.</p><form id="newco">${companyFields({},ps,true)}<button type="submit">Cadastrar transportadora</button></form></div><h2>Empresas cadastradas</h2>`+
 os.map(o=>`<details class="panel"><summary>${esc(o.name)} · ${statusLabel(effective(o))}</summary><form class="editco" data-id="${o.id}">${companyFields(o,ps,false)}<button type="submit">Salvar alterações</button></form></details>`).join('');
 form('newco',async f=>{await rpc('ap_admin_company',{company:f.company,owner_email:f.owner_email,plan_input:f.plan,status_input:f.status,due_input:f.due||null,cnpj_input:f.cnpj,email_input:f.email,phone_input:f.phone,address_input:f.address});note('Transportadora cadastrada');await content()});
 area.querySelectorAll('.editco').forEach(el=>el.onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(el));try{await rpc('ap_admin_edit',{o:el.dataset.id,company:f.company,plan_input:f.plan,status_input:f.status,due_input:f.due||null,trial_input:f.trial||null,cnpj_input:f.cnpj,email_input:f.email,phone_input:f.phone,address_input:f.address,method_input:f.method});note('Alterações salvas');await content()}catch(x){note(x.message)}});return;
 }
 if(adminTab==='plans'){
 area.innerHTML='<p>Para criar um plano, informe um nome novo. O nome identifica o plano; alterar o nome cria outro.</p><div class="panel"><form id="newplan">'+planFields({})+'<button type="submit">Criar plano</button></form></div>'+ps.map((p,i)=>`<details class="panel"><summary>${esc(p.name)} · ${money(p.price)}</summary><form class="planform" data-i="${i}">${planFields(p,true)}<button type="submit">Salvar plano</button></form></details>`).join('');
 const save=async f=>{await rpc('ap_admin_plan',{n:f.name,price_input:Number(f.price),days_input:Number(f.days),limit_input:Number(f.limit),enabled_input:f.enabled==='true'});note('Plano salvo');await content()};
 form('newplan',save);area.querySelectorAll('.planform').forEach(el=>el.onsubmit=async e=>{e.preventDefault();try{await save(Object.fromEntries(new FormData(el)))}catch(x){note(x.message)}});return;
 }
 if(adminTab==='payments'){
 area.innerHTML='<div class="panel"><h2>Registrar pagamento manual</h2><p>Registre somente valores já recebidos. A data informada libera o acesso até o vencimento.</p><form id="manual">'+selectField('Transportadora','org',os.map(o=>[o.id,o.name]),'')+field('Valor recebido (R$)','amount','','number','required min="0.01" step="0.01"')+selectField('Forma','method',methods.filter(x=>x[0]),'Pix')+field('Próximo vencimento','due','','date','required')+field('Observação','note')+'<button type="submit">Registrar recebimento</button></form></div><h2>Histórico</h2><div class="panel">'+pm.map(p=>`<p>${esc(os.find(o=>o.id===p.org_id)?.name||'Empresa')} · ${money(p.amount)} · ${esc(p.status)} · ${esc(p.method||'Mercado Pago')} · ${esc((p.paid_at||p.created_at||'').slice(0,10))}</p>`).join('')+'</div>';
 form('manual',async f=>{await rpc('ap_admin_payment',{o:f.org,amount_input:Number(f.amount),method_input:f.method,due_input:f.due,note_input:f.note});note('Pagamento registrado');await content()});return;
 }
 area.innerHTML='<div class="panel"><h2>Responsáveis vinculados</h2>'+ms.filter(m=>m.role==='owner').map(m=>`<p>${esc(m.name)} · ${esc(os.find(o=>o.id===m.org_id)?.name||'')}</p>`).join('')+'<p>Para cadastrar um responsável, use Transportadoras → Nova transportadora. A conta deve estar confirmada e ainda não vinculada.</p></div>';
};
function planFields(p,existing=false){return field('Nome do plano','name',p.name,'text','required '+(existing?'readonly':''))+field('Mensalidade (R$)','price',p.price??99,'number','required min="0" step="0.01"')+field('Dias de teste','days',p.trial_days??7,'number','required min="0" max="365"')+field('Limite de usuários (inclui responsável)','limit',p.user_limit??3,'number','required min="1"')+selectField('Disponível','enabled',[['true','Sim'],['false','Não']],String(p.enabled??true))}
