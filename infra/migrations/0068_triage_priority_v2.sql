-- ============================================================================
-- 0068_triage_priority_v2.sql — P2 só para o que está sem resposta; áudios
--
-- Calibração depois dos primeiros 15 dias (23 P2 em 72 conversas, um terço):
--  - P2 só para conversa SEM RESPOSTA da equipe que pede algo: passou das 4
--    horas úteis, ou tem risco médio, ou exige escalonamento. Respondida, sai
--    do P2 (no máximo P3, no resumo semanal).
--  - Classificação com confiança baixa (ex.: áudio que não foi transcrito) não
--    gera aviso: no máximo P3.
--  - Áudios: o texto transcrito entra na mensagem e a conversa é classificada
--    de novo.
-- As conversas dos últimos 30 dias são recalculadas, sem novos avisos.
-- Idempotente. Aplicar DEPOIS da 0067.
-- ============================================================================

create or replace function public.triage_priority(e triage_episode)
returns text
language sql
stable
as $$
  select case
    when e.acao is null then null
    when e.gravidade = 'alta' or e.risco = 'alto' or e.queixa_formal then 'P1'
    when e.confianca <> 'baixa'
         and e.acao in ('pede_resposta', 'exige_escalonamento')
         and (e.last_school_at is null or e.last_school_at < e.last_family_at)
         and (e.acao = 'exige_escalonamento' or e.risco = 'medio'
              or public.business_minutes(e.last_family_at, now()) >= 240) then 'P2'
    when e.gravidade = 'atencao' or e.risco = 'medio'
         or e.assunto && array['convivencia', 'saude', 'socioemocional'] then 'P3'
    else null end
$$;

-- Texto do áudio (Worker, depois de transcrever). A conversa volta para a fila.
create or replace function public.triage_set_transcript(p_provider_id text, p_text text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare m record;
begin
  update triage_message set body = left('[áudio] ' || trim(coalesce(p_text, '')), 4000)
   where provider_id = p_provider_id and kind = 'audio' and body = '' and trim(coalesce(p_text, '')) <> ''
  returning episode_id, at into m;
  if m.episode_id is null then return false; end if;
  update triage_episode
     set classified_upto = case when classified_upto is null then null
                                else least(classified_upto, m.at - interval '1 second') end
   where id = m.episode_id;
  return true;
end$$;

revoke all on function public.triage_set_transcript(text, text) from public, anon, authenticated;
grant execute on function public.triage_set_transcript(text, text) to service_role;

-- Recalcula o que já existe com a regra nova (sem disparar avisos).
update triage_episode e set prioridade = public.triage_priority(e)
 where e.acao is not null and e.last_at > now() - interval '30 days';
