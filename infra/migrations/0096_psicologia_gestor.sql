-- 0096_psicologia_gestor.sql — Gestor Master e Gestor também abrem a busca
-- ativa da psicologia (permissão psicologia:access, migration 0094).
-- Sem isto a permissão existe no editor de papéis, mas nenhum papel a tem.
-- Idempotente.
update role
   set permissions = permissions || '["psicologia:access"]'::jsonb
 where slug in ('master', 'gestor')
   and archived_at is null
   and not permissions @> '["psicologia:access"]'::jsonb;

-- Conferência: papéis com a permissão.
select name, slug from role where permissions @> '["psicologia:access"]'::jsonb order by name;
