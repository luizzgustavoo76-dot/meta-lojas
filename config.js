// Configuração do Supabase do site Metas Loja.
// A chave "anon public" pode ficar aqui: quem protege os dados são as regras do banco (RLS).
// NUNCA coloque a chave "service_role" neste arquivo.
window.METAS_CONFIG = {
  url: 'https://chjderobmzdsumulxdwd.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNoamRlcm9ibXpkc3VtdWx4ZHdkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ1MDk1MTksImV4cCI6MjExMDA4NTUxOX0.4pg7ugR4dy9FKO-39Ve-QSf-PdIsOz5jVLPwKWrY5io'
};
// Telas escondidas a pedido do gerente (18/12/2026). Os dados continuam no banco; para voltar a mostrar, troque para false.
window.METAS_OCULTAR = { planoAcao: true, metasDepartamento: true };
