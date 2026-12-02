create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create extension if not exists pg_trgm;

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;

create or replace function app.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function app.normalize_phone(p text) returns text
language plpgsql immutable as $$
declare
  d text;
begin
  if p is null then
    return null;
  end if;
  d := regexp_replace(p, '[^0-9+]', '', 'g');
  if d ~ '^\+[1-9][0-9]{7,14}$' then
    return d;
  end if;
  d := regexp_replace(d, '\D', '', 'g');
  if d ~ '^[6-9][0-9]{9}$' then
    return '+91' || d;
  end if;
  if d ~ '^91[6-9][0-9]{9}$' then
    return '+' || d;
  end if;
  if d ~ '^0[6-9][0-9]{9}$' then
    return '+91' || substr(d, 2);
  end if;
  return null;
end $$;

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,98}[a-z0-9]$'),
  name text not null,
  name_local text,
  vertical_code text not null default 'library',
  engine text not null default 'membership' check (engine in ('order', 'membership', 'appointment')),
  status text not null default 'trial' check (status in ('trial', 'active', 'past_due', 'suspended', 'closed')),
  owner_name text,
  owner_email text,
  owner_phone text,
  timezone text not null default 'Asia/Kolkata',
  currency char(3) not null default 'INR',
  plan_code text not null default 'starter',
  plan_expires_on date,
  is_listed boolean not null default false,
  legacy_sheet_id text,
  legacy_script_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_tenants_status on public.tenants (status);

create table public.tenant_configs (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  subdomain text unique,
  custom_domain text unique,
  upi_id text,
  billing_cycle_start_day smallint not null default 1 check (billing_cycle_start_day between 1 and 28),
  business_details jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{"public": {}, "private": {}}'::jsonb,
  feature_flags jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenant_secrets (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  secrets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.tenant_branding (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  theme_name text not null default 'classic',
  logo_ref text,
  hero_banner_ref text,
  primary_color text default '#0f766e',
  accent_color text default '#f59e0b',
  tokens jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.tenant_counters (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  counter_key text not null,
  period text not null default '',
  last_value bigint not null default 0,
  primary key (tenant_id, counter_key, period)
);

create or replace function app.next_counter(p_tenant uuid, p_key text, p_period text default '')
returns bigint language sql volatile as $$
  insert into public.tenant_counters (tenant_id, counter_key, period, last_value)
  values (p_tenant, p_key, p_period, 1)
  on conflict (tenant_id, counter_key, period)
  do update set last_value = public.tenant_counters.last_value + 1
  returning last_value
$$;

create or replace function app.pad_seq(n bigint, width int) returns text
language sql immutable as $$
  select case when length(n::text) >= width then n::text else lpad(n::text, width, '0') end
$$;

create table public.tenant_users (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'staff')),
  display_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index idx_tenant_users_user on public.tenant_users (user_id) where is_active;

create or replace function app.has_tenant_role(p_tenant uuid, p_roles text[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.tenant_users tu
    where tu.tenant_id = p_tenant
      and tu.user_id = (select auth.uid())
      and tu.is_active
      and (p_roles is null or tu.role = any (p_roles))
  )
$$;
