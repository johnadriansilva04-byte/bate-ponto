import { describe, expect, it } from "vitest";
import {
  AVISO_ENTRADA_AUTO,
  AVISO_SAIDA_AUTO,
  MARGEM_OSCILACAO,
  SESSAO_MINIMA,
  decidirPontoAutomatico,
  observacaoEntradaAutomatica,
  observacaoSaidaAutomatica,
} from "./ponto-auto";
import { STATUS_AUTO } from "./fechamento";

const agora = "2026-12-21T13:00:00.000Z";
const minutosAtras = (m: number) => new Date(new Date(agora).getTime() - m * 60000).toISOString();

describe("decidirPontoAutomatico", () => {
  it("abre a sessao quando o celular chega e nao ha nada aberto", () => {
    expect(decidirPontoAutomatico("chegada", null, null, agora).fazer).toBe("iniciar");
  });

  it("nao abre uma segunda sessao quando ja existe uma aberta", () => {
    const r = decidirPontoAutomatico("chegada", { startedAt: minutosAtras(30) }, null, agora);
    expect(r.fazer).toBe("nada");
    expect(r.motivo).toContain("já existe sessão aberta");
  });

  it("fecha a sessao quando o celular sai", () => {
    expect(decidirPontoAutomatico("saida", { startedAt: minutosAtras(120) }, null, agora).fazer).toBe(
      "finalizar",
    );
  });

  it("nao fecha nada quando nao existe sessao aberta", () => {
    expect(decidirPontoAutomatico("saida", null, null, agora).fazer).toBe("nada");
  });

  it("ignora saida de sessao curta demais (oscilacao do GPS)", () => {
    const r = decidirPontoAutomatico(
      "saida",
      { startedAt: minutosAtras(SESSAO_MINIMA / 60 - 0.5) },
      null,
      agora,
    );
    expect(r.fazer).toBe("nada");
    expect(r.motivo).toContain("curta demais");
  });

  it("nao reabre logo depois de fechar (oscilacao na borda do raio)", () => {
    const r = decidirPontoAutomatico("chegada", null, minutosAtras(MARGEM_OSCILACAO / 60 - 0.2), agora);
    expect(r.fazer).toBe("nada");
    expect(r.motivo).toContain("oscilação");
  });

  it("aceita reabrir quando ja passou a carencia", () => {
    expect(
      decidirPontoAutomatico("chegada", null, minutosAtras(MARGEM_OSCILACAO / 60 + 1), agora).fazer,
    ).toBe("iniciar");
  });

  it("aceita fechar logo depois de um fechamento antigo", () => {
    expect(
      decidirPontoAutomatico("saida", { startedAt: minutosAtras(300) }, minutosAtras(200), agora).fazer,
    ).toBe("finalizar");
  });
});

describe("observacoes da ficha", () => {
  it("explica a saida pelo GPS", () => {
    expect(observacaoSaidaAutomatica("saida_automatica")).toContain("saiu do local de trabalho");
  });

  it("explica a saida das 06:00", () => {
    expect(observacaoSaidaAutomatica(STATUS_AUTO)).toContain("06:00");
  });

  it("explica a entrada pelo GPS", () => {
    expect(observacaoEntradaAutomatica("entrada_automatica")).toContain("chegou ao local de trabalho");
  });

  it("fica em silencio no registro normal", () => {
    expect(observacaoSaidaAutomatica("ok")).toBeNull();
    expect(observacaoSaidaAutomatica(null)).toBeNull();
    expect(observacaoEntradaAutomatica("ok")).toBeNull();
    expect(observacaoEntradaAutomatica(undefined)).toBeNull();
  });

  it("avisa que o horario nao veio de um toque", () => {
    expect(AVISO_ENTRADA_AUTO).toContain("automática");
    expect(AVISO_SAIDA_AUTO).toContain("automática");
  });
});
