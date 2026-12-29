-- Instalação em projeto Supabase NOVO. Execute inteiro no SQL Editor.
begin;
create table public.ap_org (id uuid primary key default gen_random_uuid(), name text not null, owner_id uuid not null references auth.users(id), status text not null default 'trial' check(status in ('trial','active','blocked')), plan text not null default 'Básico', due_date date, created_at timestamptz default now());
create table public.ap_members (org_id uuid not null references public.ap_org(id), user_id uuid not null references auth.users(id), name text not null, role text not null check(role in ('owner','agent')), primary key(org_id,user_id));
create table public.ap_admins (user_id uuid primary key references auth.users(id));
create table public.ap_contacts (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.ap_org(id), phone text not null, name text not null, unique(org_id,phone));
create table public.ap_chats (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.ap_org(id), contact_id uuid not null references public.ap_contacts(id), status text not null default 'aguardando' check(status in ('aguardando','em_atendimento','resolvido','finalizado')), assigned uuid references auth.users(id), updated_at timestamptz default now(), last_inbound timestamptz, unique(org_id,contact_id));
create table public.ap_messages (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.ap_org(id), chat_id uuid not null references public.ap_chats(id), body text not null, direction text not null check(direction in ('in','out')), sender uuid references auth.users(id), external_id text unique, created_at timestamptz default now());
create table public.ap_channels (org_id uuid primary key references public.ap_org(id), phone_id text unique not null, token text not null);
create table public.ap_payments (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.ap_org(id), provider_id text unique, amount numeric(12,2) not null, status text not null, created_at timestamptz default now());
create function public.ap_is_admin() returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from ap_admins where user_id=auth.uid())$$;
create function public.ap_member(o uuid) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from ap_members m join ap_org a on a.id=m.org_id where m.org_id=o and m.user_id=auth.uid() and a.status in ('trial','active'))$$;
create function public.ap_owner(o uuid) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from ap_members where org_id=o and user_id=auth.uid() and role='owner')$$;
create function public.ap_provision(company text, person text) returns uuid language plpgsql security definer set search_path=public as $$declare o uuid; begin
if auth.uid() is null then raise exception 'Login necessário'; end if;
perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
select org_id into o from ap_members where user_id=auth.uid() limit 1;
if o is not null then return o; end if;
if length(trim(company))<2 then raise exception 'Informe a empresa'; end if;
insert into ap_org(name,owner_id) values(trim(company),auth.uid()) returning id into o;
insert into ap_members values(o,auth.uid(),coalesce(nullif(trim(person),''),'Administrador'),'owner'); return o; end$$;
create function public.ap_update_chat(c uuid, s text, assignee uuid) returns void language plpgsql security definer set search_path=public as $$declare o uuid; begin
select org_id into o from ap_chats where id=c;
if o is null or not ap_member(o) then raise exception 'Acesso negado'; end if;
if assignee is not null and not exists(select 1 from ap_members where org_id=o and user_id=assignee) then raise exception 'Colaborador inválido'; end if;
update ap_chats set status=s,assigned=assignee,updated_at=now() where id=c; end$$;
create function public.ap_add_agent(o uuid, email_input text, display_name text) returns void language plpgsql security definer set search_path=public as $$declare u uuid; begin
if not ap_owner(o) or not ap_member(o) then raise exception 'Acesso negado'; end if;
select id into u from auth.users where lower(email)=lower(email_input);
if u is null then raise exception 'Colaborador deve criar conta primeiro'; end if;
if exists(select 1 from ap_members where user_id=u) then raise exception 'Conta já vinculada'; end if;
insert into ap_members values(o,u,display_name,'agent'); end$$;
create function public.ap_admin_update(o uuid, s text, p text, d date) returns void language plpgsql security definer set search_path=public as $$begin
if not ap_is_admin() then raise exception 'Acesso negado'; end if;
update ap_org set status=s,plan=p,due_date=d where id=o; end$$;
alter table ap_org enable row level security; alter table ap_members enable row level security; alter table ap_admins enable row level security; alter table ap_contacts enable row level security; alter table ap_chats enable row level security; alter table ap_messages enable row level security; alter table ap_channels enable row level security; alter table ap_payments enable row level security;
create policy org_read on ap_org for select to authenticated using (ap_is_admin() or ap_member(id) or owner_id=auth.uid());
create policy members_read on ap_members for select to authenticated using (ap_member(org_id) or ap_is_admin());
create policy contacts_read on ap_contacts for select to authenticated using (ap_member(org_id));
create policy chats_read on ap_chats for select to authenticated using (ap_member(org_id));
create policy messages_read on ap_messages for select to authenticated using (ap_member(org_id));
create policy payments_read on ap_payments for select to authenticated using (ap_is_admin() or ap_owner(org_id));
-- Nenhum acesso direto aos tokens do WhatsApp pelo navegador.
revoke all on ap_org,ap_members,ap_admins,ap_contacts,ap_chats,ap_messages,ap_channels,ap_payments from anon,authenticated;
grant select on ap_org,ap_members,ap_contacts,ap_chats,ap_messages,ap_payments to authenticated;
grant all on ap_org,ap_members,ap_admins,ap_contacts,ap_chats,ap_messages,ap_channels,ap_payments to service_role;
revoke all on function ap_provision(text,text),ap_update_chat(uuid,text,uuid),ap_add_agent(uuid,text,text),ap_admin_update(uuid,text,text,date),ap_member(uuid),ap_owner(uuid),ap_is_admin() from public,anon;
grant execute on function ap_provision(text,text),ap_update_chat(uuid,text,uuid),ap_add_agent(uuid,text,text),ap_admin_update(uuid,text,text,date),ap_member(uuid),ap_owner(uuid),ap_is_admin() to authenticated,service_role;
commit;
