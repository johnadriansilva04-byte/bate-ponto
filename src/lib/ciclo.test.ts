import { describe, expect, it } from "vitest";
import {
  CONTATOS,
  cicloAnterior,
  cicloEmFoco,
  cicloQueFechaEm,
  cicloSeguinte,
  mensagemDoCiclo,
  podeEmitir,
  resumoDoCiclo,
  telefoneValido,
  telefoneVisivel,
  CONTATO_MARISE,
  CONTATO_PAI,
} from "./ciclo";
import type { Session } from "./hours";

const sessao = (id: string, started: string, ended: string | null): Session => ({
  id,
  started_at: started,
  ended_at: ended,
  start_latitude: null,
  start_longitude: null,
  start_geo_status: null,
  end_latitude: null,
  end_longitude: null,
  end_geo_status: null,
  session_hash: null,
  workplace_label: null,
});

// 21/11 00:00 e 20/12 23:59 em Sao Paulo (UTC-3).
const EM_CICLO_1 = "2026-11-21T10:00:00.000Z"; // 21/11 07:00
const EM_CICLO_2 = "2026-12-20T13:00:00.000Z"; // 20/12 10:00
const FORA_ANTES = "2026-11-20T13:00:00.000Z"; // 20/11 10:00
const FORA_DEPOIS = "2026-12-21T13:00:00.000Z"; // 21/12 10:00

describe("ciclo 21 → 20", () => {
  it("começa no dia 21 do mês anterior e termina no dia 20", () => {
    const c = cicloQueFechaEm(2026, 12);
    expect(c.inicio).toBe("2026-11-21");
    expect(c.fim).toBe("2026-12-20");
    expect(c.rotulo).toBe("21/11 a 20/12");
  });

  it("vira o ano em janeiro", () => {
    const c = cicloQueFechaEm(2027, 1);
    expect(c.inicio).toBe("2026-12-21");
    expect(c.fim).toBe("2027-01-20");
  });

  it("em dezembro, o ciclo em foco fecha em dezembro", () => {
    expect(cicloEmFoco(new Date("2026-12-15T12:00:00.000Z")).rotulo).toBe("21/11 a 20/12");
    expect(cicloEmFoco(new Date("2026-12-21T12:00:00.000Z")).rotulo).toBe("21/11 a 20/12");
  });

  it("em janeiro, o ciclo em foco começa em dezembro do ano anterior", () => {
    expect(cicloEmFoco(new Date("2027-01-05T12:00:00.000Z")).rotulo).toBe("21/12 a 20/01");
  });

  it("anda para trás e para frente sem pular mês", () => {
    const c = cicloQueFechaEm(2026, 12);
    expect(cicloAnterior(c).rotulo).toBe("21/10 a 20/11");
    expect(cicloSeguinte(c).rotulo).toBe("21/12 a 20/01");
    expect(cicloAnterior(cicloQueFechaEm(2027, 1)).rotulo).toBe("21/11 a 20/12");
  });

  it("só libera a emissão a partir do dia 21", () => {
    expect(podeEmitir(new Date("2026-12-20T15:00:00.000Z"))).toBe(false);
    expect(podeEmitir(new Date("2026-12-21T12:00:00.000Z"))).toBe(true);
  });
});

describe("resumoDoCiclo", () => {
  const sessoes = [
    sessao("a", EM_CICLO_1, "2026-11-21T13:00:00.000Z"), // 3h em 21/11
    sessao("b", EM_CICLO_2, "2026-12-20T16:30:00.000Z"), // 3h30 em 20/12
    sessao("c", FORA_ANTES, "2026-11-20T15:00:00.000Z"), // fora, dia 20/11
    sessao("d", FORA_DEPOIS, null), // fora, dia 21/12
  ];
  const r = resumoDoCiclo(sessoes, cicloQueFechaEm(2026, 12));

  it("lista todos os dias do ciclo, inclusive os vazios", () => {
    expect(r.dias).toHaveLength(30);
    expect(r.dias[0]?.key).toBe("2026-11-21");
    expect(r.dias[29]?.key).toBe("2026-12-20");
  });

  it("ignora o que está fora do ciclo", () => {
    expect(r.entradas).toBe(2);
    expect(r.dias.some((d) => d.sessoes.some((s) => s.id === "c"))).toBe(false);
    expect(r.dias.some((d) => d.sessoes.some((s) => s.id === "d"))).toBe(false);
  });

  it("soma as horas do ciclo e conta os dias trabalhados", () => {
    expect(r.totalSegundos).toBe(3 * 3600 + 3.5 * 3600);
    expect(r.diasTrabalhados).toBe(2);
  });

  it("não soma a sessão ainda aberta", () => {
    const aberta = [sessao("e", EM_CICLO_2, null)];
    expect(resumoDoCiclo(aberta, cicloQueFechaEm(2026, 12)).totalSegundos).toBe(0);
  });

  it("marca o dia da semana de cada dia", () => {
    const dia21 = r.dias[0]!;
    expect(dia21.dow).toBe("Sáb");
    expect(r.dias[29]!.dow).toBe("Dom");
  });
});

describe("contatos e mensagem", () => {
  it("manda para o pai e para a colega", () => {
    expect(CONTATOS.map((c) => c.numero)).toEqual(["5548998315910", "554899586946"]);
    expect(CONTATOS.every((c) => c.numero.startsWith("55"))).toBe(true);
  });

  it("a mensagem diz o período do ciclo", () => {
    expect(mensagemDoCiclo(cicloQueFechaEm(2026, 12))).toBe(
      "Segue o histórico do dia 21 do mês passado até o dia 20 deste mês (21/11 a 20/12).",
    );
  });

  it("mostra o telefone quebrado em DDD", () => {
    expect(telefoneVisivel("5548998315910")).toBe("(48) 99831-5910");
    expect(telefoneVisivel("554899586946")).toBe("(48) 9958-6946");
  });
});

describe("telefone", () => {
  it("aceita celular com 9 digitos e recusa o resto", () => {
    expect(telefoneValido("5548998315910")).toBe(true);
    expect(telefoneValido("554899586946")).toBe(false);
    expect(telefoneValido("48998315910")).toBe(false);
    expect(telefoneValido("")).toBe(false);
  });

  // Canario: o numero da Marise veio com 10 digitos. Quando o certo chegar,
  // troque o esperado para true — o envio a ela esta bloqueado na tela.
  it("estado dos contatos cadastrados", () => {
    expect(telefoneValido(CONTATO_PAI.numero)).toBe(true);
    expect(telefoneValido(CONTATO_MARISE.numero)).toBe(false);
  });
});
