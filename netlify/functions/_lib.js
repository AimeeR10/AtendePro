const env=process.env;
const url=()=>env.SUPABASE_URL?.replace(/\/$/,'');
async function db(path,method='GET',body){const r=await fetch(url()+'/rest/v1/'+path,{method,headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json',Prefer:'return=representation,resolution=merge-duplicates'},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error('Falha no banco: '+r.status);return r.status===204?null:r.json();}
async function user(e){const token=(e.headers.authorization||e.headers.Authorization||'').replace(/^Bearer /i,'');if(!token)throw Error('Sessão necessária');const r=await fetch(url()+'/auth/v1/user',{headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+token}});if(!r.ok)throw Error('Sessão inválida');return r.json();}
async function member(e,org,owner=false){const u=await user(e);const m=await db('ap_members?org_id=eq.'+encodeURIComponent(org)+'&user_id=eq.'+u.id);const a=await db('ap_org?id=eq.'+encodeURIComponent(org));if(!m.length||!a.length||!['trial','active'].includes(a[0].status)||(a[0].status==='trial'&&a[0].trial_end&&a[0].trial_end<new Date().toISOString().slice(0,10))||(a[0].status==='active'&&a[0].due_date&&a[0].due_date<new Date().toISOString().slice(0,10))||(owner&&m[0].role!=='owner'))throw Error('Acesso negado');return u;}
const reply=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
const parse=e=>JSON.parse(e.body||'{}');
module.exports={env,db,user,member,reply,parse};
