-- =====================================================================
-- RON practice manager: services, clients, appointments (Dec 2026)
-- Applied to the ron-counselling project as migration "practice_manager".
-- Run AFTER setup.sql. Everything here is visible only to admins.
-- =====================================================================

-- ---------- Services and prices ----------
create table if not exists public.services (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  name          text not null check (char_length(name) between 2 and 120),
  duration_min  int not null default 50 check (duration_min between 10 and 480),
  price         numeric(10,2) not null default 0 check (price >= 0),
  active        boolean not null default true,
  sort          int not null default 0
);
create unique index if not exists services_name_uniq on public.services (lower(name));

-- ---------- Clients ----------
create table if not exists public.clients (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 2 and 120),
  email       text check (email is null or char_length(email) <= 200),
  phone       text check (phone is null or char_length(phone) <= 40),
  notes       text check (notes is null or char_length(notes) <= 8000)
);
create unique index if not exists clients_email_uniq on public.clients (lower(email)) where email is not null;

-- ---------- Appointments ----------
create table if not exists public.appointments (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  client_id     uuid not null references public.clients(id) on delete cascade,
  service_id    uuid references public.services(id) on delete set null,
  service_name  text check (service_name is null or char_length(service_name) <= 120),
  starts_at     timestamptz not null,
  duration_min  int not null default 50 check (duration_min between 10 and 480),
  status        text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled', 'no_show')),
  mode          text not null default 'in_person' check (mode in ('in_person', 'video', 'phone')),
  meeting_link  text check (meeting_link is null or char_length(meeting_link) <= 500),
  price         numeric(10,2) not null default 0 check (price >= 0),
  paid          boolean not null default false,
  notes         text check (notes is null or char_length(notes) <= 8000),
  booking_id    uuid unique references public.bookings(id) on delete set null
);
create index if not exists appointments_starts_idx on public.appointments (starts_at);
create index if not exists appointments_client_idx on public.appointments (client_id);
create index if not exists appointments_service_idx on public.appointments (service_id);

-- ---------- Security: admins only ----------
alter table public.services     enable row level security;
alter table public.clients      enable row level security;
alter table public.appointments enable row level security;

drop policy if exists "admin manages services" on public.services;
create policy "admin manages services" on public.services
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin manages clients" on public.clients;
create policy "admin manages clients" on public.clients
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin manages appointments" on public.appointments;
create policy "admin manages appointments" on public.appointments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.services, public.clients, public.appointments from anon;
grant select, insert, update, delete on public.services, public.clients, public.appointments to authenticated;

-- ---------- Confirmed website requests become appointments ----------
create or replace function public.sync_booking_to_appointment()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_client   uuid;
  v_svc_name text := case when new.service is null or new.service = 'Not sure yet' then 'Free consultation' else new.service end;
  v_svc_id   uuid;
  v_name     text;
  v_minutes  int;
  v_price    numeric(10,2);
begin
  if new.status = 'approved' and new.appointment_at is not null then
    select id into v_client from public.clients
      where email is not null and lower(email) = lower(new.email) limit 1;
    if v_client is null then
      insert into public.clients (name, email, phone) values (new.name, new.email, new.phone)
      returning id into v_client;
    else
      update public.clients set phone = coalesce(phone, new.phone) where id = v_client;
    end if;

    select id, name, duration_min, price into v_svc_id, v_name, v_minutes, v_price
      from public.services where lower(name) = lower(v_svc_name) limit 1;

    insert into public.appointments (client_id, service_id, service_name, starts_at, duration_min, price, booking_id)
    values (v_client, v_svc_id, coalesce(v_name, v_svc_name), new.appointment_at, coalesce(v_minutes, 50), coalesce(v_price, 0), new.id)
    on conflict (booking_id) do update
      set starts_at = excluded.starts_at,
          status = case when public.appointments.status = 'cancelled' then 'scheduled' else public.appointments.status end;
  elsif new.status = 'done' then
    update public.appointments set status = 'completed' where booking_id = new.id and status = 'scheduled';
  elsif new.status in ('declined', 'new') then
    update public.appointments set status = 'cancelled' where booking_id = new.id and status = 'scheduled';
  end if;
  return new;
end;
$$;
revoke execute on function public.sync_booking_to_appointment() from public, anon, authenticated;

drop trigger if exists bookings_sync_appointment on public.bookings;
create trigger bookings_sync_appointment
  after update of status, appointment_at on public.bookings
  for each row execute function public.sync_booking_to_appointment();

-- ---------- Starting services (same names as the website's booking form) ----------
-- Prices start at 0: Rosemond sets her own in the dashboard's Services tab.
insert into public.services (name, duration_min, price, sort) values
  ('Free consultation', 20, 0, 0),
  ('Anxiety Disorder', 50, 0, 1),
  ('Depression', 50, 0, 2),
  ('Obsessive Compulsive Disorder (OCD)', 50, 0, 3),
  ('Borderline Personality Disorder', 50, 0, 4),
  ('Post-Partum Depression', 50, 0, 5),
  ('Relationship / Couples Counselling', 60, 0, 6),
  ('Parenting', 50, 0, 7),
  ('Family Mediation', 60, 0, 8),
  ('Developmental Disabilities', 50, 0, 9),
  ('Workplace Issues', 50, 0, 10),
  ('Racial / Cultural Identity', 50, 0, 11),
  ('Migrants / Immigrants / Refugees', 50, 0, 12)
on conflict do nothing;
