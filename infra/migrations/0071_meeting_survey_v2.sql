-- ============================================================================
-- 0071_meeting_survey_v2.sql — Pesquisa de satisfação no formato da escola
--
-- As perguntas passam a ser as do formulário que a escola já usava (Google
-- Forms "Pesquisa de Satisfação | Atendimento Eccoprime"): demanda resolvida
-- (sim / em parte / não) e justificativa, satisfação com o encaminhamento (0–10),
-- satisfação com o atendimento (0–10), recomendação (0–10, NPS) e o porquê.
-- Segmento e quem atendeu não são perguntados: vêm do card da reunião.
-- Só troca o texto do comentário gravado no card. Idempotente.
-- ============================================================================

create or replace function public.meeting_survey_answer(p_token text, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare s record; v_text text; a jsonb := coalesce(p_answers, '{}'::jsonb);
begin
  select m.*, b.survey_config as cfg into s
    from meeting_survey m join card c on c.id = m.card_id join board b on b.id = c.board_id
   where m.token = p_token and length(coalesce(p_token, '')) = 64;
  if s.id is null then return jsonb_build_object('erro', 'link inválido'); end if;
  if s.status = 'respondida' then return jsonb_build_object('erro', 'já respondida'); end if;
  if s.status <> 'enviada' then return jsonb_build_object('erro', 'pesquisa encerrada'); end if;

  update meeting_survey set status = 'respondida', answered_at = now(), answers = a where id = s.id;
  v_text := concat_ws(E'\n',
    format('Pesquisa de satisfação respondida por %s:', s.participant),
    format('Demanda resolvida? %s', coalesce(a->>'resolvido', '-')),
    case when coalesce(a->>'justificativa', '') <> '' then 'Justificativa: ' || (a->>'justificativa') end,
    case when a ? 'nota_encaminhamento' then format('Satisfação com o encaminhamento: %s/10', a->>'nota_encaminhamento') end,
    case when a ? 'nota_atendimento' then format('Satisfação com o atendimento: %s/10', a->>'nota_atendimento') end,
    case when a ? 'recomendacao' then format('Recomendaria a escola: %s/10', a->>'recomendacao') end,
    case when coalesce(a->>'porque', '') <> '' then 'Por quê: ' || (a->>'porque') end,
    -- Formato antigo (nota de 1 a 5), para respostas de links já enviados.
    case when a ? 'nota' then format('Nota: %s de 5', a->>'nota') end,
    case when coalesce(a->>'comentario', '') <> '' then 'Comentário: ' || (a->>'comentario') end);
  insert into comment (organization_id, card_id, author_id, body)
  values (s.organization_id, s.card_id, s.confirmed_by, left(v_text, 4000));
  return jsonb_build_object('ok', true, 'card_id', s.card_id, 'confirmed_by', s.confirmed_by,
                            'etapa_recebido', s.cfg->>'done_stage_id');
end$$;

revoke all on function public.meeting_survey_answer(text, jsonb) from public, anon, authenticated;
grant execute on function public.meeting_survey_answer(text, jsonb) to service_role;
