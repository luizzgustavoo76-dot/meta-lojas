-- Aviso da meta do dia no celular (aplicado em 28/12/2026 como migração "aviso_meta_do_dia").
-- 1) Aparelhos que pediram o aviso. Cada usuário só vê, grava e apaga os dele.
create table if not exists public.push_inscricoes (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  aparelho   text,
  criado_em  timestamptz not null default now(),
  ultimo_envio timestamptz
);
alter table public.push_inscricoes enable row level security;
drop policy if exists "push: ver os meus" on public.push_inscricoes;
drop policy if exists "push: gravar os meus" on public.push_inscricoes;
drop policy if exists "push: trocar os meus" on public.push_inscricoes;
drop policy if exists "push: apagar os meus" on public.push_inscricoes;
create policy "push: ver os meus"    on public.push_inscricoes for select to authenticated using (user_id = auth.uid());
create policy "push: gravar os meus" on public.push_inscricoes for insert to authenticated with check (user_id = auth.uid());
create policy "push: trocar os meus" on public.push_inscricoes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "push: apagar os meus" on public.push_inscricoes for delete to authenticated using (user_id = auth.uid());

-- 2) Segredo do agendamento: criado no próprio banco, guardado no cofre. Só o servidor confere.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'aviso_meta_cron') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'aviso_meta_cron', 'Segredo do agendamento do aviso da meta do dia');
  end if;
end $$;
create or replace function public.aviso_meta_cron_ok(p text) returns boolean
language sql security definer set search_path = '' as $$
  select coalesce(p <> '' and p = (select decrypted_secret from vault.decrypted_secrets where name = 'aviso_meta_cron'), false);
$$;
revoke all on function public.aviso_meta_cron_ok(text) from public, anon, authenticated;
grant execute on function public.aviso_meta_cron_ok(text) to service_role;

-- 3) Todo dia às 8h30 de Brasília (11h30 UTC).
select cron.unschedule('aviso-meta-do-dia') where exists (select 1 from cron.job where jobname = 'aviso-meta-do-dia');
select cron.schedule('aviso-meta-do-dia', '30 11 * * *', $c$
  select net.http_post(
    url := 'https://chjderobmzdsumulxdwd.supabase.co/functions/v1/aviso-meta',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-agendamento', (select decrypted_secret from vault.decrypted_secrets where name = 'aviso_meta_cron')),
    body := '{}'::jsonb);
$c$);
