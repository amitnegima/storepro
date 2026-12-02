create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  complaint_ref text not null,
  customer_id uuid references public.customers (id) on delete set null,
  name text,
  phone text,
  email text,
  seat_ref text,
  category text,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  subject text not null,
  description text,
  rating smallint check (rating between 1 and 5),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, complaint_ref)
);
create index idx_complaints_tenant_status on public.complaints (tenant_id, status, created_at desc);

create table public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  membership_id uuid not null,
  kind text not null check (kind in ('expiry', 'fee_due', 'renewal')),
  channel text not null check (channel in ('email', 'sms', 'whatsapp')),
  status text not null default 'sent' check (status in ('sent', 'failed', 'link_issued')),
  provider_ref text,
  error text,
  sent_at timestamptz not null default now(),
  foreign key (tenant_id, membership_id) references public.memberships (tenant_id, id) on delete cascade
);
create index idx_reminder_log_member on public.reminder_log (tenant_id, membership_id, sent_at desc);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid not null,
  actor_id uuid,
  table_name text not null,
  row_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  at timestamptz not null default now()
);
create index idx_audit_logs_tenant_at on public.audit_logs (tenant_id, at desc);
create index idx_audit_logs_row on public.audit_logs (tenant_id, table_name, row_id);

create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_src jsonb := coalesce(v_new, v_old);
begin
  insert into public.audit_logs (tenant_id, actor_id, table_name, row_id, action, old_data, new_data)
  values ((v_src ->> 'tenant_id')::uuid, (select auth.uid()), tg_table_name,
          coalesce(v_src ->> 'id', v_src ->> 'tenant_id'), tg_op, v_old, v_new);
  return null;
end $$;

create trigger trg_audit_memberships after insert or update or delete on public.memberships
for each row execute function app.audit_row();
create trigger trg_audit_catalog_items after insert or update or delete on public.catalog_items
for each row execute function app.audit_row();
create trigger trg_audit_shifts after insert or update or delete on public.shifts
for each row execute function app.audit_row();
create trigger trg_audit_tenant_configs after insert or update or delete on public.tenant_configs
for each row execute function app.audit_row();
