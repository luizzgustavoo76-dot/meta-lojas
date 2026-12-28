-- Aviso da meta do dia no celular (prévia: ainda NÃO aplicado no banco).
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
create policy "push: ver os meus"    on public.push_inscricoes for select using (user_id = auth.uid());
create policy "push: gravar os meus" on public.push_inscricoes for insert with check (user_id = auth.uid());
create policy "push: trocar os meus" on public.push_inscricoes for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "push: apagar os meus" on public.push_inscricoes for delete using (user_id = auth.uid());

-- 2) Todo dia às 7h30 (Brasília = 10h30 UTC) chama a função aviso-meta.
--    Precisa das extensões pg_cron e pg_net e do segredo do agendamento no cofre ('aviso_meta_cron').
-- select cron.schedule('aviso-meta-do-dia', '30 10 * * *', $$
--   select net.http_post(
--     url := 'https://chjderobmzdsumulxdwd.supabase.co/functions/v1/aviso-meta',
--     headers := jsonb_build_object('Content-Type','application/json',
--       'x-agendamento', (select decrypted_secret from vault.decrypted_secrets where name='aviso_meta_cron')),
--     body := '{}'::jsonb);
-- $$);
