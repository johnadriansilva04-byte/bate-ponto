import { describe, expect, it } from "vitest";
import { gerarBytesDoCiclo } from "./pdf-ciclo";
import { cicloQueFechaEm, resumoDoCiclo } from "./ciclo";
import type { Session } from "./hours";

const sessao = (id: string, started: string, ended: string | null): Session => ({
  id,
  started_at: started,
  ended_at: ended,
  start_geo_status: null,
  end_geo_status: null,
});

const ciclo = cicloQueFechaEm(2026, 12);
const dias = resumoDoCiclo(
  [
    sessao("a", "2026-11-21T10:00:00.000Z", "2026-11-21T19:00:00.000Z"),
    sessao("b", "2026-12-20T10:00:00.000Z", "2026-12-20T16:00:00.000Z"),
  ],
  ciclo,
).dias;

const dados = {
  ciclo,
  dias,
  totalSegundos: 15 * 3600,
  diasTrabalhados: 2,
  nome: "João de Jesus do Rosário",
  cpf: "000.000.000-00",
  localTrabalho: "Rua das Obras, 100",
  valorHora: 12.5,
  emitidoEm: new Date("2026-12-21T12:00:00.000Z"),
};

describe("gerarPdfDoCiclo", () => {
  it("devolve um PDF de verdade", async () => {
    const bytes = await gerarBytesDoCiclo(dados);
    expect(bytes.byteLength).toBeGreaterThan(2000);
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
  });

  it("desenha a tabela mesmo com o ciclo vazio", async () => {
    const vazio = resumoDoCiclo([], ciclo);
    const bytes = await gerarBytesDoCiclo({
      ...dados,
      dias: vazio.dias,
      totalSegundos: 0,
      diasTrabalhados: 0,
    });
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
  });
});
