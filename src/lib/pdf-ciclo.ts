// PDF do ciclo, gerado no proprio celular (jsPDF carregado sob demanda).
//
// A folha sai com a tabela do ciclo — cada dia trabalhado com as horas em
// amarelo e o total no fim, em azul. O arquivo e um PDF de verdade, para ir
// anexado no WhatsApp em vez de um link que ninguem abre depois.
import {
  arquivoDoCiclo,
  mensagemDoCiclo,
  type Ciclo,
  type DiaDoCiclo,
} from "./ciclo";
import { fmtTime, formatDuration, sessionSeconds } from "./hours";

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
  const L = 14;
  const R = 196;
  const largura = R - L;

  let y = 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("FICHA DE PONTO", 105, y, { align: "center" });

  y += 7;
  doc.setFontSize(12);
  doc.setTextColor(...CINZA);
  doc.text(`Ciclo ${d.ciclo.rotulo}`, 105, y, { align: "center" });

  y += 10;
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(10);
  if (d.nome) doc.text(`Titular: ${d.nome}`, L, y);
  if (d.cpf) doc.text(`CPF: ${d.cpf}`, R, y, { align: "right" });

  y += 5;
  if (d.localTrabalho) {
    doc.setFontSize(9);
    doc.setTextColor(...CINZA);
    doc.text(`Local de trabalho: ${d.localTrabalho}`, L, y);
    y += 4;
  }

  // Cabecalho da tabela.
  y += 4;
  const colDia = L;
  const colEntrada = L + 78;
  const colSaida = L + 108;
  const colTotal = R;
  doc.setFillColor(...AZUL);
  doc.rect(L, y, largura, 8, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("DIA", colDia + 2, y + 5.5);
  doc.text("ENTRADA", colEntrada, y + 5.5);
  doc.text("SAÍDA", colSaida, y + 5.5);
  doc.text("TOTAL DO DIA", colTotal - 2, y + 5.5, { align: "right" });
  y += 8;

  const alturaLinha = 7;
  const comTrabalho = d.dias.filter((dia) => dia.sessoes.length > 0);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0, 0, 0);

  const quebraSePreciso = () => {
    if (y + alturaLinha * 2 < 250) return;
    doc.addPage();
    y = 20;
  };

  for (const dia of comTrabalho) {
    const linhas = dia.sessoes.length;
    quebraSePreciso();
    // Amarelo: as horas do dia, como o usuario pediu.
    doc.setFillColor(...AMARELO);
    doc.rect(L, y, largura, alturaLinha * linhas, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`${String(dia.dia).padStart(2, "0")}/${String(dia.mes).padStart(2, "0")} ${dia.dow}`, colDia + 2, y + 5);

    dia.sessoes.forEach((s, i) => {
      const yy = y + 5 + i * alturaLinha;
      doc.setFont("helvetica", "normal");
      doc.text(fmtTime(s.started_at), colEntrada, yy);
      doc.text(s.ended_at ? fmtTime(s.ended_at) : "em aberto", colSaida, yy);
      if (i === linhas - 1) {
        doc.setFont("helvetica", "bold");
        doc.text(formatDuration(dia.segundos), colTotal - 2, yy, { align: "right" });
      }
    });

    y += alturaLinha * linhas;
    doc.setDrawColor(...LINHA);
    doc.line(L, y, R, y);
  }

  // Total do ciclo em azul, como o usuario pediu.
  quebraSePreciso();
  doc.setFillColor(...AZUL_CLARO);
  doc.rect(L, y, largura, 10, "F");
  doc.setTextColor(...AZUL);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`TOTAL DO CICLO — ${d.diasTrabalhados} dia(s) trabalhado(s)`, colDia + 2, y + 6.5);
  doc.text(formatDuration(d.totalSegundos), colTotal - 2, y + 6.5, { align: "right" });
  y += 16;

  doc.setTextColor(0, 0, 0);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  if (d.valorHora !== null) {
    doc.text(`Valor da hora: ${brl(d.valorHora)} — a receber: ${brl((d.totalSegundos / 3600) * d.valorHora)}`, L, y);
    y += 5;
  }

  // Observacoes: horarios que nao vieram de um toque.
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
    doc.setFont("helvetica", "bold");
    doc.text("Observações", L, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    for (const t of automaticos.slice(0, 12)) {
      quebraSePreciso();
      doc.text(`• ${t}`, L + 2, y);
      y += 4.5;
    }
    if (automaticos.length > 12) {
      doc.text(`• e mais ${automaticos.length - 12} registro(s) automático(s).`, L + 2, y);
      y += 4.5;
    }
    y += 3;
  }

  // Assinaturas.
  if (y > 235) {
    doc.addPage();
    y = 30;
  } else {
    y = Math.max(y + 18, 245);
  }
  doc.setDrawColor(0, 0, 0);
  doc.line(L, y, L + 80, y);
  doc.line(R - 80, y, R, y);
  doc.setFontSize(8);
  doc.setTextColor(...CINZA);
  doc.text(d.nome || "Titular", L + 40, y + 5, { align: "center" });
  doc.text("Testemunha / empregador", R - 40, y + 5, { align: "center" });

  const emitido = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(d.emitidoEm);
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(...CINZA);
    doc.text(
      `Gerado pelo aplicativo Meu Ponto em ${emitido} · página ${p} de ${paginas} · cada linha tem lacre SHA-256 no banco`,
      105,
      289,
      { align: "center" },
    );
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
