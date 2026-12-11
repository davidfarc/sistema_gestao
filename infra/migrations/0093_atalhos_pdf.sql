-- 0093_atalhos_pdf.sql — Atalhos da tela Início também podem ser um PDF.
-- Aditiva e idempotente.
--
-- O PDF fica num bucket PRIVADO; quem abre é o servidor (rota /atalhos/<id>),
-- que confere o login e a organização antes de entregar o arquivo.
-- shortcut.file_path guarda o caminho no bucket; href aponta para a rota.

alter table shortcut add column if not exists file_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shortcut-files', 'shortcut-files', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

select (select count(*) from information_schema.columns
         where table_name = 'shortcut' and column_name = 'file_path') as coluna_ok,
       (select count(*) from storage.buckets where id = 'shortcut-files') as bucket_ok;
