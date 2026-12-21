// Ponto automatico pelo GPS.
//
// O aplicativo aberto no navegador NAO consegue acompanhar o GPS com a tela
// apagada: o sistema suspende a aba. Quem consegue e um app nativo com servico
// em primeiro plano (MacroDroid/Automate no Android, ou um app proprio), que
// avisa o servidor quando o celular chega e quando sai. O servidor entao abre e
// fecha a sessao sozinho — sem toque, sem senha, sem tela.
//
// O que fica marcado: a entrada e a saida automaticas recebem um status proprio
// (`entrada_automatica` / `saida_automatica`), para a ficha poder dizer que
// aquele horario nao veio de um toque. O horario entra no lacre; o rotulo nao.
import { STATUS_AUTO } from "./fechamento";

/** Marca em `start_geo_status` quando a entrada veio do GPS, sem toque. */
export const STATUS_ENTRADA_AUTO = "entrada_automatica";

/** Marca em `end_geo_status` quando a saida veio do GPS, sem toque. */
export const STATUS_SAIDA_AUTO = "saida_automatica";

/** Avisos curtos para a tela do historico. */
export const AVISO_ENTRADA_AUTO = "Entrada automática — o celular chegou ao local";
export const AVISO_SAIDA_AUTO = "Saída automática — o celular saiu do local";

export type AcaoPonto = "chegada" | "saida";

export type DecisaoPonto = {
  fazer: "iniciar" | "finalizar" | "nada";
  motivo: string;
};

/** Segundos de carencia depois de um fechamento, para nao reabrir por oscilacao. */
export const MARGEM_OSCILACAO = 90;

/** Sessao menor que isso nao e fechada por saida do local: e GPS oscilando. */
export const SESSAO_MINIMA = 120;

const segundosEntre = (deIso: string, ateIso: string) =>
  (new Date(ateIso).getTime() - new Date(deIso).getTime()) / 1000;

/**
 * Decide o que fazer quando o celular avisa que chegou ou que saiu.
 *
 * Regras, todas para nao gravar lixo:
 * - acabou de fechar uma sessao (< 90 s) → nao faz nada; GPS na fronteira do
 *   raio oscila e criaria pares de 10 segundos;
 * - "chegada" com sessao aberta → nao faz nada;
 * - "saida" sem sessao aberta → nao faz nada;
 * - "saida" com sessao de menos de 2 minutos → nao faz nada, pelo mesmo motivo.
 */
export function decidirPontoAutomatico(
  acao: AcaoPonto,
  aberta: { startedAt: string } | null,
  ultimoFim: string | null,
  agoraIso: string,
): DecisaoPonto {
  if (ultimoFim && segundosEntre(ultimoFim, agoraIso) < MARGEM_OSCILACAO) {
    return { fazer: "nada", motivo: "acabou de fechar uma sessão — provável oscilação do GPS" };
  }
  if (acao === "chegada") {
    return aberta
      ? { fazer: "nada", motivo: "já existe sessão aberta" }
      : { fazer: "iniciar", motivo: "o celular chegou ao local" };
  }
  if (!aberta) return { fazer: "nada", motivo: "não existe sessão aberta" };
  if (segundosEntre(aberta.startedAt, agoraIso) < SESSAO_MINIMA) {
    return { fazer: "nada", motivo: "sessão curta demais — provável oscilação do GPS" };
  }
  return { fazer: "finalizar", motivo: "o celular saiu do local" };
}

/** Texto da observação de fechamento automático, ou null quando não houve. */
export function observacaoSaidaAutomatica(status: string | null | undefined): string | null {
  if (status === STATUS_AUTO) {
    return "a saída foi fechada automaticamente pelo aplicativo às 06:00 do dia seguinte ao início, porque o titular não tocou em FINALIZAR";
  }
  if (status === STATUS_SAIDA_AUTO) {
    return "a saída foi fechada automaticamente pelo aplicativo quando o celular saiu do local de trabalho (GPS), sem toque no botão";
  }
  return null;
}

/** Texto da observação de entrada automática, ou null quando não houve. */
export function observacaoEntradaAutomatica(status: string | null | undefined): string | null {
  if (status === STATUS_ENTRADA_AUTO) {
    return "a entrada foi aberta automaticamente pelo aplicativo quando o celular chegou ao local de trabalho (GPS), sem toque no botão";
  }
  return null;
}
