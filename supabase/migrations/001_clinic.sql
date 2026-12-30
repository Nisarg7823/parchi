-- Parchi: clinics, staff, visits, consent, waiting list, audit trail and spending.
-- Everyone signs in. Row level security decides what each person can reach, so a mistake in the app can't show one clinic's patients to another.
create schema if not exists private;

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  daily_limit_micros bigint not null default 8000000, -- per doctor, per day. 1,000,000 = 1 US dollar
  created_at timestamptz not null default now()
);
create table public.staff (
  user_id uuid primary key references auth.users (id),
  clinic_id uuid not null references public.clinics (id),
  role text not null check (role in ('owner', 'doctor', 'assistant')), -- the owner is a doctor who also manages staff
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.doctor_settings (
  user_id uuid primary key references public.staff (user_id),
  data jsonb not null default '{}', -- letterhead, habits, sets, usual findings, languages
  updated_at timestamptz not null default now()
);
create table public.visits (
  clinic_id uuid not null references public.clinics (id),
  id text not null,
  doctor_id uuid not null references public.staff (user_id),
  patient_name text not null default '',
  phone text not null default '',
  visit_at timestamptz not null,
  approved_at timestamptz,
  version int not null default 0, -- how many times it has been approved
  rev int not null default 1,     -- goes up on every save, to catch two devices editing one visit
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (clinic_id, id)
);
create index on public.visits (clinic_id, visit_at desc);
create index on public.visits (clinic_id, phone) where phone <> '';
create table public.visit_versions (
  clinic_id uuid not null, visit_id text not null, version int not null,
  approved_at timestamptz not null, approved_by uuid not null, received_at timestamptz not null default now(),
  data jsonb not null,
  primary key (clinic_id, visit_id, version)
);
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  visit_id text not null,
  answer text not null check (answer in ('yes', 'no', 'withdrawn')),
  given_by text not null default 'patient' check (given_by in ('patient', 'guardian')),
  guardian_name text not null default '',
  wording text not null, -- which consent text was shown, such as '2027-01'
  recorded_by uuid not null default auth.uid() references public.staff (user_id),
  at timestamptz not null default now()
);
create index on public.consents (clinic_id, visit_id);
create table public.waiting (
  clinic_id uuid not null references public.clinics (id),
  id uuid not null default gen_random_uuid(),
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  token int not null default 0,
  doctor_id uuid references public.staff (user_id), -- empty means any doctor
  status text not null default 'waiting' check (status in ('waiting', 'inside', 'done', 'left')),
  visit_id text,
  patient jsonb not null, -- name, age, sex, weight, phone, known allergy
  readings jsonb not null default '{}', -- bp, pulse, temp, spo2, sugar
  created_by uuid not null default auth.uid() references public.staff (user_id),
  at timestamptz not null default now(),
  primary key (clinic_id, id), unique (clinic_id, day, token)
);
create table public.clinic_medicines (
  clinic_id uuid not null references public.clinics (id),
  name text not null, generic text not null,
  added_by uuid not null default auth.uid() references public.staff (user_id),
  at timestamptz not null default now(),
  primary key (clinic_id, name)
);
create table public.audit (
  id bigint generated always as identity primary key,
  clinic_id uuid not null, actor uuid, visit_id text,
  action text not null, detail jsonb not null default '{}',
  at timestamptz not null default now()
);
create index on public.audit (clinic_id, visit_id, id);
create table public.spending (
  id bigint generated always as identity primary key,
  clinic_id uuid not null, user_id uuid not null,
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  kind text not null, model text not null default '',
  held_micros bigint not null, cost_micros bigint, -- held before the call, replaced by the true cost after
  at timestamptz not null default now()
);
create index on public.spending (day, user_id);
create table public.app_limit (one boolean primary key default true check (one), daily_micros bigint not null default 25000000);
insert into public.app_limit default values;

-- ---- who is asking ----
create function private.clinic() returns uuid language sql stable security definer set search_path = '' as
  $$ select clinic_id from public.staff where user_id = auth.uid() and active $$;
create function private.is_doctor() returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from public.staff where user_id = auth.uid() and active and role in ('owner', 'doctor')) $$;
create function private.is_owner() returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from public.staff where user_id = auth.uid() and active and role = 'owner') $$;
revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

-- ---- visits: an approved slip is frozen; approving again makes a new version ----
create function private.visit_before() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.approved_at is not null and new.approved_at is null then raise exception 'approved_is_frozen'; end if;
    if old.approved_at is not null and new.approved_at = old.approved_at and new.data is distinct from old.data then raise exception 'approved_is_frozen'; end if;
    new.rev := old.rev + 1; new.version := old.version;
  else
    new.rev := 1; new.version := 0;
  end if;
  if new.approved_at is not null and (tg_op = 'INSERT' or new.approved_at is distinct from old.approved_at) then new.version := new.version + 1; end if;
  new.updated_at := now();
  return new;
end $$;
create function private.visit_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.approved_at is not null and (tg_op = 'INSERT' or new.version <> old.version) then
    insert into public.visit_versions (clinic_id, visit_id, version, approved_at, approved_by, data)
      values (new.clinic_id, new.id, new.version, new.approved_at, coalesce(auth.uid(), new.doctor_id), new.data);
    insert into public.audit (clinic_id, actor, visit_id, action, detail)
      values (new.clinic_id, auth.uid(), new.id, case when new.version = 1 then 'approved' else 'approved_again' end,
        jsonb_build_object('version', new.version, 'confirmed', coalesce(new.data -> 'acked', '[]'), 'reasons', coalesce(new.data -> 'reasons', '{}')));
  end if;
  return null;
end $$;
create trigger visit_before before insert or update on public.visits for each row execute function private.visit_before();
create trigger visit_after after insert or update on public.visits for each row execute function private.visit_after();

/** Save one visit. Give the rev you last saw (0 for a new one). Sending the same save twice is safe. */
create function public.save_visit(p jsonb, seen int) returns int language plpgsql security invoker set search_path = '' as $$
declare r public.visits; c uuid := private.clinic();
begin
  select * into r from public.visits where clinic_id = c and id = p ->> 'id' for update;
  if not found then
    insert into public.visits (clinic_id, id, doctor_id, patient_name, phone, visit_at, approved_at, data)
      values (c, p ->> 'id', auth.uid(), coalesce(p #>> '{patient,name}', ''), coalesce(p #>> '{patient,phone}', ''), (p ->> 'at')::timestamptz, (p ->> 'approvedAt')::timestamptz, p)
      returning * into r;
    return r.rev;
  end if;
  if r.data = p then return r.rev; end if;
  if r.rev <> seen then raise exception 'changed_elsewhere'; end if;
  update public.visits set patient_name = coalesce(p #>> '{patient,name}', ''), phone = coalesce(p #>> '{patient,phone}', ''), approved_at = (p ->> 'approvedAt')::timestamptz, data = p
    where clinic_id = c and id = r.id returning * into r;
  return r.rev;
end $$;

-- ---- records that can only be added to ----
create function private.add_only() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('parchi.erasing', true), '') <> 'on' then raise exception 'add_only'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger add_only before update or delete on public.audit for each row execute function private.add_only();
create trigger add_only before update or delete on public.visit_versions for each row execute function private.add_only();
create trigger add_only before update or delete on public.consents for each row execute function private.add_only();

create function private.consent_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit (clinic_id, actor, visit_id, action, detail) values (new.clinic_id, auth.uid(), new.visit_id, 'consent_' || new.answer, jsonb_build_object('by', new.given_by, 'wording', new.wording));
  return null;
end $$;
create trigger consent_after after insert on public.consents for each row execute function private.consent_after();

/** Things the database can't see for itself. */
create function public.log_event(p_action text, p_visit text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.clinic() is null or p_action not in ('signed_in', 'opened', 'printed', 'shared', 'copied', 'exported') then raise exception 'not_allowed'; end if;
  insert into public.audit (clinic_id, actor, visit_id, action) values (private.clinic(), auth.uid(), p_visit, p_action);
end $$;

/** A patient asked for their data to be removed. What stays: that something was erased, by whom and when. */
create function public.erase_visits(p_ids text[]) returns int language plpgsql security definer set search_path = '' as $$
declare c uuid := private.clinic(); n int;
begin
  if not private.is_owner() then raise exception 'not_allowed'; end if;
  perform set_config('parchi.erasing', 'on', true);
  delete from public.visit_versions where clinic_id = c and visit_id = any (p_ids);
  delete from public.waiting where clinic_id = c and visit_id = any (p_ids);
  update public.consents set guardian_name = '' where clinic_id = c and visit_id = any (p_ids);
  update public.audit set detail = '{}' where clinic_id = c and visit_id = any (p_ids);
  delete from public.visits where clinic_id = c and id = any (p_ids);
  get diagnostics n = row_count;
  perform set_config('parchi.erasing', '', true);
  insert into public.audit (clinic_id, actor, action, detail) values (c, auth.uid(), 'erased', jsonb_build_object('visits', n));
  return n;
end $$;

-- ---- waiting list numbers ----
create function private.next_token() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('token' || new.clinic_id::text));
  new.day := (now() at time zone 'Asia/Kolkata')::date;
  select coalesce(max(token), 0) + 1 into new.token from public.waiting where clinic_id = new.clinic_id and day = new.day;
  return new;
end $$;
create trigger next_token before insert on public.waiting for each row execute function private.next_token();

/** "Same person?" at the front desk. Name, age and date only, because assistants can't open visits. Needs the whole number. */
create function public.desk_matches(p_phone text) returns table (name text, age text, last_visit date) language sql stable security definer set search_path = '' as $$
  select distinct on (lower(v.patient_name)) v.patient_name, coalesce(v.data #>> '{patient,age}', ''), (v.visit_at at time zone 'Asia/Kolkata')::date
  from public.visits v where v.clinic_id = private.clinic() and p_phone ~ '^[0-9]{10}$' and v.phone = p_phone and v.approved_at is not null
  order by lower(v.patient_name), v.visit_at desc limit 5
$$;

-- ---- spending: only the server may call these ----
/** Hold money before an AI call. urgent = the words and slip of a visit in progress, which may run 20% over so a consultation is never cut off. Other calls stop at 80%. */
create function public.hold_spend(p_user uuid, p_kind text, p_micros bigint, p_urgent boolean, p_per_minute int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s record; today date := (now() at time zone 'Asia/Kolkata')::date; mine bigint; everyone bigint; app bigint; share numeric := case when p_urgent then 1.2 else 0.8 end; new_id bigint;
begin
  select st.clinic_id, c.daily_limit_micros into s from public.staff st join public.clinics c on c.id = st.clinic_id where st.user_id = p_user and st.active and st.role in ('owner', 'doctor');
  if not found then return jsonb_build_object('ok', false, 'why', 'signed_out'); end if;
  perform pg_advisory_xact_lock(hashtext('spending'));
  if (select count(*) from public.spending where user_id = p_user and kind = p_kind and at > now() - interval '1 minute') >= p_per_minute then return jsonb_build_object('ok', false, 'why', 'slow_down'); end if;
  select coalesce(sum(coalesce(cost_micros, held_micros)) filter (where user_id = p_user), 0), coalesce(sum(coalesce(cost_micros, held_micros)), 0) into mine, everyone from public.spending where day = today;
  select daily_micros into app from public.app_limit;
  if mine + p_micros > s.daily_limit_micros * share or everyone + p_micros > app * share then return jsonb_build_object('ok', false, 'why', 'daily_limit'); end if;
  insert into public.spending (clinic_id, user_id, kind, held_micros) values (s.clinic_id, p_user, p_kind, p_micros) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'used', round((mine + p_micros)::numeric / s.daily_limit_micros, 3));
end $$;
create function public.settle_spend(p_id bigint, p_micros bigint, p_model text) returns void language sql security definer set search_path = '' as
  $$ update public.spending set cost_micros = greatest(p_micros, 0), model = p_model where id = p_id and cost_micros is null $$;

-- ---- sign-in guesses: only a scrambled form of the email is kept ----
create table private.sign_in_tries (who text not null, at timestamptz not null default now());
create index on private.sign_in_tries (who, at);
create function public.may_sign_in(p_who text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from private.sign_in_tries where at < now() - interval '15 minutes';
  if (select count(*) from private.sign_in_tries where who = p_who) >= 8 then return false; end if;
  insert into private.sign_in_tries (who) values (p_who);
  return true;
end $$;
create function public.signed_in(p_who text) returns void language sql security definer set search_path = '' as $$ delete from private.sign_in_tries where who = p_who $$;

-- ---- rules for each table ----
alter table public.clinics enable row level security;
alter table public.staff enable row level security;
alter table public.doctor_settings enable row level security;
alter table public.visits enable row level security;
alter table public.visit_versions enable row level security;
alter table public.consents enable row level security;
alter table public.waiting enable row level security;
alter table public.clinic_medicines enable row level security;
alter table public.audit enable row level security;
alter table public.spending enable row level security;
alter table public.app_limit enable row level security;

create policy own on public.clinics for select to authenticated using (id = (select private.clinic()));
create policy own on public.staff for select to authenticated using (clinic_id = (select private.clinic()));
create policy own on public.doctor_settings for all to authenticated using (user_id = (select auth.uid()) and (select private.is_doctor())) with check (user_id = (select auth.uid()) and (select private.is_doctor()));
create policy read on public.visits for select to authenticated using (clinic_id = (select private.clinic()) and (select private.is_doctor()));
create policy add on public.visits for insert to authenticated with check (clinic_id = (select private.clinic()) and doctor_id = (select auth.uid()) and (select private.is_doctor()));
create policy change on public.visits for update to authenticated using (clinic_id = (select private.clinic()) and doctor_id = (select auth.uid()) and (select private.is_doctor())) with check (clinic_id = (select private.clinic()) and doctor_id = (select auth.uid()));
create policy read on public.visit_versions for select to authenticated using (clinic_id = (select private.clinic()) and (select private.is_doctor()));
create policy read on public.consents for select to authenticated using (clinic_id = (select private.clinic()));
create policy add on public.consents for insert to authenticated with check (clinic_id = (select private.clinic()) and recorded_by = (select auth.uid()));
create policy read on public.waiting for select to authenticated using (clinic_id = (select private.clinic()));
create policy add on public.waiting for insert to authenticated with check (clinic_id = (select private.clinic()) and created_by = (select auth.uid()));
create policy change on public.waiting for update to authenticated using (clinic_id = (select private.clinic())) with check (clinic_id = (select private.clinic()));
create policy read on public.clinic_medicines for select to authenticated using (clinic_id = (select private.clinic()));
create policy add on public.clinic_medicines for insert to authenticated with check (clinic_id = (select private.clinic()) and added_by = (select auth.uid()) and (select private.is_doctor()));
create policy read on public.audit for select to authenticated using (clinic_id = (select private.clinic()) and (select private.is_doctor()));
create policy read on public.spending for select to authenticated using (clinic_id = (select private.clinic()) and ((select private.is_owner()) or user_id = (select auth.uid())));

-- Supabase no longer opens new tables by itself, so each permission is written out. Nothing is open to people who aren't signed in.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.clinics, public.staff, public.visits, public.visit_versions, public.consents, public.waiting, public.clinic_medicines, public.audit, public.spending to authenticated;
grant select, insert, update on public.doctor_settings to authenticated;
grant insert, update on public.visits to authenticated;
grant insert on public.consents, public.waiting, public.clinic_medicines to authenticated;
grant update (doctor_id, status, visit_id, patient, readings) on public.waiting to authenticated;
grant select, insert, update on public.clinics, public.staff, public.app_limit to service_role;
grant select on public.spending, public.audit to service_role;
revoke all on function public.save_visit(jsonb, int), public.log_event(text, text), public.erase_visits(text[]), public.desk_matches(text), public.hold_spend(uuid, text, bigint, boolean, int), public.settle_spend(bigint, bigint, text), public.may_sign_in(text), public.signed_in(text) from public, anon, authenticated;
grant execute on function public.save_visit(jsonb, int), public.log_event(text, text), public.erase_visits(text[]), public.desk_matches(text) to authenticated;
grant execute on function public.hold_spend(uuid, text, bigint, boolean, int), public.settle_spend(bigint, bigint, text), public.may_sign_in(text), public.signed_in(text) to service_role;
