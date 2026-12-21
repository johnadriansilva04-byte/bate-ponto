// Marco temporal do codigo, mostrado no rodape. Atualize a data sempre que o
// aplicativo for alterado: e a referencia visivel de qual versao gerou os
// registros e a ficha de ponto.
export const BUILD = {
  /** DD/MM/AAAA HH:mm no fuso de Sao Paulo. */
  modificadoEm: "21/12/2026 17:30",
  versao: "1.2.0",
  /**
   * O que mudou nesta versao, em uma frase. Fica tambem gravado no banco
   * (integrity_anchors, marco 6) e aparece na tela de conferencia.
   */
  nota: "Histórico em ciclo de 21 a 20 (dia 20 fecha, dia 21 abre o ciclo novo), com as horas de cada dia em amarelo e o total em azul; do dia 21 o botão ENVIAR HISTÓRICO gera o PDF do ciclo e abre o WhatsApp. Mantém o fechamento automático às 06:00 e o ponto pelo GPS.",
} as const;

export const buildLabel = `Versão Exclusiva — Última Modificação: ${BUILD.modificadoEm}`;
