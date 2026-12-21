// Fechamento automatico da sessao esquecida.
//
// Regra unica e declarada: a sessao que continuar aberta as 06:00
// (America/Sao_Paulo) do dia seguinte ao inicio e fechada nesse instante, e a
// ficha informa que o fechamento foi automatico. Sem essa trava, um FINALIZAR
// esquecido virava um registro de 24 horas — foi o que aconteceu em 11/12/2026
// (18:49 -> 19:05 do dia seguinte, 24h16min, versao 1.0.1).
//
// O horario do fechamento e o limite, nao o instante em que o servidor percebeu
// a falta: assim o registro nao depende de quando alguem abriu o aplicativo.
import { localMidnight, tzParts } from "./hours";

/** Hora local (America/Sao_Paulo) em que a sessao esquecida e fechada. */
export const HORA_LIMITE = 6;

/**
 * Marca gravada em `end_geo_status` quando a saida nao veio de um toque.
 * O horario entra no lacre SHA-256; esta marca e metadado (nao entra no lacre),
 * e a ficha diz isso com todas as letras.
 */
export const STATUS_AUTO = "fechado_automatico";

/** Instante (ISO UTC) do fechamento automatico: 06:00 do dia seguinte ao inicio. */
export function limiteDaSessao(startedAtIso: string): string {
  const p = tzParts(new Date(startedAtIso));
  return new Date(localMidnight(p.y, p.m, p.d + 1) + HORA_LIMITE * 3600000).toISOString();
}

/** A sessao ja passou do limite e deve ser fechada agora? */
export function deveFechar(startedAtIso: string, agoraIso: string): boolean {
  return new Date(agoraIso).getTime() >= new Date(limiteDaSessao(startedAtIso)).getTime();
}

/** Texto curto para a tela e para a ficha. */
export const AVISO_AUTO = "Fechada automaticamente às 06:00 — o titular não finalizou";
