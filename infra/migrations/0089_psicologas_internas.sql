-- 0089_psicologas_internas.sql — Psicólogas passam a ser usuárias internas. Idempotente.
--
-- As psicólogas entram com e-mail de fora do domínio da escola, então o
-- sistema as cadastrou como "externas" no primeiro acesso. Usuário externo não
-- pode receber o acesso a Novos alunos (dados das famílias). Aqui, quem está
-- cadastrada como psicóloga ativa na Central de Agendamentos passa a ser
-- interna, e a equipe pode marcar o acesso a Novos alunos em Usuários.
-- O que cada uma vê nos pipelines continua dependendo do papel e dos acessos
-- marcados; papéis de gestão (usuários, papéis) seguem só para o domínio.

update app_user u
   set is_internal = true, updated_at = now()
  from anamnese."Psychologist" p
 where lower(p.email) = lower(u.email)
   and p.active and p."deletedAt" is null
   and u.archived_at is null
   and u.is_internal = false;

-- Conferência: psicólogas e como ficaram.
select p.name as psicologa, u.email,
       case when u.is_internal then 'interna' when u.id is null then 'ainda sem login no sistema' else 'externa' end as situacao
  from anamnese."Psychologist" p
  left join app_user u on lower(u.email) = lower(p.email)
 where p.active and p."deletedAt" is null
 order by p.name;
