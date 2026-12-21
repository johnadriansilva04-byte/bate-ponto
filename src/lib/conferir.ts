// Aviso de jornada fora do plausível.
//
// O FINALIZAR esquecido não some da conta: ele vira uma jornada de 24 horas. Em
// vez de esconder, a tela pinta a saída de vermelho e escreve "conferir" do lado,
// para o titular olhar e dizer o horário certo. Nada é alterado sozinho.
import { sessionSeconds, type Session } from "./hours";

/** Nenhuma jornada de trabalho passa disso: acima é toque esquecido. */
export const LIMITE_SESSAO = 12 * 3600;

/** Um dia com duas jornadas ainda fica abaixo disto. */
export const LIMITE_DIA = 14 * 3600;

export function sessaoSuspeita(s: Session): boolean {
  const segundos = sessionSeconds(s);
  return segundos !== null && segundos > LIMITE_SESSAO;
}

export function diaSuspeito(segundos: number): boolean {
  return segundos > LIMITE_DIA;
}
