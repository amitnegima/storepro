do $$
declare
  r record;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'updated_at' and t.table_type = 'BASE TABLE'
  loop
    execute format(
      'create trigger trg_%1$s_updated_at before update on public.%1$I for each row execute function app.set_updated_at()',
      r.table_name);
  end loop;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'tenants', 'tenant_configs', 'tenant_secrets', 'tenant_branding', 'tenant_counters', 'tenant_users',
    'customers', 'tenant_customers', 'customer_kyc', 'consent_records',
    'categories', 'catalog_items', 'shifts', 'plan_shifts', 'resources', 'memberships', 'seat_assignments',
    'transactions', 'transaction_lines', 'payments',
    'complaints', 'reminder_log', 'audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'tenant_branding', 'categories', 'catalog_items', 'shifts', 'plan_shifts', 'resources',
    'tenant_customers', 'customer_kyc', 'complaints'
  ] loop
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated using (app.has_tenant_role(tenant_id))', t);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated with check (app.has_tenant_role(tenant_id, array[''owner'',''manager'',''staff'']))', t);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated using (app.has_tenant_role(tenant_id, array[''owner'',''manager'',''staff''])) with check (app.has_tenant_role(tenant_id, array[''owner'',''manager'',''staff'']))', t);
    execute format(
      'create policy %1$s_delete on public.%1$I for delete to authenticated using (app.has_tenant_role(tenant_id, array[''owner'',''manager'']))', t);
  end loop;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'memberships', 'seat_assignments', 'transactions', 'transaction_lines', 'payments',
    'consent_records', 'reminder_log', 'tenant_users'
  ] loop
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated using (app.has_tenant_role(tenant_id))', t);
  end loop;
end $$;

create policy tenants_select on public.tenants for select to authenticated
  using (app.has_tenant_role(id));
create policy tenants_update on public.tenants for update to authenticated
  using (app.has_tenant_role(id, array['owner']))
  with check (app.has_tenant_role(id, array['owner']));

create policy tenant_configs_select on public.tenant_configs for select to authenticated
  using (app.has_tenant_role(tenant_id));
create policy tenant_configs_update on public.tenant_configs for update to authenticated
  using (app.has_tenant_role(tenant_id, array['owner', 'manager']))
  with check (app.has_tenant_role(tenant_id, array['owner', 'manager']));

create policy customers_select on public.customers for select to authenticated
  using (
    auth_user_id = (select auth.uid())
    or exists (
      select 1 from public.tenant_customers tc
      where tc.customer_id = customers.id and app.has_tenant_role(tc.tenant_id)
    )
  );

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (app.has_tenant_role(tenant_id, array['owner', 'manager']));

create policy tenant_users_manage on public.tenant_users for all to authenticated
  using (app.has_tenant_role(tenant_id, array['owner']))
  with check (app.has_tenant_role(tenant_id, array['owner']));

create policy memberships_update on public.memberships for update to authenticated
  using (app.has_tenant_role(tenant_id, array['owner', 'manager', 'staff']))
  with check (app.has_tenant_role(tenant_id, array['owner', 'manager', 'staff']));

revoke all on all tables in schema public from anon, authenticated;

grant select on
  public.tenants, public.tenant_configs, public.tenant_branding, public.tenant_users,
  public.customers, public.tenant_customers, public.customer_kyc, public.consent_records,
  public.categories, public.catalog_items, public.shifts, public.plan_shifts, public.resources,
  public.memberships, public.seat_assignments,
  public.transactions, public.transaction_lines, public.payments,
  public.complaints, public.reminder_log, public.audit_logs,
  public.v_transaction_balances, public.v_member_directory
to authenticated;

grant insert, update, delete on
  public.tenant_branding, public.categories, public.catalog_items, public.shifts, public.plan_shifts,
  public.resources, public.tenant_customers, public.customer_kyc, public.complaints
to authenticated;

grant update (name, name_local, owner_name, owner_email, owner_phone, is_listed) on public.tenants to authenticated;
grant update (upi_id, business_details, settings, feature_flags, billing_cycle_start_day) on public.tenant_configs to authenticated;
grant update (notes) on public.memberships to authenticated;
grant insert, update, delete on public.tenant_users to authenticated;
