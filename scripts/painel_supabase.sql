-- Tabela do painel (rodar uma vez no SQL Editor do projeto Supabase).
create table if not exists public.eventos (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  tipo text not null,          -- consulta | erro | dxf
  bairro text,
  zona text,
  modo text,                   -- endereco | indice
  erro text,
  cindacta_falhou boolean not null default false,
  desenho_falhou boolean not null default false,
  lat numeric(5,2),            -- arredondado, ~1 km
  lon numeric(5,2),
  dispositivo text
);
create index if not exists eventos_ts on public.eventos (ts desc);

-- Ligado sem nenhuma regra: a chave pública não lê nem escreve. Só a chave secreta do servidor.
alter table public.eventos enable row level security;
