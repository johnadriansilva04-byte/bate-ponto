// Ciclo de fechamento: do dia 21 do mes passado ao dia 20 deste mes.
//
// O mes do calendario nao serve para conferir jornada: o acerto combina assim e
// o fechamento e no dia 20. Entao o periodo e sempre 21/11 a 20/12, 21/12 a
// 20/01, e assim por diante — o dia 20 fecha, o 21 abre o ciclo novo, sem dia
// contado duas vezes.
//
// No dia 21 o ciclo que terminou esta completo e pode ser emitido em PDF; antes
// disso ele esta em andamento e o botao de envio fica fechado.
import { keyOf, localMidnight, sessionSeconds, tzParts, type Session } from "./hours";

export type Ciclo = {
  /** Primeiro dia, no formato AAAA-MM-DD (America/Sao_Paulo). */
  inicio: string;
  /** Ultimo dia, no formato AAAA-MM-DD (America/Sao_Paulo). */
  fim: string;
  /** "21/11 a 20/12" — o que aparece na tela, no PDF e no nome do arquivo. */
  rotulo: string;
};

/** Dia em que o ciclo fecha. */
export const DIA_FECHAMENTO = 20;
/** A partir deste dia o ciclo anterior esta completo e pode ser emitido. */
export const DIA_EMISSAO = 21;

const ddmm = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

/** Ciclo que termina no dia 20 de (ano, mes). */
export function cicloQueFechaEm(ano: number, mes: number): Ciclo {
  const inicioAno = mes === 1 ? ano - 1 : ano;
  const inicioMes = mes === 1 ? 12 : mes - 1;
  const inicio = keyOf(inicioAno, inicioMes, DIA_EMISSAO);
  const fim = keyOf(ano, mes, DIA_FECHAMENTO);
  return { inicio, fim, rotulo: `${ddmm(inicio)} a ${ddmm(fim)}` };
}

/**
 * O ciclo em foco hoje: o que fecha no dia 20 deste mes.
 *
 * Nos dias 1 a 20 ele esta em andamento (mostra o que ja foi trabalhado); do dia
 * 21 em diante ele esta fechado, pronto para o PDF — e o ciclo seguinte ja
 * comecou, mas nao e ele que interessa no recibo.
 */
export function cicloEmFoco(agora: Date = new Date()): Ciclo {
  const p = tzParts(agora);
  return cicloQueFechaEm(p.y, p.m);
}

/** O ciclo anterior ao informado (21 do mes anterior ao anterior → 20 do anterior). */
export function cicloAnterior(c: Ciclo): Ciclo {
  const [ano, mes] = c.fim.split("-").map(Number) as [number, number];
  return mes === 1 ? cicloQueFechaEm(ano - 1, 12) : cicloQueFechaEm(ano, mes - 1);
}

/** O ciclo seguinte ao informado. */
export function cicloSeguinte(c: Ciclo): Ciclo {
  const [ano, mes] = c.fim.split("-").map(Number) as [number, number];
  return mes === 12 ? cicloQueFechaEm(ano + 1, 1) : cicloQueFechaEm(ano, mes + 1);
}

/** O ciclo ja fechou? Só a partir do dia 21. */
export function podeEmitir(agora: Date = new Date()): boolean {
  return tzParts(agora).d >= DIA_EMISSAO;
}

/** Dia do calendario (AAAA-MM-DD) de um instante ISO. */
export function diaDe(iso: string): string {
  const p = tzParts(new Date(iso));
  return keyOf(p.y, p.m, p.d);
}

const DOWS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const somarDia = (key: string): string => {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return keyOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};

const diaDaSemana = (key: string): string => {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return DOWS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
};

export type DiaDoCiclo = {
  key: string;
  dia: number;
  mes: number;
  dow: string;
  sessoes: Session[];
  segundos: number;
};

export type ResumoCiclo = {
  ciclo: Ciclo;
  /** Todos os dias do ciclo, inclusive os sem trabalho. */
  dias: DiaDoCiclo[];
  totalSegundos: number;
  diasTrabalhados: number;
  entradas: number;
};

/** Agrupa as sessoes por dia dentro do ciclo, com o total de cada dia. */
export function resumoDoCiclo(sessions: Session[], ciclo: Ciclo): ResumoCiclo {
  const porDia = new Map<string, Session[]>();
  for (const s of sessions) {
    const k = diaDe(s.started_at);
    if (k < ciclo.inicio || k > ciclo.fim) continue;
    const lista = porDia.get(k);
    if (lista) lista.push(s);
    else porDia.set(k, [s]);
  }

  const dias: DiaDoCiclo[] = [];
  for (let k = ciclo.inicio; k <= ciclo.fim; k = somarDia(k)) {
    const sessoes = (porDia.get(k) ?? []).sort((a, b) => a.started_at.localeCompare(b.started_at));
    dias.push({
      key: k,
      dia: Number(k.slice(8, 10)),
      mes: Number(k.slice(5, 7)),
      dow: diaDaSemana(k),
      sessoes,
      segundos: sessoes.reduce((acc, s) => acc + (sessionSeconds(s) ?? 0), 0),
    });
  }

  return {
    ciclo,
    dias,
    totalSegundos: dias.reduce((acc, d) => acc + d.segundos, 0),
    diasTrabalhados: dias.filter((d) => d.segundos > 0).length,
    entradas: dias.reduce((acc, d) => acc + d.sessoes.length, 0),
  };
}

/** Nome do arquivo do PDF. */
export const arquivoDoCiclo = (c: Ciclo) => `ponto-${c.inicio}-a-${c.fim}.pdf`;

/**
 * Intervalo do ciclo em instantes ISO: da meia-noite do primeiro dia à
 * meia-noite do dia seguinte ao último, no horário de São Paulo.
 */
export function intervaloDoCiclo(c: Ciclo): { fromIso: string; toIso: string } {
  const [yi, mi, di] = c.inicio.split("-").map(Number) as [number, number, number];
  const [yf, mf, df] = c.fim.split("-").map(Number) as [number, number, number];
  return {
    fromIso: new Date(localMidnight(yi, mi, di)).toISOString(),
    toIso: new Date(localMidnight(yf, mf, df + 1)).toISOString(),
  };
}

export type Contato = {
  /** Como o contato aparece no botao. */
  nome: string;
  /** Numero no formato do WhatsApp: 55 + DDD + numero. */
  numero: string;
  /** Artigo usado na ficha: "do Joao", "da Marise". */
  artigo?: "do" | "da";
  /** O numero e do proprio titular: a ficha escreve o nome dele, nao o apelido do botao. */
  proprio?: boolean;
};

/**
 * Quem recebe o PDF do ciclo todo dia 21: o proprio titular (o numero dele,
 * que ele mesmo usa) e a Marise, que encaminha o documento.
 */
export const CONTATO_PAI: Contato = {
  nome: "João",
  numero: "5548998315910",
  artigo: "do",
  proprio: true,
};
export const CONTATO_MARISE: Contato = { nome: "Marise", numero: "5548999586946", artigo: "da" };

export const CONTATOS: Contato[] = [CONTATO_PAI, CONTATO_MARISE];

/** Celular brasileiro no formato do WhatsApp: 55 + DDD + 9 + 8 digitos. */
export function telefoneValido(numero: string): boolean {
  return /^55\d{2}9\d{8}$/.test(numero);
}

/** Texto que acompanha o PDF no envio. */
export function mensagemDoCiclo(c: Ciclo): string {
  return `Segue o histórico do dia 21 do mês passado até o dia 20 deste mês (${c.rotulo}).`;
}

/** Numero quebrado em DDD e resto, para mostrar na tela. */
export function telefoneVisivel(numero: string): string {
  const ddd = numero.slice(2, 4);
  const resto = numero.slice(4);
  return resto.length === 9 ? `(${ddd}) ${resto.slice(0, 5)}-${resto.slice(5)}` : `(${ddd}) ${resto.slice(0, 4)}-${resto.slice(4)}`;
}
