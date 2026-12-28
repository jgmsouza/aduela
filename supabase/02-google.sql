-- Entrar com Google: aproveita o nome da conta e deixa a pessoa completar telefone e prefeitura.
-- Rodar uma vez, depois de estrutura.sql.
begin;

create or replace function privado.novo_cadastro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome, email, telefone, organizacao)
  values (
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 120),
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'telefone', ''), 30),
    left(coalesce(new.raw_user_meta_data ->> 'organizacao', ''), 160)
  );
  return new;
end;
$$;

-- Só preenche o próprio cadastro, e só enquanto faltar dado. Não toca em situação nem validade.
create function public.completar_cadastro(telefone text, organizacao text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if completar_cadastro.telefone is null or completar_cadastro.telefone !~ '^\(\d{2}\) \d{4,5}-\d{4}$' then
    raise exception 'Telefone inválido';
  end if;
  if length(trim(coalesce(completar_cadastro.organizacao, ''))) not between 2 and 160 then
    raise exception 'Organização inválida';
  end if;
  update public.perfis p
  set telefone = completar_cadastro.telefone, organizacao = trim(completar_cadastro.organizacao)
  where p.id = auth.uid() and (p.telefone = '' or p.organizacao = '');
end;
$$;
revoke all on function public.completar_cadastro(text, text) from public, anon;
grant execute on function public.completar_cadastro(text, text) to authenticated;

drop function public.meu_acesso();
create function public.meu_acesso()
returns table (nome text, situacao text, valido_ate timestamptz, admin boolean, incompleto boolean)
language sql stable security definer set search_path = '' as $$
  select p.nome,
    case when p.situacao = 'liberado' and (p.valido_ate is null or p.valido_ate <= now())
      then 'vencido' else p.situacao end,
    p.valido_ate,
    privado.eh_admin(),
    p.telefone = '' or p.organizacao = ''
  from public.perfis p where p.id = auth.uid();
$$;
revoke all on function public.meu_acesso() from public, anon;
grant execute on function public.meu_acesso() to authenticated;

commit;
