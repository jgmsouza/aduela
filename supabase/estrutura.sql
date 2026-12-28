-- Gerador de Aduelas: cadastro, liberação e prazo de acesso.
-- Rodar uma vez no SQL Editor do Supabase.
begin;

create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  telefone text not null default '',
  organizacao text not null default '',
  situacao text not null default 'pendente' check (situacao in ('pendente', 'liberado', 'bloqueado')),
  valido_ate timestamptz,
  criado_em timestamptz not null default now()
);

create table public.administradores (
  id uuid primary key references auth.users (id) on delete cascade
);

alter table public.perfis enable row level security;
alter table public.administradores enable row level security;

-- Ninguém escreve direto nas tabelas pelo site.
revoke all on public.perfis from public, anon, authenticated;
revoke all on public.administradores from public, anon, authenticated;
grant select on public.perfis to authenticated;

create function privado.eh_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administradores a where a.id = auth.uid());
$$;
revoke all on function privado.eh_admin() from public, anon;
grant execute on function privado.eh_admin() to authenticated;

create policy "ve o proprio cadastro ou todos se admin" on public.perfis
  for select to authenticated
  using (id = (select auth.uid()) or (select privado.eh_admin()));

-- Todo cadastro novo nasce pendente e sem validade.
create function privado.novo_cadastro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome, email, telefone, organizacao)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'nome', ''), 120),
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'telefone', ''), 30),
    left(coalesce(new.raw_user_meta_data ->> 'organizacao', ''), 160)
  );
  return new;
end;
$$;
revoke all on function privado.novo_cadastro() from public, anon, authenticated;

create trigger ao_criar_usuario after insert on auth.users
  for each row execute function privado.novo_cadastro();

-- Situação de quem está logado, pela hora do servidor.
create function public.meu_acesso()
returns table (nome text, situacao text, valido_ate timestamptz, admin boolean)
language sql stable security definer set search_path = '' as $$
  select p.nome,
    case when p.situacao = 'liberado' and (p.valido_ate is null or p.valido_ate <= now())
      then 'vencido' else p.situacao end,
    p.valido_ate,
    privado.eh_admin()
  from public.perfis p where p.id = auth.uid();
$$;

create function public.listar_cadastros()
returns table (id uuid, nome text, email text, telefone text, organizacao text,
  situacao text, valido_ate timestamptz, criado_em timestamptz, admin boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  return query
    select p.id, p.nome, p.email, p.telefone, p.organizacao,
      case when p.situacao = 'liberado' and (p.valido_ate is null or p.valido_ate <= now())
        then 'vencido' else p.situacao end,
      p.valido_ate, p.criado_em,
      exists (select 1 from public.administradores a where a.id = p.id)
    from public.perfis p order by p.criado_em desc;
end;
$$;

create function public.liberar_acesso(usuario uuid, dias integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if dias is null or dias not in (7, 30) then
    raise exception 'Prazo inválido: use 7 ou 30 dias';
  end if;
  update public.perfis set situacao = 'liberado', valido_ate = now() + make_interval(days => dias)
  where id = usuario;
  if not found then raise exception 'Cadastro não encontrado'; end if;
end;
$$;

create function public.bloquear_acesso(usuario uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.eh_admin() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  update public.perfis set situacao = 'bloqueado', valido_ate = null where id = usuario;
  if not found then raise exception 'Cadastro não encontrado'; end if;
end;
$$;

revoke all on function public.meu_acesso() from public, anon;
revoke all on function public.listar_cadastros() from public, anon;
revoke all on function public.liberar_acesso(uuid, integer) from public, anon;
revoke all on function public.bloquear_acesso(uuid) from public, anon;
grant execute on function public.meu_acesso() to authenticated;
grant execute on function public.listar_cadastros() to authenticated;
grant execute on function public.liberar_acesso(uuid, integer) to authenticated;
grant execute on function public.bloquear_acesso(uuid) to authenticated;

commit;
