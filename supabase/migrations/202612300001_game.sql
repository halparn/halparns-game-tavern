create schema if not exists tavern_private;
revoke all on schema tavern_private from public, anon, authenticated;
create table tavern_private.config (id boolean primary key default true check(id), digest text not null);
create table tavern_private.rooms (code text primary key, revision bigint not null, state jsonb not null);
alter table tavern_private.rooms enable row level security;
alter table tavern_private.config enable row level security;

-- One conditional write wins when multiple phones buzz at the same revision.
create function public.tavern_room(secret text, room_code text, expected bigint default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if not exists (select 1 from tavern_private.config where digest = encode(sha256(convert_to(secret,'UTF8')),'hex')) then
    raise insufficient_privilege;
  end if;
  if payload is null then
    select jsonb_build_object('rev',revision,'game',state) into result from tavern_private.rooms where code=room_code;
    return coalesce(result,'{}'::jsonb);
  end if;
  if expected = -1 then
    insert into tavern_private.rooms values(room_code,0,payload) on conflict do nothing;
  else
    update tavern_private.rooms set state=payload, revision=revision+1 where code=room_code and revision=expected;
  end if;
  return jsonb_build_object('ok',found);
end $$;
revoke all on function public.tavern_room(text,text,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.tavern_room(text,text,bigint,jsonb) to anon;
