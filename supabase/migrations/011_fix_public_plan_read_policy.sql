-- Migration 011: Fix public plan catalog reads
-- Project: Faslawy 3 (axhfjaytznwzbbvqlrjq)
-- Safe and idempotent: changes policies only; preserves all rows and tables.

begin;

drop policy if exists "plans_select_published" on public.plans;

create policy "plans_select_published"
on public.plans
for select
to anon, authenticated
using (is_active and is_public);

create policy "plans_select_super_admin"
on public.plans
for select
to authenticated
using (private.current_is_super_admin());

commit;
