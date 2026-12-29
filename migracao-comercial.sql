-- AtendePro: migração incremental para o ZIP Layout Empresarial (ap_*).
-- Faça backup. Execute uma vez no SQL Editor. Não recria as tabelas existentes.
begin;
do $$ begin
 if to_regclass('public.ap_org') is null or to_regclass('public.ap_members') is null or to_regclass('public.ap_admins') is null or to_regclass('public.ap_payments') is null then
 raise exception 'Esquema ap_* não encontrado. Migração cancelada.'; end if;
end $$;
create table if not exists public.ap_plans (
 name text primary key, price numeric(12,2) not null check(price>=0),
 trial_days integer not null default 7 check(trial_days between 0 and 365),
 user_limit integer not null default 5 check(user_limit>0), enabled boolean not null default true
);
insert into public.ap_plans(name,price,trial_days,user_limit) values
 ('Básico',99,7,3),('Profissional',199,14,10),('Empresarial',399,30,30) on conflict(name) do nothing;
alter table public.ap_org add column if not exists trial_end date;
alter table public.ap_org alter column trial_end set default (current_date + 7);\nalter table public.ap_org add column if not exists cnpj text;
alter table public.ap_org add column if not exists email text;
alter table public.ap_org add column if not exists phone text;
alter table public.ap_org add column if not exists address text;
alter table public.ap_org add column if not exists billing_method text;
alter table public.ap_payments add column if not exists method text;
alter table public.ap_payments add column if not exists paid_at timestamptz;
alter table public.ap_payments add column if not exists note text;
alter table public.ap_plans enable row level security;
drop policy if exists ap_plans_read on public.ap_plans;
create policy ap_plans_read on public.ap_plans for select to authenticated using (true);
revoke all on public.ap_plans from anon,authenticated;
grant select on public.ap_plans to authenticated;
grant all on public.ap_plans to service_role;
-- Vencimentos são verificados no acesso, sem depender de tarefa agendada.
create or replace function public.ap_member(o uuid) returns boolean language sql stable security definer set search_path=public as $$
select exists(select 1 from ap_members m join ap_org a on a.id=m.org_id
where m.org_id=o and m.user_id=auth.uid() and
((a.status='trial' and (a.trial_end is null or a.trial_end>=current_date))
or (a.status='active' and (a.due_date is null or a.due_date>=current_date))))
$$;
create or replace function public.ap_admin_plan(n text, price_input numeric, days_input integer, limit_input integer, enabled_input boolean)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not ap_is_admin() then raise exception 'Acesso negado'; end if;
 if length(trim(n))<2 then raise exception 'Nome inválido'; end if;
 insert into ap_plans(name,price,trial_days,user_limit,enabled) values(trim(n),price_input,days_input,limit_input,enabled_input)
 on conflict(name) do update set price=excluded.price,trial_days=excluded.trial_days,user_limit=excluded.user_limit,enabled=excluded.enabled;
end $$;
-- O responsável precisa ter uma conta confirmada no Auth.
create or replace function public.ap_admin_company(company text, owner_email text, plan_input text, status_input text, due_input date, cnpj_input text, email_input text, phone_input text, address_input text)
returns uuid language plpgsql security definer set search_path=public as $$
declare u uuid; o uuid; days integer; nm text;
begin
 if not ap_is_admin() then raise exception 'Acesso negado'; end if;
 if length(trim(company))<2 then raise exception 'Informe o nome'; end if;
 if status_input not in ('trial','active','blocked') then raise exception 'Status inválido'; end if;
 select trial_days into days from ap_plans where name=plan_input and enabled;
 if not found then raise exception 'Plano indisponível'; end if;
 select id,coalesce(raw_user_meta_data->>'full_name',email) into u,nm from auth.users where lower(email)=lower(trim(owner_email)) and email_confirmed_at is not null;
 if u is null then raise exception 'Responsável deve criar e confirmar a conta primeiro'; end if;
 if exists(select 1 from ap_members where user_id=u) then raise exception 'Conta já vinculada'; end if;
 insert into ap_org(name,owner_id,plan,status,due_date,trial_end,cnpj,email,phone,address)
 values(trim(company),u,plan_input,status_input,due_input,case when status_input='trial' then current_date+days else null end,cnpj_input,email_input,phone_input,address_input) returning id into o;
 insert into ap_members(org_id,user_id,name,role) values(o,u,coalesce(nm,'Responsável'),'owner');
 return o;
end $$;
create or replace function public.ap_admin_edit(o uuid, company text, plan_input text, status_input text, due_input date, trial_input date, cnpj_input text, email_input text, phone_input text, address_input text, method_input text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not ap_is_admin() then raise exception 'Acesso negado'; end if;
 if not exists(select 1 from ap_plans where name=plan_input) then raise exception 'Plano inválido'; end if;
 if length(trim(company))<2 or status_input not in ('trial','active','blocked') then raise exception 'Dados inválidos'; end if;
 update ap_org set name=trim(company),plan=plan_input,status=status_input,due_date=due_input,trial_end=trial_input,cnpj=cnpj_input,email=email_input,phone=phone_input,address=address_input,billing_method=method_input where id=o;
end $$;
create or replace function public.ap_admin_payment(o uuid, amount_input numeric, method_input text, due_input date, note_input text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not ap_is_admin() then raise exception 'Acesso negado'; end if;
 if amount_input<=0 or due_input is null then raise exception 'Informe valor e novo vencimento'; end if;
 insert into ap_payments(org_id,amount,status,method,paid_at,note) values(o,amount_input,'approved',method_input,now(),note_input);
 update ap_org set status='active',due_date=due_input,billing_method=method_input where id=o;
end $$;
-- Limite de equipe para novos vínculos.
create or replace function public.ap_add_agent(o uuid, email_input text, display_name text) returns void language plpgsql security definer set search_path=public as $$
declare u uuid; lim integer;
begin
 if not ap_owner(o) or not ap_member(o) then raise exception 'Acesso negado'; end if;
 perform 1 from ap_org where id=o for update;
 select p.user_limit into lim from ap_plans p join ap_org a on a.plan=p.name where a.id=o;
 if lim is not null and (select count(*) from ap_members where org_id=o)>=lim then raise exception 'Limite de usuários atingido'; end if;
 select id into u from auth.users where lower(email)=lower(trim(email_input)) and email_confirmed_at is not null;
 if u is null then raise exception 'Colaborador deve criar e confirmar conta primeiro'; end if;
 if exists(select 1 from ap_members where user_id=u) then raise exception 'Conta já vinculada'; end if;
 insert into ap_members values(o,u,display_name,'agent');
end $$;
revoke all on function public.ap_admin_plan(text,numeric,integer,integer,boolean),public.ap_admin_company(text,text,text,text,date,text,text,text,text),public.ap_admin_edit(uuid,text,text,text,date,date,text,text,text,text,text),public.ap_admin_payment(uuid,numeric,text,date,text) from public,anon;
grant execute on function public.ap_admin_plan(text,numeric,integer,integer,boolean),public.ap_admin_company(text,text,text,text,date,text,text,text,text),public.ap_admin_edit(uuid,text,text,text,date,date,text,text,text,text,text),public.ap_admin_payment(uuid,numeric,text,date,text) to authenticated,service_role;
drop policy if exists members_self_read on public.ap_members;
create policy members_self_read on public.ap_members for select to authenticated using(user_id=auth.uid());
drop policy if exists org_self_read on public.ap_org;
create policy org_self_read on public.ap_org for select to authenticated using(exists(select 1 from public.ap_members m where m.org_id=id and m.user_id=auth.uid()));
commit;
