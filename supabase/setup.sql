-- =====================================================================
-- RON Family Agape Counselling: database setup
-- Already applied to the ron-counselling Supabase project (Canada Central).
-- Kept here so the database can be rebuilt. Run in SQL Editor if needed.
-- BEFORE RUNNING: replace REPLACE_WITH_HER_LOGIN_EMAIL (near the bottom)
-- with the email Rosemond will sign in to the dashboard with.
-- =====================================================================

-- ---------- Tables ----------
create table if not exists public.bookings (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  name            text not null check (char_length(name) between 2 and 120),
  email           text not null check (char_length(email) between 5 and 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone           text check (phone is null or char_length(phone) <= 40),
  service         text check (service is null or char_length(service) <= 120),
  preferred_time  text check (preferred_time is null or char_length(preferred_time) <= 80),
  message         text check (message is null or char_length(message) <= 2000),
  status          text not null default 'new' check (status in ('new', 'approved', 'declined', 'done')),
  appointment_at  timestamptz,
  notes           text check (notes is null or char_length(notes) <= 4000),
  emailed_at      timestamptz
);
create index if not exists bookings_created_idx on public.bookings (created_at desc);

create table if not exists public.page_views (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  path        text not null check (char_length(path) <= 200),
  referrer    text check (referrer is null or char_length(referrer) <= 200)
);
create index if not exists page_views_created_idx on public.page_views (created_at desc);

-- People allowed into the dashboard (by sign-in email)
create table if not exists public.admins (
  email text primary key
);

-- ---------- Helper: is the signed-in user an admin? ----------
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------- Simple spam guard: max 3 requests per email per hour ----------
create or replace function public.bookings_rate_limit()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if (select count(*) from public.bookings
      where lower(email) = lower(new.email)
        and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many requests. Please try again later.';
  end if;
  return new;
end;
$$;
drop trigger if exists bookings_rate_limit on public.bookings;
create trigger bookings_rate_limit before insert on public.bookings
  for each row execute function public.bookings_rate_limit();

-- ---------- Row Level Security ----------
alter table public.bookings   enable row level security;
alter table public.page_views enable row level security;
alter table public.admins     enable row level security;

-- Visitors can only ADD a new request. They can never read, change or delete anything.
drop policy if exists "visitors can request" on public.bookings;
create policy "visitors can request" on public.bookings
  for insert to anon, authenticated
  with check (status = 'new' and appointment_at is null and notes is null and emailed_at is null);

drop policy if exists "admin reads bookings" on public.bookings;
create policy "admin reads bookings" on public.bookings
  for select to authenticated using (public.is_admin());

drop policy if exists "admin updates bookings" on public.bookings;
create policy "admin updates bookings" on public.bookings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin deletes bookings" on public.bookings;
create policy "admin deletes bookings" on public.bookings
  for delete to authenticated using (public.is_admin());

drop policy if exists "visitors log views" on public.page_views;
create policy "visitors log views" on public.page_views
  for insert to anon, authenticated with check (true);

drop policy if exists "admin reads views" on public.page_views;
create policy "admin reads views" on public.page_views
  for select to authenticated using (public.is_admin());

drop policy if exists "admin sees admins" on public.admins;
create policy "admin sees admins" on public.admins
  for select to authenticated using (public.is_admin());

-- ---------- Visit stats for the dashboard (admins only) ----------
create or replace function public.visit_stats(days int default 30)
returns table (day date, views bigint)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  return query
    select d::date as day, count(v.id) as views
    from generate_series((now() at time zone 'America/Toronto')::date - (days - 1),
                         (now() at time zone 'America/Toronto')::date, interval '1 day') d
    left join public.page_views v
      on (v.created_at at time zone 'America/Toronto')::date = d::date
    group by d order by d;
end;
$$;

create or replace function public.visit_sources(days int default 30)
returns table (kind text, label text, views bigint)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  return query
    (select 'page'::text, path, count(*) from public.page_views
      where created_at > now() - make_interval(days => days)
      group by path order by count(*) desc limit 6)
    union all
    (select 'from'::text, coalesce(referrer, 'Direct / typed in'), count(*) from public.page_views
      where created_at > now() - make_interval(days => days)
      group by referrer order by count(*) desc limit 6);
end;
$$;


-- ---------- Explicit privileges ----------
grant usage on schema public to anon, authenticated;
grant insert on public.bookings, public.page_views to anon, authenticated;
grant select, update, delete on public.bookings to authenticated;
grant select on public.page_views, public.admins to authenticated;
revoke all on public.admins from anon;
revoke select, update, delete on public.bookings from anon;
revoke select, update, delete on public.page_views from anon;
revoke execute on function public.bookings_rate_limit() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke execute on function public.visit_stats(int) from public, anon;
revoke execute on function public.visit_sources(int) from public, anon;
grant execute on function public.visit_stats(int) to authenticated;
grant execute on function public.visit_sources(int) to authenticated;

-- ---------- Dashboard access ----------
insert into public.admins (email)
values ('REPLACE_WITH_HER_LOGIN_EMAIL')
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Update: appointments added in the dashboard (booking numbers, fees,
-- clients without email). Applied as migration ron_dashboard_appointments.
-- ---------------------------------------------------------------------
alter table public.bookings
  add column if not exists ref bigint generated always as identity,
  add column if not exists fee numeric(8,2) check (fee is null or (fee >= 0 and fee < 100000)),
  add column if not exists source text not null default 'website' check (source in ('website','dashboard','import'));
alter table public.bookings add constraint bookings_ref_key unique (ref);
alter table public.bookings alter column email drop not null;
create index if not exists bookings_appointment_at_idx on public.bookings (appointment_at);

drop policy if exists "visitors can request" on public.bookings;
create policy "visitors can request" on public.bookings for insert to anon, authenticated
  with check (status = 'new' and appointment_at is null and notes is null and emailed_at is null
              and fee is null and source = 'website' and email is not null);
create policy "admin adds bookings" on public.bookings for insert to authenticated
  with check (public.is_admin());

create or replace function public.bookings_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() or new.email is null then
    return new;
  end if;
  if (select count(*) from public.bookings
      where lower(email) = lower(new.email)
        and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many requests. Please try again later.';
  end if;
  return new;
end;
$$;
revoke execute on function public.bookings_rate_limit() from public, anon, authenticated;
