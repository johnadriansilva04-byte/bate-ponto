// PDF do ciclo, gerado no proprio celular (jsPDF carregado sob demanda).
//
// A folha sai com a tabela do ciclo — cada dia trabalhado com as horas em
// amarelo e o total no fim, em azul. O arquivo e um PDF de verdade, para ir
// anexado no WhatsApp em vez de um link que ninguem abre depois.
import {
  arquivoDoCiclo,
  CONTATOS,
  mensagemDoCiclo,
  telefoneVisivel,
  type Ciclo,
  type DiaDoCiclo,
} from "./ciclo";
import { fmtTime, formatDuration, sessionSeconds } from "./hours";
import { aplicarCorrecoes, correcaoDe } from "./correcoes";

export type DadosPdf = {
  ciclo: Ciclo;
  dias: DiaDoCiclo[];
  totalSegundos: number;
  diasTrabalhados: number;
  nome: string;
  cpf: string;
  localTrabalho: string | null;
  valorHora: number | null;
  emitidoEm: Date;
};

const AMARELO: [number, number, number] = [253, 230, 138];
const AZUL: [number, number, number] = [29, 78, 216];
const AZUL_CLARO: [number, number, number] = [219, 234, 254];
const CINZA: [number, number, number] = [90, 90, 90];
const LINHA: [number, number, number] = [210, 210, 210];

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Gera o PDF do ciclo e devolve os bytes (testado sem depender de Blob). */
export async function gerarBytesDoCiclo(d: DadosPdf): Promise<Uint8Array> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  // Saídas corrigidas pelo titular: valem neste documento, não no banco.
  const { dias, aplicadas } = aplicarCorrecoes(d.dias);
  const totalSegundos = dias.reduce((acc, dia) => acc + dia.segundos, 0);
  const M = 14;
  const W = 210;
  const R = W - M;

  const emitido = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(d.emitidoEm);

  // Faixa do topo: identifica o documento antes de qualquer numero.
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, W, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("FICHA DE PONTO", M, 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Ciclo ${d.ciclo.rotulo} — do dia 21 do mês anterior ao dia 20 deste mês`, M, 20);
  doc.setFontSize(7.5);
  doc.text(`emitido em ${emitido}`, R, 20, { align: "right" });

  // Qualificação: nome e CPF em cima, local embaixo.
  let y = 37;
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(d.nome || "Titular", M, y);
  if (d.cpf) {
    doc.setFont("helvetica", "normal");
    doc.text(`CPF ${d.cpf}`, R, y, { align: "right" });
  }
  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...CINZA);
  if (d.localTrabalho) doc.text(`Local de trabalho: ${d.localTrabalho}`, M, y);

  // Três cartões: dias, horas e valor.
  y = 51;
  const vao = 4;
  const cw = (R - M - vao * 2) / 3;
  const cartoes: Array<[string, string]> = [
    ["DIAS TRABALHADOS", String(d.diasTrabalhados)],
    ["TOTAL NO CICLO", formatDuration(d.totalSegundos)],
    [
      d.valorHora !== null ? "A RECEBER" : "VALOR DA HORA",
      d.valorHora !== null ? brl((d.totalSegundos / 3600) * d.valorHora) : "não informado",
    ],
  ];
  cartoes.forEach(([rotulo, valor], i) => {
    const x = M + i * (cw + vao);
    doc.setFillColor(...AZUL_CLARO);
    doc.roundedRect(x, y, cw, 16, 2, 2, "F");
    doc.setTextColor(...CINZA);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.text(rotulo, x + 3, y + 5.5);
    doc.setTextColor(...AZUL);
    doc.setFontSize(12);
    doc.text(valor, x + 3, y + 12);
  });

  // Tabela.
  y = 76;
  const colDia = M + 3;
  const colEntrada = M + 58;
  const colSaida = M + 88;
  const colTotal = R - 3;
  doc.setFillColor(...AZUL);
  doc.roundedRect(M, y, R - M, 8, 1.5, 1.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text("DIA", colDia, y + 5.2);
  doc.text("ENTRADA", colEntrada, y + 5.2);
  doc.text("SAÍDA", colSaida, y + 5.2);
  doc.text("HORAS DO DIA", colTotal, y + 5.2, { align: "right" });
  y += 8;

  const h = 6.6;
  const comTrabalho = dias.filter((dia) => dia.sessoes.length > 0);

  // Pagina nova repete a faixa, para nao parecer folha solta.
  const novaPagina = () => {
    doc.addPage();
    doc.setFillColor(...AZUL);
    doc.rect(0, 0, W, 14, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("FICHA DE PONTO", M, 9);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(`Ciclo ${d.ciclo.rotulo} · continuação`, R, 9, { align: "right" });
    y = 24;
  };

  comTrabalho.forEach((dia, idx) => {
    const linhas = dia.sessoes.length;
    if (y + h * linhas > 258) novaPagina();
    // Listra alternada, para o olho não pular de linha.
    if (idx % 2 === 0) {
      doc.setFillColor(255, 253, 240);
      doc.rect(M, y, R - M, h * linhas, "F");
    }
    dia.sessoes.forEach((s, i) => {
      const yy = y + 4.4 + i * h;
      doc.setTextColor(0, 0, 0);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(fmtTime(s.started_at), colEntrada, yy);
      const corr = correcaoDe(s);
      const saidaTxt = s.ended_at ? fmtTime(s.ended_at) : "em aberto";
      doc.text(saidaTxt, colSaida, yy);
      if (corr) {
        // Marca a saída corrigida: o asterisco aponta para a nota do fim.
        doc.setTextColor(...AZUL);
        doc.setFont("helvetica", "bold");
        doc.text("*", colSaida + doc.getTextWidth(saidaTxt) + 0.6, yy - 1);
        doc.setTextColor(0, 0, 0);
        doc.setFont("helvetica", "normal");
      }
      if (i === 0) {
        doc.setFont("helvetica", "bold");
        doc.text(`${String(dia.dia).padStart(2, "0")}/${String(dia.mes).padStart(2, "0")}`, colDia, yy);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(...CINZA);
        doc.text(dia.dow, colDia + 12, yy);
        // Amarelo: as horas do dia, como pedido.
        doc.setFillColor(...AMARELO);
        doc.roundedRect(colTotal - 27, yy - 4, 27, 5.6, 1, 1, "F");
        doc.setTextColor(0, 0, 0);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.text(formatDuration(dia.segundos), colTotal - 2, yy, { align: "right" });
      }
    });
    y += h * linhas;
    doc.setDrawColor(...LINHA);
    doc.setLineWidth(0.15);
    doc.line(M, y, R, y);
  });

  if (comTrabalho.length === 0) {
    doc.setTextColor(...CINZA);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    doc.text("Nenhum dia trabalhado neste ciclo.", M + 3, y + 8);
    y += 16;
  }

  // Total em azul, como pedido.
  if (y + 16 > 268) novaPagina();
  y += 2;
  doc.setFillColor(...AZUL);
  doc.roundedRect(M, y, R - M, 11, 1.5, 1.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(`TOTAL DO CICLO — ${d.diasTrabalhados} dia(s) trabalhado(s)`, colDia, y + 7);
  doc.setFontSize(12);
  doc.text(formatDuration(totalSegundos), colTotal, y + 7.4, { align: "right" });
  y += 17;

  // Observações: horários que não vieram de um toque.
  const automaticos = comTrabalho.flatMap((dia) =>
    dia.sessoes
      .filter((s) => s.start_geo_status === "entrada_automatica" || s.end_geo_status?.includes("automatic"))
      .map((s) => {
        const diaTxt = `${String(dia.dia).padStart(2, "0")}/${String(dia.mes).padStart(2, "0")}`;
        const marcas: string[] = [];
        if (s.start_geo_status === "entrada_automatica") marcas.push("entrada");
        if (s.end_geo_status?.includes("automatic")) marcas.push("saída");
        return `${diaTxt}: ${marcas.join(" e ")} registrada(s) automaticamente pelo GPS do celular.`;
      }),
  );
  if (automaticos.length > 0) {
    if (y > 240) novaPagina();
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("OBSERVAÇÕES", M, y);
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    for (const t of automaticos.slice(0, 14)) {
      if (y > 275) novaPagina();
      doc.setTextColor(...CINZA);
      doc.text(`• ${t}`, M + 2, y);
      y += 4.2;
    }
    if (automaticos.length > 14) {
      doc.text(`• e mais ${automaticos.length - 14} registro(s) automático(s).`, M + 2, y);
      y += 4.2;
    }
    y += 2;
  }

  // Correções informadas pelo titular: o original continua no banco, a correção
  // aparece aqui, com o horário marcado ao lado do corrigido.
  if (aplicadas.length > 0) {
    if (y > 226) novaPagina();
    const altura = 12 + aplicadas.length * 4.6;
    doc.setFillColor(...AZUL_CLARO);
    doc.setDrawColor(...AZUL);
    doc.setLineWidth(0.2);
    doc.roundedRect(M, y, R - M, altura, 2, 2, "FD");
    doc.setTextColor(...AZUL);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("CORREÇÕES INFORMADAS PELO TITULAR", M + 3, y + 5.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    let cy = y + 10;
    for (const c of aplicadas) {
      const [ano, mes, dia] = c.data.split("-");
      doc.text(
        `• ${dia}/${mes}/${ano}: saída marcada às ${c.saidaMarcada}, corrigida para ${c.saidaCorrigida}.`,
        M + 3,
        cy,
      );
      cy += 4.2;
    }
    doc.setTextColor(...CINZA);
    doc.setFontSize(7);
    doc.text(
      "As horas do dia e o total acima já usam o horário corrigido. O banco guarda o horário marcado.",
      M + 3,
      cy + 0.4,
    );
    y += altura + 6;
  }

  // Nota de finalidade: explica o documento para quem recebe o PDF.
  if (y + 26 > 268) novaPagina();
  y += 6;
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(...LINHA);
  doc.setLineWidth(0.2);
  doc.roundedRect(M, y, R - M, 22, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);
  doc.text("O QUE É ESTE DOCUMENTO", M + 3, y + 5.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...CINZA);
  doc.text(
    "Jornada registrada pelo aplicativo Meu Ponto, com hora de entrada e de saída em cada dia.",
    M + 3,
    y + 10.5,
  );
  doc.text(
    "Cada registro tem lacre SHA-256 no banco de dados; qualquer alteração posterior muda o código.",
    M + 3,
    y + 14.5,
  );
  doc.text(
    "Horários marcados como automáticos vieram do GPS do celular, sem toque no botão.",
    M + 3,
    y + 18.5,
  );
  y += 30;

  // Local de trabalho e para quem este documento vai: quem recebe o PDF
  // precisa saber onde a jornada aconteceu e para quem pode confirmar.
  if (y + 34 > 268) novaPagina();
  y += 4;
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(...LINHA);
  doc.setLineWidth(0.2);
  doc.roundedRect(M, y, R - M, 30, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);
  doc.text("LOCAL DE TRABALHO", M + 3, y + 5.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...CINZA);
  doc.text(d.localTrabalho || "não cadastrado no aplicativo", M + 3, y + 10);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("CONTATOS PARA ENVIO DESTE DOCUMENTO", M + 3, y + 16.5);
  doc.setFont("helvetica", "normal");
  let ly = y + 21;
  for (const c of CONTATOS) {
    doc.setTextColor(0, 0, 0);
    doc.text(`WhatsApp de ${c.nome} — ${telefoneVisivel(c.numero)}`, M + 3, ly);
    ly += 4.2;
  }
  doc.setTextColor(...CINZA);
  doc.setFontSize(7);
  doc.text("Os dois envios saem do WhatsApp do titular.", M + 3, y + 27.4);

  // Assinaturas no pé da última página.
  if (y > 250) novaPagina();
  else y = Math.max(y, 254);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.line(M, y, M + 78, y);
  doc.line(R - 78, y, R, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...CINZA);
  doc.text(d.nome || "Titular", M + 39, y + 4.5, { align: "center" });
  doc.text("Testemunha / empregador", R - 39, y + 4.5, { align: "center" });

  // Rodapé em todas as páginas.
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINHA);
    doc.setLineWidth(0.15);
    doc.line(M, 283, R, 283);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...CINZA);
    doc.text("Meu Ponto · cada linha tem lacre SHA-256 no banco de dados", M, 287);
    doc.text(`página ${p} de ${paginas}`, R, 287, { align: "right" });
  }

  return new Uint8Array(doc.output("arraybuffer"));
}


/** O mesmo PDF como Blob, para baixar ou compartilhar no celular. */
export async function gerarPdfDoCiclo(d: DadosPdf): Promise<Blob> {
  const bytes = await gerarBytesDoCiclo(d);
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

export { arquivoDoCiclo, mensagemDoCiclo };

/** Envia o PDF pelo WhatsApp do celular (menu de compartilhamento). */
export async function compartilharPdf(
  blob: Blob,
  d: Pick<DadosPdf, "ciclo">,
  para?: string,
): Promise<"enviado" | "baixado"> {
  const arquivo = new File([blob], arquivoDoCiclo(d.ciclo), { type: "application/pdf" });
  const nav = navigator as Navigator & {
    canShare?: (data: { files?: File[] }) => boolean;
    share?: (data: { files?: File[]; text?: string; title?: string }) => Promise<void>;
  };
  if (nav.canShare?.({ files: [arquivo] }) && nav.share) {
    await nav.share({
      files: [arquivo],
      title: `Ficha de ponto ${d.ciclo.rotulo}`,
      text: para ? `${mensagemDoCiclo(d.ciclo)} Para: ${para}.` : mensagemDoCiclo(d.ciclo),
    });
    return "enviado";
  }
  // Sem compartilhamento de arquivo (computador, navegador antigo): baixa.
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = arquivoDoCiclo(d.ciclo);
  a.click();
  URL.revokeObjectURL(url);
  return "baixado";
}

/** Total de segundos de um dia, para conferir a soma na tela. */
export const segundosDoDia = (dia: DiaDoCiclo) =>
  dia.sessoes.reduce((acc, s) => acc + (sessionSeconds(s) ?? 0), 0);

export type { Ciclo };
