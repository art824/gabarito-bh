-- Central do Gabarito: tabela de eventos anônimos (rodar uma vez no SQL Editor do Supabase).
-- O site grava com a chave SECRETA (variável SUPABASE_KEY no Render). A chave pública NÃO grava nem lê.
-- Só o dono, logado na Central, lê. Troque <EMAIL_DO_DONO> antes de rodar (não versionar o e-mail).
create table if not exists public.eventos (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  tipo text not null check (tipo in ('consulta','erro','dxf','visita','acao')),
  bairro text check (length(bairro) <= 80),
  zona text check (length(zona) <= 40),
  modo text check (length(modo) <= 20),
  erro text check (length(erro) <= 60),
  cindacta_falhou boolean not null default false,
  desenho_falhou boolean not null default false,
  lat numeric(5,2) check (lat between -20.3 and -19.6),   -- arredondado, ~1 km
  lon numeric(5,2) check (lon between -44.3 and -43.7),
  dispositivo text check (dispositivo in ('celular','computador')),
  pagina text check (length(pagina) <= 60),
  origem text check (length(origem) <= 80),               -- só o domínio de onde veio
  visitante text check (length(visitante) <= 16),         -- código que troca todo dia
  acao text check (length(acao) <= 40)
);
create index if not exists eventos_ts on public.eventos (ts desc);
create index if not exists eventos_tipo_ts on public.eventos (tipo, ts desc);
alter table public.eventos enable row level security;

grant usage on schema public to anon, authenticated;
revoke all on public.eventos from anon, authenticated;
grant select on public.eventos to authenticated;

drop policy if exists "site grava" on public.eventos;

drop policy if exists "dono le" on public.eventos;
create policy "dono le" on public.eventos for select to authenticated
  using (lower(auth.jwt() ->> 'email') = '<EMAIL_DO_DONO>');
