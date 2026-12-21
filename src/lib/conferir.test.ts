import { describe, expect, it } from "vitest";
import { diaSuspeito, sessaoSuspeita } from "./conferir";
import type { Session } from "./hours";

const sessao = (horas: number): Session => ({
  id: "x",
  started_at: "2026-12-11T21:49:00.000Z",
  ended_at: new Date(Date.parse("2026-12-11T21:49:00.000Z") + horas * 3600_000).toISOString(),
});

describe("aviso de conferir", () => {
  it("marca a jornada que virou 24 horas por esquecimento", () => {
    expect(sessaoSuspeita(sessao(24.27))).toBe(true);
  });

  it("marca 16h seguidas", () => {
    expect(sessaoSuspeita(sessao(16.4))).toBe(true);
  });

  it("nao marca uma noite normal de 8 horas", () => {
    expect(sessaoSuspeita(sessao(8))).toBe(false);
  });

  it("nao marca 12h cravadas", () => {
    expect(sessaoSuspeita(sessao(12))).toBe(false);
  });

  it("marca o dia que passou de 14 horas somadas", () => {
    expect(diaSuspeito(17 * 3600 + 31 * 60)).toBe(true);
  });

  it("nao marca um dia de 12 horas com duas jornadas", () => {
    expect(diaSuspeito(12 * 3600 + 44 * 60)).toBe(false);
  });
});
