-- Migration 012: Fix teacher review notification and audit inserts
-- Project: Faslawy 3 (axhfjaytznwzbbvqlrjq)
-- Safe: replaces two internal helper functions only; preserves all rows and tables.
-- Root cause: array concatenation with a scalar text value raised malformed-array-literal,
-- and the broad exception handler silently skipped optional notification/audit writes.

begin;

create or replace function private._safe_insert_audit_log(
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_entity text,
  p_entity_id uuid,
  p_metadata jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cols text[];
  v_insert_cols text[] := array[]::text[];
  v_insert_vals text[] := array[]::text[];
begin
  select array_agg(column_name::text)
    into v_cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'audit_logs';

  if v_cols is null then
    return;
  end if;

  if 'actor_id' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'actor_id');
    v_insert_vals := array_append(v_insert_vals, '$1');
  elsif 'actor_user_id' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'actor_user_id');
    v_insert_vals := array_append(v_insert_vals, '$1');
  end if;

  if 'actor_role' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'actor_role');
    v_insert_vals := array_append(v_insert_vals, '$2');
  end if;

  if 'action' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'action');
    v_insert_vals := array_append(v_insert_vals, '$3');
  end if;

  if 'entity' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'entity');
    v_insert_vals := array_append(v_insert_vals, '$4');
  elsif 'entity_type' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'entity_type');
    v_insert_vals := array_append(v_insert_vals, '$4');
  end if;

  if 'entity_id' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'entity_id');
    v_insert_vals := array_append(v_insert_vals, '$5');
  end if;

  if 'metadata' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'metadata');
    v_insert_vals := array_append(v_insert_vals, '$6');
  elsif 'details' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'details');
    v_insert_vals := array_append(v_insert_vals, '$6');
  end if;

  if coalesce(array_length(v_insert_cols, 1), 0) = 0 then
    return;
  end if;

  execute format(
    'insert into public.audit_logs (%s) values (%s)',
    array_to_string(v_insert_cols, ', '),
    array_to_string(v_insert_vals, ', ')
  ) using p_actor_id, p_actor_role, p_action, p_entity, p_entity_id, p_metadata;
exception
  when others then
    -- Optional audit writes must never break registration or review transactions.
    null;
end;
$$;

create or replace function private._safe_insert_notification(
  p_user_id uuid,
  p_title text,
  p_body text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cols text[];
  v_insert_cols text[] := array[]::text[];
  v_insert_vals text[] := array[]::text[];
begin
  select array_agg(column_name::text)
    into v_cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'notifications';

  if v_cols is null then
    return;
  end if;

  if 'user_id' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'user_id');
    v_insert_vals := array_append(v_insert_vals, '$1');
  elsif 'recipient_user_id' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'recipient_user_id');
    v_insert_vals := array_append(v_insert_vals, '$1');
  end if;

  if 'title' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'title');
    v_insert_vals := array_append(v_insert_vals, '$2');
  end if;

  if 'body' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'body');
    v_insert_vals := array_append(v_insert_vals, '$3');
  elsif 'message' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'message');
    v_insert_vals := array_append(v_insert_vals, '$3');
  end if;

  if 'is_read' = any(v_cols) then
    v_insert_cols := array_append(v_insert_cols, 'is_read');
    v_insert_vals := array_append(v_insert_vals, 'false');
  end if;

  if coalesce(array_length(v_insert_cols, 1), 0) = 0 then
    return;
  end if;

  execute format(
    'insert into public.notifications (%s) values (%s)',
    array_to_string(v_insert_cols, ', '),
    array_to_string(v_insert_vals, ', ')
  ) using p_user_id, p_title, p_body;
exception
  when others then
    -- Optional notifications must never break registration or review transactions.
    null;
end;
$$;

commit;
