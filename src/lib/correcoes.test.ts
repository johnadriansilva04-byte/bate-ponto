import { describe, expect, it } from "vitest";
import { aplicarCorrecoes, correcaoDe, saidaCorrigidaIso } from "./correcoes";
import { fmtTime, type Session } from "./hours";
import type { DiaDoCiclo } from "./ciclo";

// 04/12/2026, 09:59 -> 17:04 em Sao Paulo (UTC-3).
const sessao = {
  id: "s1",
  started_at: "2026-12-04T12:59:00.000Z",
  ended_at: "2026-12-04T20:04:00.000Z",
} as Session;

const dia: DiaDoCiclo = {
  key: "2026-12-04",
  dia: 4,
  mes: 12,
  dow: "Sex",
  sessoes: [sessao],
  segundos: 7 * 3600 + 4 * 60,
};

describe("correcoes do PDF", () => {
  it("acha a correcao pela data e pela entrada", () => {
    const c = correcaoDe(sessao);
    expect(c?.saidaCorrigida).toBe("14:32");
  });

  it("nao corrige dia que nao esta na lista", () => {
    expect(correcaoDe({ ...sessao, started_at: "2026-12-05T20:04:00.000Z" })).toBeNull();
  });

  it("poe a saida corrigida no mesmo dia local", () => {
    const c = correcaoDe(sessao)!;
    expect(fmtTime(saidaCorrigidaIso(sessao, c))).toBe("14:32");
  });

  it("recalcula as horas do dia com a saida corrigida", () => {
    const { dias, aplicadas } = aplicarCorrecoes([dia]);
    expect(aplicadas).toHaveLength(1);
    expect(dias[0]?.segundos).toBe(4 * 3600 + 33 * 60);
  });

  it("nao mexe no que nao foi corrigido", () => {
    const outro: DiaDoCiclo = { ...dia, key: "2026-12-05", sessoes: [{ ...sessao, id: "s2", started_at: "2026-12-05T20:04:00.000Z", ended_at: "2026-12-06T07:48:00.000Z" }] };
    const { dias, aplicadas } = aplicarCorrecoes([outro]);
    expect(aplicadas).toHaveLength(0);
    expect(dias[0]?.sessoes[0]?.ended_at).toBe("2026-12-06T07:48:00.000Z");
  });
});
