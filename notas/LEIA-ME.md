# Notas para o CD

App separado do Metas Loja, no mesmo endereço: https://luizzgustavoo76-dot.github.io/meta-lojas/notas/

- Login: mesmo e-mail e senha do Metas Loja (quem já entrou no Metas Loja neste aparelho entra direto).
- Acesso: gerente sempre; encarregado só com a opção **Envio de notas** marcada em Usuários e acessos (`perfis.apps` contém `envio_notas`, checado por `tem_app('envio_notas')` no banco).
- Dados: tabela `notas_docs` (coleção + id + JSON) no Supabase do Metas Loja, com RLS. Alterações parciais vão pela função `notas_atualizar` (mescla no banco, sem perder lançamentos simultâneos). Nomes de quem lançou: `notas_nomes`.
- `sbdb.js` faz a ponte entre o app e o Supabase; `app.js` é o app.
