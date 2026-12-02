create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  public_ref text not null,
  customer_id uuid not null,
  kind text not null default 'membership' check (kind in ('membership', 'order', 'appointment')),
  membership_id uuid,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  discount_amount numeric(10, 2) not null default 0 check (discount_amount >= 0),
  tax_amount numeric(10, 2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(10, 2) not null default 0 check (total_amount >= 0),
  attributes jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_amount = subtotal - discount_amount + tax_amount),
  unique (tenant_id, id),
  unique (tenant_id, public_ref),
  foreign key (tenant_id, customer_id) references public.tenant_customers (tenant_id, customer_id) on delete restrict,
  foreign key (tenant_id, membership_id) references public.memberships (tenant_id, id) on delete restrict
);
create index idx_transactions_tenant_created on public.transactions (tenant_id, created_at desc);
create index idx_transactions_membership on public.transactions (tenant_id, membership_id) where membership_id is not null;
create index idx_transactions_customer on public.transactions (tenant_id, customer_id, created_at desc);

create table public.transaction_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  transaction_id uuid not null,
  line_kind text not null default 'item' check (line_kind in ('item', 'discount', 'tax')),
  item_id uuid,
  item_name text not null,
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  line_total numeric(12, 2) generated always as (round(unit_price * quantity, 2)) stored,
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, transaction_id) references public.transactions (tenant_id, id) on delete restrict,
  foreign key (tenant_id, item_id) references public.catalog_items (tenant_id, id) on delete set null (item_id)
);
create index idx_transaction_lines_txn on public.transaction_lines (tenant_id, transaction_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  transaction_id uuid not null,
  receipt_number text not null,
  payment_type text not null default 'payment' check (payment_type in ('payment', 'refund')),
  amount numeric(10, 2) not null check (amount > 0),
  payment_mode text not null default 'cash' check (payment_mode in ('cash', 'upi', 'card', 'bank', 'gateway', 'other')),
  reference text,
  received_by uuid,
  paid_at timestamptz not null default now(),
  reverses_payment_id uuid,
  notes text,
  created_at timestamptz not null default now(),
  check ((payment_type = 'refund') = (reverses_payment_id is not null)),
  unique (tenant_id, id),
  unique (tenant_id, receipt_number),
  foreign key (tenant_id, transaction_id) references public.transactions (tenant_id, id) on delete restrict,
  foreign key (tenant_id, reverses_payment_id) references public.payments (tenant_id, id) on delete restrict
);
create index idx_payments_txn on public.payments (tenant_id, transaction_id);
create index idx_payments_tenant_paid on public.payments (tenant_id, paid_at desc);

create or replace function app.transactions_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'transactions cannot be deleted' using errcode = 'integrity_constraint_violation';
  end if;
  if new.tenant_id <> old.tenant_id
     or new.public_ref <> old.public_ref
     or new.customer_id <> old.customer_id
     or new.kind <> old.kind
     or new.membership_id is distinct from old.membership_id
     or new.created_at <> old.created_at then
    raise exception 'transaction identity columns are immutable' using errcode = 'integrity_constraint_violation';
  end if;
  return new;
end $$;

create trigger trg_transactions_guard before update or delete on public.transactions
for each row execute function app.transactions_guard();

create or replace function app.ledger_append_only() returns trigger
language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'integrity_constraint_violation';
end $$;

create trigger trg_lines_append_only before update or delete on public.transaction_lines
for each row execute function app.ledger_append_only();
create trigger trg_payments_append_only before update or delete on public.payments
for each row execute function app.ledger_append_only();

create or replace function app.lines_recompute_totals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.transactions t
  set subtotal = s.sub,
      discount_amount = s.disc,
      tax_amount = s.tax,
      total_amount = s.sub - s.disc + s.tax
  from (
    select coalesce(sum(line_total) filter (where line_kind = 'item'), 0) as sub,
           coalesce(sum(line_total) filter (where line_kind = 'discount'), 0) as disc,
           coalesce(sum(line_total) filter (where line_kind = 'tax'), 0) as tax
    from public.transaction_lines
    where tenant_id = new.tenant_id and transaction_id = new.transaction_id
  ) s
  where t.id = new.transaction_id;
  return new;
end $$;

create trigger trg_lines_totals after insert on public.transaction_lines
for each row execute function app.lines_recompute_totals();

create or replace function app.payments_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_total numeric;
  v_net numeric;
  v_orig numeric;
  v_refunded numeric;
begin
  select total_amount into v_total
  from public.transactions
  where id = new.transaction_id and tenant_id = new.tenant_id
  for update;

  select coalesce(sum(case payment_type when 'payment' then amount else -amount end), 0) into v_net
  from public.payments
  where tenant_id = new.tenant_id and transaction_id = new.transaction_id;

  if new.payment_type = 'payment' then
    if v_net + new.amount > v_total then
      raise exception 'payment exceeds amount due' using errcode = 'check_violation';
    end if;
  else
    select amount into v_orig
    from public.payments
    where tenant_id = new.tenant_id and id = new.reverses_payment_id and transaction_id = new.transaction_id and payment_type = 'payment';
    if v_orig is null then
      raise exception 'refund must reverse a payment of the same transaction' using errcode = 'check_violation';
    end if;
    select coalesce(sum(amount), 0) into v_refunded
    from public.payments
    where tenant_id = new.tenant_id and transaction_id = new.transaction_id and reverses_payment_id = new.reverses_payment_id;
    if v_refunded + new.amount > v_orig then
      raise exception 'refund exceeds original payment' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

create trigger trg_payments_guard before insert on public.payments
for each row execute function app.payments_guard();

create view public.v_transaction_balances with (security_invoker = true) as
select
  t.tenant_id,
  t.id as transaction_id,
  t.public_ref,
  t.membership_id,
  t.customer_id,
  t.status,
  t.total_amount,
  coalesce(p.paid, 0) as paid_amount,
  t.total_amount - coalesce(p.paid, 0) as due_amount,
  case
    when t.status = 'cancelled' then 'void'
    when coalesce(p.paid, 0) = 0 and t.total_amount > 0 then 'unpaid'
    when coalesce(p.paid, 0) < t.total_amount then 'partial'
    when coalesce(p.paid, 0) = t.total_amount then 'paid'
    else 'overpaid'
  end as payment_status
from public.transactions t
left join lateral (
  select sum(case pm.payment_type when 'payment' then pm.amount else -pm.amount end) as paid
  from public.payments pm
  where pm.tenant_id = t.tenant_id and pm.transaction_id = t.id
) p on true;

create view public.v_member_directory with (security_invoker = true) as
select
  m.tenant_id,
  m.id as membership_id,
  m.member_code,
  m.customer_id,
  c.phone,
  tc.name,
  tc.email,
  k.father_name,
  k.dob,
  k.photo_ref,
  k.preparation,
  k.exam_details,
  m.plan_name,
  m.plan_price,
  m.status,
  m.enrollment_mode,
  m.start_date,
  m.expiry_date,
  m.expiry_date - td.d as days_left,
  case
    when m.deleted_at is not null then 'deleted'
    when m.status in ('pending', 'cancelled', 'rejected') then m.status
    when m.expiry_date < td.d then 'expired'
    when m.expiry_date - td.d <= 3 then 'expiring'
    else 'active'
  end as display_state,
  r.code as seat_code,
  s.code as shift_code,
  s.label as shift_label,
  coalesce(b.total_amount, 0) as total_amount,
  coalesce(b.paid_amount, 0) as paid_amount,
  coalesce(b.due_amount, 0) as due_amount,
  m.renewed_from_id,
  m.deleted_at,
  m.created_at
from public.memberships m
join public.tenants tn on tn.id = m.tenant_id
cross join lateral (select (now() at time zone tn.timezone)::date as d) td
join public.customers c on c.id = m.customer_id
join public.tenant_customers tc on tc.tenant_id = m.tenant_id and tc.customer_id = m.customer_id
left join public.customer_kyc k on k.tenant_id = m.tenant_id and k.customer_id = m.customer_id
left join public.resources r on r.tenant_id = m.tenant_id and r.id = m.resource_id
left join public.shifts s on s.tenant_id = m.tenant_id and s.id = m.shift_id
left join lateral (
  select sum(vb.total_amount) as total_amount,
         sum(vb.paid_amount) as paid_amount,
         sum(vb.due_amount) as due_amount
  from public.v_transaction_balances vb
  where vb.tenant_id = m.tenant_id and vb.membership_id = m.id and vb.status <> 'cancelled'
) b on true;
