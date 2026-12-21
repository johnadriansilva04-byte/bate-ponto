// Marco temporal do codigo, mostrado no rodape. Atualize a data sempre que o
// aplicativo for alterado: e a referencia visivel de qual versao gerou os
// registros e a ficha de ponto.
export const BUILD = {
  /** DD/MM/AAAA HH:mm no fuso de Sao Paulo. */
  modificadoEm: "21/12/2026 10:55",
  versao: "1.1.0",
  /**
   * O que mudou nesta versao, em uma frase. Fica tambem gravado no banco
   * (integrity_anchors, marco 6) e aparece na tela de conferencia.
   */
  nota: "Corrige o registro de 24h16min de 11/12/2026 (FINALIZAR esquecido): a sessão agora fecha sozinha às 06:00 do dia seguinte, o celular abre e fecha a sessão sozinho na chegada e na saída do local (GPS), e o histórico só abre em aparelho liberado.",
} as const;

export const buildLabel = `Versão Exclusiva — Última Modificação: ${BUILD.modificadoEm}`;
