-- ============================================================================
-- 0010: nota da versao 1.1.0 — correcao do fechamento esquecido.
--
-- POR QUE EXISTE
-- Em 11/12/2026 o titular tocou INICIAR as 18:49 e esqueceu de tocar FINALIZAR.
-- A sessao so fechou em 12/12/2026 as 19:05, virando 24h16min de jornada num
-- unico registro. A versao 1.0.1 nao tinha trava nenhuma contra isso.
--
-- O QUE A 1.1.0 FAZ
--   1. Fecha sozinha a sessao esquecida as 06:00 (America/Sao_Paulo) do dia
--      seguinte ao inicio, gravando esse instante (nao o instante em que o
--      servidor percebeu) e marcando end_geo_status = 'fechado_automatico'.
--      A ficha de ponto diz, em cada linha, quando o fechamento foi automatico.
--   2. Le o historico so em aparelho liberado: antes, qualquer pessoa com o
--      endereco do site lia jornada, CPF e coordenadas.
--   3. Sugere o toque quando o GPS mostra chegada ou saida do local. Sugere —
--      nao bate ponto: um navegador nao acompanha GPS em segundo plano, e um
--      registro que o titular nao fez seria mentira na ficha.
--
-- NENHUMA MUDANCA DE ESTRUTURA
-- Nenhuma coluna, funcao, trigger, view, indice ou policy muda. Por isso a
-- impressao do schema continua IDENTICA a do marco 3 — e a conferencia da tela
-- continua dizendo "tudo igual". O que fica registrado aqui e a nota datada do
-- erro e da correcao, em public.integrity_anchors (somente-insercao).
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
  'VERSAO 1.1.0 (21/12/2026) — CORRECAO DO ERRO DA 1.0.1: a sessao de 11/12/2026 18:49 ficou aberta ate 12/12/2026 19:05 (24h16min) porque o FINALIZAR nao foi tocado, e a 1.0.1 nao tinha trava para isso. A 1.1.0 fecha sozinha a sessao esquecida as 06:00 (America/Sao_Paulo) do dia seguinte ao inicio, grava end_geo_status=fechado_automatico e informa o fechamento automatico na ficha e no historico; passa a exigir aparelho liberado para LER o historico (antes era publico); e, com o aviso de localizacao do celular configurado (POST /api/ponto), abre e fecha a sessao sozinho na chegada e na saida do local, marcando o horario como automatico na ficha. Nenhuma alteracao de estrutura: a impressao do schema continua igual a do marco 3.'
WHERE NOT EXISTS (
  SELECT 1 FROM public.integrity_anchors a WHERE a.nota LIKE 'VERSAO 1.1.0%'
);
