begin;
create table public.mpg_rooms (
 code text primary key, state jsonb not null, version bigint not null default 1,
 touched timestamptz not null default now()
);
create table public.mpg_signals(code text primary key references public.mpg_rooms on delete cascade, revision bigint not null default 1, members text[] not null);
alter table public.mpg_rooms enable row level security;
alter table public.mpg_signals enable row level security;
revoke all on public.mpg_rooms,public.mpg_signals from public,anon,authenticated;
grant select,insert,update,delete on public.mpg_rooms,public.mpg_signals to service_role;
grant select on public.mpg_signals to authenticated;
create policy member_notifications on public.mpg_signals for select to authenticated using ((select auth.uid())::text=any(members));
alter publication supabase_realtime add table public.mpg_signals;
create function public.mpg_commit(s jsonb, expected bigint, notify_clients boolean) returns boolean
language plpgsql security invoker set search_path='' as $$
declare v bigint;
begin
 if expected=0 then
  insert into public.mpg_rooms(code,state) values(s->>'code',s) on conflict do nothing returning version into v;
 else
  update public.mpg_rooms set state=s,version=version+1,touched=now() where code=s->>'code' and version=expected returning version into v;
 end if;
 if v is null then return false; end if;
 if notify_clients or expected=0 then
  insert into public.mpg_signals(code,revision,members)
  select s->>'code',v,array(select p->>'id' from jsonb_array_elements(s->'players') p where not (p->>'gone')::boolean)
  on conflict(code) do update set revision=excluded.revision,members=excluded.members;
 end if;
 return true;
end $$;
revoke all on function public.mpg_commit(jsonb,bigint,boolean) from public,anon,authenticated;
grant execute on function public.mpg_commit(jsonb,bigint,boolean) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('mpg-photos','mpg-photos',false,10485760,array['image/jpeg','image/gif','image/png','image/webp']);
-- Restrictive policy protects this bucket even if other application buckets have broad policies.
create policy mpg_edge_only on storage.objects as restrictive for all to anon,authenticated using (bucket_id<>'mpg-photos') with check (bucket_id<>'mpg-photos');
commit;
