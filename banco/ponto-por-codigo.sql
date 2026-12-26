-- Ponto pelo código do relógio (26/12/2026). Rodar UMA vez, logo depois de publicar o ponto.js novo.
-- A função codigos_ponto e a chave no cofre já foram criadas antes (migração "codigos_ponto").
-- 1) trava: versão antiga do site aberta num computador não consegue mais salvar o número
create or replace function public.ponto_sem_numero() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.pis ~ '^\s*[0-9]{11,14}\s*$' then
    raise exception 'Versão antiga do site: atualize a página. O ponto agora é salvo pelo código, sem o PIS/CPF.';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['ponto_funcionarios','ponto_batidas','ponto_justificativas','ponto_escala','ponto_nomes_escala'] loop
    execute format('drop trigger if exists ponto_sem_numero on public.%I', t);
    execute format('create trigger ponto_sem_numero before insert or update of pis on public.%I for each row execute function public.ponto_sem_numero()', t);
  end loop;
end $$;
-- 2) troca os números já guardados pelo código (tudo junto: ou troca tudo, ou nada)
do $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'codigo_ponto';
  if k is null then raise exception 'chave do ponto não encontrada'; end if;
  create temp table _m on commit drop as
    select velho, 'c' || left(encode(extensions.hmac(ltrim(regexp_replace(velho, '\D', '', 'g'), '0'), k, 'sha256'), 'hex'), 15) as novo
    from (select pis as velho from public.ponto_funcionarios union select pis from public.ponto_escala
          union select pis from public.ponto_nomes_escala union select pis from public.ponto_justificativas) x
    where velho ~ '^\s*[0-9]{11,14}\s*$';
  alter table public.ponto_funcionarios disable trigger ponto_sem_numero;
  insert into public.ponto_funcionarios (pis, nome, aprendiz, atualizado_em)
    select m.novo, f.nome, f.aprendiz, f.atualizado_em from public.ponto_funcionarios f join _m m on m.velho = f.pis
    on conflict (pis) do nothing;
  update public.ponto_batidas b set pis = m.novo from _m m where b.pis = m.velho;
  update public.ponto_justificativas j set pis = m.novo from _m m where j.pis = m.velho;
  update public.ponto_escala e set pis = m.novo from _m m where e.pis = m.velho;
  update public.ponto_nomes_escala n set pis = m.novo from _m m where n.pis = m.velho;
  delete from public.ponto_funcionarios f using _m m where f.pis = m.velho;
  alter table public.ponto_funcionarios enable trigger ponto_sem_numero;
end $$;
