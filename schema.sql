-- MyWylo QR Loyalty MVP
-- Run once in the Supabase SQL Editor for a new project.
-- Customer-facing endpoints use the service-role key on the server only.
-- Staff stamp approval uses an authenticated, atomic database function.

create extension if not exists pgcrypto;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  stamp_threshold integer not null default 10 check (stamp_threshold between 2 and 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.business_customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone_e164 text not null check (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  birthday date,
  total_stamps bigint not null default 0 check (total_stamps >= 0),
  current_stamps integer not null default 0 check (current_stamps >= 0),
  rewards_available integer not null default 0 check (rewards_available >= 0),
  created_at timestamptz not null default now(),
  unique (business_id, phone_e164),
  unique (id, business_id)
);
create index if not exists business_customers_business_idx on public.business_customers(business_id);

create table if not exists public.customer_sessions (
  id uuid primary key default gen_random_uuid(),
  business_customer_id uuid not null references public.business_customers(id) on delete cascade,
  session_hash text not null unique check (char_length(session_hash) = 64),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists customer_sessions_lookup_idx on public.customer_sessions(session_hash, expires_at) where revoked_at is null;

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'staff' check (role in ('owner', 'manager', 'staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (auth_user_id)
);
create index if not exists employees_auth_user_idx on public.employees(auth_user_id) where is_active;

create table if not exists public.stamp_tokens (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  business_customer_id uuid not null,
  token_hash text not null unique check (char_length(token_hash) = 64),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  invalidated_at timestamptz,
  consumed_by_employee_id uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  check (not (consumed_at is not null and invalidated_at is not null)),
  foreign key (business_customer_id, business_id) references public.business_customers(id, business_id) on delete cascade
);
create index if not exists stamp_tokens_customer_idx on public.stamp_tokens(business_customer_id, created_at desc);

create table if not exists public.stamp_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  business_customer_id uuid not null,
  token_id uuid not null unique references public.stamp_tokens(id),
  employee_id uuid not null references public.employees(id),
  created_at timestamptz not null default now(),
  foreign key (business_customer_id, business_id) references public.business_customers(id, business_id) on delete cascade
);
create index if not exists stamp_transactions_customer_idx on public.stamp_transactions(business_customer_id, created_at desc);

-- No client has direct table access in this MVP. The Next.js server uses service_role
-- for customer/session operations; authorised staff use the protected RPC below.
alter table public.businesses enable row level security;
alter table public.business_customers enable row level security;
alter table public.customer_sessions enable row level security;
alter table public.employees enable row level security;
alter table public.stamp_tokens enable row level security;
alter table public.stamp_transactions enable row level security;

create or replace function public.register_business_customer(
  p_business_id uuid,
  p_full_name text,
  p_phone_e164 text,
  p_birthday date,
  p_session_hash text,
  p_session_expires_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer_id uuid;
begin
  if char_length(p_session_hash) <> 64 or p_session_expires_at <= now() or p_session_expires_at > now() + interval '181 days' then
    raise exception 'Invalid customer session details';
  end if;
  if not exists (select 1 from public.businesses where id = p_business_id and is_active = true) then
    raise exception 'Business is unavailable';
  end if;
  insert into public.business_customers (business_id, full_name, phone_e164, birthday)
  values (p_business_id, trim(p_full_name), p_phone_e164, p_birthday)
  returning id into v_customer_id;

  insert into public.customer_sessions (business_customer_id, session_hash, expires_at)
  values (v_customer_id, p_session_hash, p_session_expires_at);

  return v_customer_id;
end;
$$;
revoke all on function public.register_business_customer(uuid, text, text, date, text, timestamptz) from public, anon, authenticated;
grant execute on function public.register_business_customer(uuid, text, text, date, text, timestamptz) to service_role;

create or replace function public.issue_stamp_token(
  p_business_customer_id uuid,
  p_business_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token_id uuid;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' or p_expires_at <= now() or p_expires_at > now() + interval '90 seconds' then
    raise exception 'Invalid temporary token details';
  end if;
  -- Lock the customer's record so simultaneous page loads cannot leave two live tokens.
  perform 1 from public.business_customers
    where id = p_business_customer_id and business_id = p_business_id
    for update;
  if not found then raise exception 'Customer not found for this business'; end if;

  update public.stamp_tokens
    set invalidated_at = now()
    where business_customer_id = p_business_customer_id
      and consumed_at is null and invalidated_at is null;

  insert into public.stamp_tokens (business_id, business_customer_id, token_hash, expires_at)
  values (p_business_id, p_business_customer_id, p_token_hash, p_expires_at)
  returning id into v_token_id;
  return v_token_id;
end;
$$;
revoke all on function public.issue_stamp_token(uuid, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.issue_stamp_token(uuid, uuid, text, timestamptz) to service_role;

create or replace function public.redeem_stamp_token(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee public.employees%rowtype;
  v_token public.stamp_tokens%rowtype;
  v_customer public.business_customers%rowtype;
  v_threshold integer;
  v_new_current integer;
  v_new_rewards integer;
  v_unlocked boolean;
begin
  if auth.uid() is null then raise exception 'Not authorised'; end if;

  select * into v_employee
    from public.employees
    where auth_user_id = auth.uid() and is_active = true
    limit 1;
  if not found then raise exception 'Not authorised'; end if;

  -- Row lock + token_id unique constraint make concurrent/replayed scans single-use.
  select * into v_token
    from public.stamp_tokens
    where token_hash = p_token_hash
    for update;
  if not found then raise exception 'QR invalid or not found'; end if;
  if v_token.consumed_at is not null then raise exception 'QR already used'; end if;
  if v_token.invalidated_at is not null then raise exception 'QR invalid'; end if;
  if v_token.expires_at <= now() then
    update public.stamp_tokens set invalidated_at = now() where id = v_token.id;
    raise exception 'QR expired';
  end if;
  if v_token.business_id <> v_employee.business_id then raise exception 'Not authorised for this business'; end if;
  select stamp_threshold into v_threshold from public.businesses where id = v_token.business_id and is_active = true;
  if not found then raise exception 'Business is unavailable'; end if;

  update public.stamp_tokens
    set consumed_at = now(), consumed_by_employee_id = v_employee.id
    where id = v_token.id and consumed_at is null and invalidated_at is null;
  if not found then raise exception 'QR already used'; end if;

  insert into public.stamp_transactions (business_id, business_customer_id, token_id, employee_id)
  values (v_token.business_id, v_token.business_customer_id, v_token.id, v_employee.id);

  select * into v_customer
    from public.business_customers
    where id = v_token.business_customer_id
    for update;

  v_unlocked := (v_customer.current_stamps + 1 >= v_threshold);
  if v_unlocked then
    v_new_current := 0;
    v_new_rewards := v_customer.rewards_available + 1;
  else
    v_new_current := v_customer.current_stamps + 1;
    v_new_rewards := v_customer.rewards_available;
  end if;

  update public.business_customers
    set total_stamps = total_stamps + 1,
        current_stamps = v_new_current,
        rewards_available = v_new_rewards
    where id = v_customer.id
    returning * into v_customer;

  return jsonb_build_object(
    'customer_name', v_customer.full_name,
    'current_stamps', v_customer.current_stamps,
    'total_stamps', v_customer.total_stamps,
    'rewards_available', v_customer.rewards_available,
    'stamp_threshold', v_threshold,
    'reward_unlocked', v_unlocked
  );
end;
$$;
revoke all on function public.redeem_stamp_token(text) from public, anon;
grant execute on function public.redeem_stamp_token(text) to authenticated;

-- Demo café. Edit the name and slug before production.
insert into public.businesses (name, slug, stamp_threshold)
values ('MyWylo Demo Café', 'demo-cafe', 10)
on conflict (slug) do nothing;

-- To add a staff member:
-- 1) Create the staff user in Supabase Authentication > Users (email/password).
-- 2) Copy that user's UUID and the demo business UUID, then run:
-- insert into public.employees (business_id, auth_user_id, full_name, role)
-- select b.id, 'AUTH-USER-UUID-HERE'::uuid, 'Cafe Manager', 'manager'
-- from public.businesses b where b.slug = 'demo-cafe';
