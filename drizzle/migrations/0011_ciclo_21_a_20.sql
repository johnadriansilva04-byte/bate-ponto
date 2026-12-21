-- ============================================================================
-- 0011: nota da versao 1.2.0 — ciclo de 21 a 20 e PDF do historico.
--
-- O historico deixou de ser contado pelo mes do calendario e passou a usar o
-- ciclo de fechamento combinado com o titular: do dia 21 do mes anterior ao dia
-- 20 deste mes. O dia 20 fecha, o 21 abre o ciclo novo, sem dia contado duas
-- vezes. A partir do dia 21 o ciclo esta completo e o botao ENVIAR HISTORICO
-- gera um PDF do ciclo e abre o compartilhamento do celular para mandar no
-- WhatsApp (5548988315910).
--
-- Nao ha mudanca de estrutura: nenhuma coluna, funcao ou trigger muda, e a
-- impressao do schema continua igual a do marco 3. O que fica gravado aqui e a
-- nota datada da mudanca de leitura (tabela somente-insercao).
-- ============================================================================

INSERT INTO public.integrity_anchors (impressao_esquema, topo_corrente, sessoes, nota)
SELECT
  public.schema_fingerprint(),
  (SELECT w.session_hash FROM public.work_sessions w
    WHERE w.installation_id = '00000000-0000-0000-0000-000000000001'::uuid
      AND w.session_hash IS NOT NULL
    ORDER BY w.started_at DESC, w.id DESC LIMIT 1),
  (SELECT count(*)::integer FROM public.work_sessions w
    WHERE w.installation_id = '00000000-0000-0000-0000-000000000001'::uuid),
  'VERSAO 1.2.0 (21/12/2026) — CICLO DE 21 A 20 E PDF DO HISTORICO: o historico passou a ser contado por ciclo de fechamento (do dia 21 do mes anterior ao dia 20 deste mes), e nao mais pelo mes do calendario; o resumo, a tabela do ciclo e a ficha seguem esse periodo, com as horas de cada dia em amarelo e o total do ciclo em azul. A partir do dia 21 o ciclo esta fechado e o botao ENVIAR HISTORICO gera o PDF do ciclo no proprio celular e abre o compartilhamento para mandar no WhatsApp. Nenhuma alteracao de estrutura: a impressao do schema continua igual a do marco 3.'
WHERE NOT EXISTS (
  SELECT 1 FROM public.integrity_anchors a WHERE a.nota LIKE 'VERSAO 1.2.0%'
);
