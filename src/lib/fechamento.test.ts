import { describe, expect, it } from "vitest";
import { deveFechar, limiteDaSessao } from "./fechamento";

// 06:00 em America/Sao_Paulo (UTC-3, sem horario de verao desde 2019) = 09:00Z.
describe("limiteDaSessao", () => {
  it("fecha as 06:00 do dia seguinte ao inicio", () => {
    // 11/12/2026 18:49 em Sao Paulo -> limite 12/12/2026 06:00 local.
    expect(limiteDaSessao("2026-12-11T21:49:00.000Z")).toBe("2026-12-12T09:00:00.000Z");
  });

  it("vale tambem para inicio de madrugada (dia seguinte ao dia local do inicio)", () => {
    // 12/12/2026 00:30 local -> limite 13/12/2026 06:00 local.
    expect(limiteDaSessao("2026-12-12T03:30:00.000Z")).toBe("2026-12-13T09:00:00.000Z");
  });

  it("atravessa a virada do ano sem erro", () => {
    expect(limiteDaSessao("2026-12-31T22:00:00.000Z")).toBe("2027-01-01T09:00:00.000Z");
  });
});

describe("deveFechar", () => {
  const inicio = "2026-12-11T21:49:00.000Z"; // 11/12 18:49 local

  it("nao fecha antes do limite", () => {
    expect(deveFechar(inicio, "2026-12-12T08:59:59.000Z")).toBe(false);
  });

  it("fecha exatamente no limite", () => {
    expect(deveFechar(inicio, "2026-12-12T09:00:00.000Z")).toBe(true);
  });

  it("fecha quando o servidor so percebeu muito depois", () => {
    // O caso real: sessao aberta por mais de 24h (11/12 18:49 -> 12/12 19:05).
    expect(deveFechar(inicio, "2026-12-12T22:05:00.000Z")).toBe(true);
  });

  it("nao fecha uma sessao normal da noite que terminou antes das 06:00", () => {
    expect(deveFechar(inicio, "2026-12-12T05:00:00.000Z")).toBe(false);
  });
});
