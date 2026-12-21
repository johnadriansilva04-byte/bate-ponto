// Correções informadas pelo titular, aplicadas só no PDF.
//
// O banco guarda o que foi marcado. Quando o titular avisa que um toque saiu no
// horário errado, a correção entra AQUI — na lista abaixo — e o PDF passa a
// mostrar o horário certo, com nota dizendo qual foi o marcado. Nada é reescrito
// em work_sessions: o registro original continua de pé, com o lacre dele.
import { dayKey, fmtTime, localMidnight, sessionSeconds, tzParts, type Session } from "./hours";
import type { DiaDoCiclo } from "./ciclo";

export type Correcao = {
  /** Dia do registro no fuso de Sao Paulo: AAAA-MM-DD. */
  data: string;
  /** Hora da entrada, para achar a sessão certa: HH:mm. */
  entrada: string;
  /** Saída que o aplicativo registrou: HH:mm. */
  saidaMarcada: string;
  /** Saída informada pelo titular: HH:mm. */
  saidaCorrigida: string;
  /** Por que a correção foi feita, em uma linha. */
  motivo: string;
};

export const CORRECOES: Correcao[] = [
  {
    data: "2026-12-04",
    entrada: "09:59",
    saidaMarcada: "17:04",
    saidaCorrigida: "14:32",
    motivo: "Saída informada pelo titular; o toque das 17:04 foi feito por engano.",
  },
];

/** A correção que vale para esta sessão, se houver. */
export function correcaoDe(s: Session): Correcao | null {
  const dia = dayKey(new Date(s.started_at));
  const entrada = fmtTime(s.started_at);
  return CORRECOES.find((c) => c.data === dia && c.entrada === entrada) ?? null;
}

/** Instante da saída corrigida, no mesmo dia local da saída marcada. */
export function saidaCorrigidaIso(s: Session, c: Correcao): string {
  const p = tzParts(new Date(s.ended_at ?? s.started_at));
  const [hh = 0, mm = 0] = c.saidaCorrigida.split(":").map(Number);
  let ms = localMidnight(p.y, p.m, p.d) + hh * 3600000 + mm * 60000;
  if (ms <= new Date(s.started_at).getTime()) ms += 86_400_000;
  return new Date(ms).toISOString();
}

/**
 * Devolve os dias com as saídas corrigidas e as horas recalculadas, mais a
 * lista do que foi aplicado — só para montar o documento.
 */
export function aplicarCorrecoes(dias: DiaDoCiclo[]): { dias: DiaDoCiclo[]; aplicadas: Correcao[] } {
  const aplicadas: Correcao[] = [];
  const corrigidos = dias.map((dia) => {
    const sessoes = dia.sessoes.map((s) => {
      const c = correcaoDe(s);
      if (!c || !s.ended_at) return s;
      if (!aplicadas.includes(c)) aplicadas.push(c);
      return { ...s, ended_at: saidaCorrigidaIso(s, c) };
    });
    return {
      ...dia,
      sessoes,
      segundos: sessoes.reduce((acc, s) => acc + (sessionSeconds(s) ?? 0), 0),
    };
  });
  return { dias: corrigidos, aplicadas };
}
