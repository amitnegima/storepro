create table public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  auth_user_id uuid unique references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenant_customers (
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  customer_id uuid not null references public.customers (id) on delete restrict,
  name text not null,
  email text,
  address text,
  notes text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, customer_id)
);
create index idx_tenant_customers_customer on public.tenant_customers (customer_id);
create index idx_tenant_customers_name on public.tenant_customers using gin (name gin_trgm_ops);

create table public.customer_kyc (
  tenant_id uuid not null,
  customer_id uuid not null,
  father_name text,
  dob date,
  aadhar_last4 char(4) check (aadhar_last4 ~ '^[0-9]{4}$'),
  photo_ref text,
  aadhar_photo_ref text,
  preparation text,
  exam_details text,
  emergency_contact text,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, customer_id),
  foreign key (tenant_id, customer_id) references public.tenant_customers (tenant_id, customer_id) on delete cascade
);

create table public.consent_records (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  customer_id uuid not null,
  purpose text not null,
  policy_version text not null default 'v1',
  granted boolean not null default true,
  source text not null default 'online_form',
  created_at timestamptz not null default now(),
  foreign key (tenant_id, customer_id) references public.tenant_customers (tenant_id, customer_id) on delete cascade
);
create index idx_consent_customer on public.consent_records (tenant_id, customer_id, created_at desc);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  name_local text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create index idx_categories_tenant on public.categories (tenant_id, is_active, sort_order);

create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  category_id uuid,
  kind text not null default 'plan' check (kind in ('plan', 'addon', 'product', 'service')),
  name text not null,
  name_local text,
  description text,
  base_price numeric(10, 2) not null check (base_price >= 0),
  mrp numeric(10, 2) check (mrp is null or mrp >= 0),
  duration_days int check (duration_days is null or duration_days > 0),
  duration_minutes int check (duration_minutes is null or duration_minutes > 0),
  image_ref text,
  is_active boolean not null default true,
  is_locked boolean not null default false,
  sort_order int not null default 0,
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, category_id) references public.categories (tenant_id, id) on delete set null (category_id)
);
create index idx_catalog_items_tenant on public.catalog_items (tenant_id, kind, is_active, sort_order);
create index idx_catalog_items_attr on public.catalog_items using gin (attributes jsonb_path_ops);
