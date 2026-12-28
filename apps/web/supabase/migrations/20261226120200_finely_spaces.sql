-- A budget shared by a few people: friends on a trip, flatmates, partners. Nothing of a member's own accounts is visible to the others.
create table finely.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  color text not null default '#257de0' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  monthly_limit bigint check (monthly_limit > 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- A member who leaves stays as a row, so old expenses keep their names. Deleting the login only clears user_id.
create table finely.space_members (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references finely.spaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 80),
  owner boolean not null default false,
  joined_at timestamptz not null default timezone('utc', now()),
  left_at timestamptz,
  unique (space_id, user_id)
);
create index space_members_user_id_idx on finely.space_members(user_id);

create table finely.space_invites (
  space_id uuid primary key references finely.spaces(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null
);

-- An expense is split evenly between the members in `split`. A settlement is money one member handed to one other.
create table finely.space_expenses (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references finely.spaces(id) on delete cascade,
  kind text not null default 'expense' check (kind in ('expense', 'settlement')),
  paid_by uuid not null references finely.space_members(id) on delete cascade,
  split uuid[] not null check (cardinality(split) between 1 and 30),
  amount bigint not null check (amount > 0),
  occurred_on date not null default current_date,
  note text not null default '' check (char_length(note) <= 1000),
  created_by uuid references finely.space_members(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (kind = 'expense' or (cardinality(split) = 1 and split[1] <> paid_by))
);
create index space_expenses_order_idx on finely.space_expenses(space_id, occurred_on desc, created_at desc, id);
create index space_expenses_paid_by_idx on finely.space_expenses(paid_by);
create index space_expenses_created_by_idx on finely.space_expenses(created_by);

create trigger spaces_updated_at before update on finely.spaces for each row execute function finely.set_updated_at();
create trigger space_expenses_updated_at before update on finely.space_expenses for each row execute function finely.set_updated_at();

-- Definer functions, because a policy on space_members cannot read space_members itself.
create function finely.finely_my_spaces(p_owned boolean default false)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select space_id from finely.space_members where user_id = auth.uid() and left_at is null and (owner or not p_owned);
$$;
create function finely.finely_my_memberships()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from finely.space_members where user_id = auth.uid() and left_at is null;
$$;

create function finely.finely_check_space_expense()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.created_by = (select id from finely.space_members where space_id = new.space_id and user_id = auth.uid() and left_at is null); end if;
  if exists (select 1 from unnest(new.split || new.paid_by) as x(id) where not exists (select 1 from finely.space_members m where m.id = x.id and m.space_id = new.space_id))
    or cardinality(new.split) <> (select count(distinct x) from unnest(new.split) x) then
    raise exception 'finely: members of another space' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger space_expenses_check before insert or update of paid_by, split on finely.space_expenses for each row execute function finely.finely_check_space_expense();

-- The last one out closes the space; an owner who leaves, or whose login is deleted, hands it to the longest member.
create function finely.finely_member_leaves()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null and new.left_at is null then new.left_at = now(); end if;
  if new.left_at is not null then new.owner = false; end if;
  return new;
end;
$$;
create function finely.finely_member_left()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from finely.space_members where space_id = new.space_id and left_at is null) then delete from finely.spaces where id = new.space_id;
  elsif old.owner then update finely.space_members set owner = true where id = (select id from finely.space_members where space_id = new.space_id and left_at is null order by joined_at, id limit 1);
  end if;
  return null;
end;
$$;
create trigger space_members_leave before update of user_id, left_at on finely.space_members for each row execute function finely.finely_member_leaves();
create trigger space_members_left after update of user_id, left_at on finely.space_members for each row when (old.left_at is null and new.left_at is not null) execute function finely.finely_member_left();

alter table finely.spaces enable row level security;
alter table finely.space_members enable row level security;
alter table finely.space_invites enable row level security;
alter table finely.space_expenses enable row level security;
grant select, update (name, color, monthly_limit), delete on finely.spaces to authenticated;
grant select on finely.space_members to authenticated;
grant select, insert, update (paid_by, split, amount, occurred_on, note), delete on finely.space_expenses to authenticated;

create policy finely_select_spaces on finely.spaces for select to authenticated using (id in (select finely.finely_my_spaces()));
create policy finely_update_spaces on finely.spaces for update to authenticated using (id in (select finely.finely_my_spaces(true))) with check (id in (select finely.finely_my_spaces(true)));
create policy finely_delete_spaces on finely.spaces for delete to authenticated using (id in (select finely.finely_my_spaces(true)));
create policy finely_select_space_members on finely.space_members for select to authenticated using (space_id in (select finely.finely_my_spaces()));
create policy finely_select_space_expenses on finely.space_expenses for select to authenticated using (space_id in (select finely.finely_my_spaces()));
create policy finely_insert_space_expenses on finely.space_expenses for insert to authenticated with check (space_id in (select finely.finely_my_spaces()));
-- An entry is changed by whoever wrote it, or by the owner of the space.
create policy finely_update_space_expenses on finely.space_expenses for update to authenticated using (created_by in (select finely.finely_my_memberships()) or space_id in (select finely.finely_my_spaces(true))) with check (space_id in (select finely.finely_my_spaces()));
create policy finely_delete_space_expenses on finely.space_expenses for delete to authenticated using (created_by in (select finely.finely_my_memberships()) or space_id in (select finely.finely_my_spaces(true)));
do $$
declare table_name text;
begin
  foreach table_name in array array['spaces', 'space_members', 'space_expenses'] loop
    execute format('create policy %I on finely.%I as restrictive for all to authenticated using ((select finely.finely_session_active())) with check ((select finely.finely_session_active()))', 'finely_active_session_' || table_name, table_name);
  end loop;
end;
$$;

-- Everything that changes membership goes through these, never through the tables.
create function finely.finely_member_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select left(nullif(trim(display_name), ''), 80) from finely.profiles where id = auth.uid()), 'بدون نام');
$$;

create function finely.finely_create_space(p_name text, p_color text, p_monthly_limit bigint default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null or not finely.finely_session_active() then raise exception 'finely: no session' using errcode = '42501'; end if;
  if (select count(*) from finely.finely_my_spaces()) >= 50 then raise exception 'finely: too many spaces' using errcode = 'FN001'; end if;
  insert into finely.spaces(name, color, monthly_limit) values (p_name, p_color, p_monthly_limit) returning id into new_id;
  insert into finely.space_members(space_id, user_id, name, owner) values (new_id, auth.uid(), finely.finely_member_name(), true);
  return new_id;
end;
$$;

-- Making a new link ends the old one.
create function finely.finely_invite_to_space(p_space uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare new_code text = replace(gen_random_uuid()::text, '-', '');
begin
  if not finely.finely_session_active() or p_space not in (select finely.finely_my_spaces(true)) then raise exception 'finely: not the owner' using errcode = '42501'; end if;
  insert into finely.space_invites(space_id, code, expires_at) values (p_space, new_code, now() + interval '7 days')
  on conflict (space_id) do update set code = excluded.code, expires_at = excluded.expires_at;
  return new_code;
end;
$$;

create function finely.finely_preview_invite(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'members', (select count(*) from finely.space_members m where m.space_id = s.id and m.left_at is null), 'joined', s.id in (select finely.finely_my_spaces()))
  from finely.space_invites i join finely.spaces s on s.id = i.space_id
  where i.code = p_code and i.expires_at > now() and finely.finely_session_active();
$$;

create function finely.finely_join_space(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if auth.uid() is null or not finely.finely_session_active() then raise exception 'finely: no session' using errcode = '42501'; end if;
  -- The lock makes two people joining at once count each other.
  select s.id into target from finely.space_invites i join finely.spaces s on s.id = i.space_id where i.code = p_code and i.expires_at > now() for update of s;
  if target is null then raise exception 'finely: invite is over' using errcode = 'FN002'; end if;
  if target in (select finely.finely_my_spaces()) then return target; end if;
  if (select count(*) from finely.space_members where space_id = target and left_at is null) >= 30 then raise exception 'finely: space is full' using errcode = 'FN003'; end if;
  insert into finely.space_members(space_id, user_id, name) values (target, auth.uid(), finely.finely_member_name())
  on conflict (space_id, user_id) do update set left_at = null, owner = false, name = excluded.name;
  return target;
end;
$$;

-- Leaving, or being removed by the owner. Removing someone also ends the open invite, which they may still have.
create function finely.finely_end_membership(p_member uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare member finely.space_members;
begin
  select * into member from finely.space_members where id = p_member and left_at is null for update;
  if member.id is null then return; end if;
  if not finely.finely_session_active() or (member.user_id is distinct from auth.uid() and member.space_id not in (select finely.finely_my_spaces(true))) then raise exception 'finely: not allowed' using errcode = '42501'; end if;
  if member.user_id is distinct from auth.uid() then delete from finely.space_invites where space_id = member.space_id; end if;
  update finely.space_members set left_at = now() where id = member.id;
end;
$$;

-- Every space of the caller with what each member paid and is owed. A positive net means the others owe them.
create function finely.finely_spaces(p_from date, p_to date)
returns jsonb language sql stable set search_path = '' as $$
  with parts as (
    select space_id, paid_by as member_id, amount as net, case kind when 'expense' then amount else 0 end as paid from finely.space_expenses
    union all
    -- The rial that do not divide evenly go to the first members of the split.
    select e.space_id, s.member_id, -(e.amount / cardinality(e.split) + case when s.position <= e.amount % cardinality(e.split) then 1 else 0 end), 0
    from finely.space_expenses e, unnest(e.split) with ordinality as s(member_id, position)
  ), nets as (select member_id, sum(net) as net, sum(paid) as paid from parts group by member_id)
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color, 'monthly_limit', s.monthly_limit,
    'spent', (select coalesce(sum(e.amount), 0) from finely.space_expenses e where e.space_id = s.id and e.kind = 'expense' and e.occurred_on between p_from and p_to),
    'members', (select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'owner', m.owner, 'me', m.user_id is not distinct from auth.uid() and m.user_id is not null, 'left', m.left_at is not null, 'net', coalesce(n.net, 0), 'paid', coalesce(n.paid, 0)) order by m.joined_at, m.id)
      from finely.space_members m left join nets n on n.member_id = m.id where m.space_id = s.id)
  ) order by s.created_at, s.id), '[]') from finely.spaces s;
$$;

do $$
declare signature text;
begin
  foreach signature in array array['finely_my_spaces(boolean)', 'finely_my_memberships()', 'finely_create_space(text, text, bigint)', 'finely_invite_to_space(uuid)', 'finely_preview_invite(text)', 'finely_join_space(text)', 'finely_end_membership(uuid)', 'finely_spaces(date, date)'] loop
    execute format('revoke all on function finely.%s from public', signature);
    execute format('grant execute on function finely.%s to authenticated', signature);
  end loop;
end;
$$;
revoke all on function finely.finely_member_name() from public;
revoke all on function finely.finely_check_space_expense() from public;
revoke all on function finely.finely_member_leaves() from public;
revoke all on function finely.finely_member_left() from public;

notify pgrst, 'reload schema';
