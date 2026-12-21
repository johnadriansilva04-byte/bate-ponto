import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, CalendarX, ChevronLeft, ChevronRight, WifiOff, RefreshCw, Printer, ShieldCheck, Share2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { FichaPonto } from "@/components/FichaPonto";
import { ProvaIntegridade } from "@/components/ProvaIntegridade";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  fetchAllSessions, fetchRate, fetchSessionsBetween, fetchTitular, fetchWorkplace, fixSession, localInputToIso,
  saveRate,
} from "@/lib/sessions-api";
import {
  dayKey, earningsCents, fmtDate, fmtTime, formatBRL, formatDuration, isoToLocalInput, sessionSeconds,
  type Session,
} from "@/lib/hours";
import { diaSuspeito, sessaoSuspeita } from "@/lib/conferir";
import { STATUS_ENTRADA_AUTO, observacaoSaidaAutomatica } from "@/lib/ponto-auto";
import {
  CONTATOS, cicloAnterior, cicloEmFoco, cicloSeguinte, diaDe, intervaloDoCiclo, podeEmitir, resumoDoCiclo,
  telefoneValido, telefoneVisivel, type Contato,
} from "@/lib/ciclo";
import { compartilharPdf, gerarPdfDoCiclo } from "@/lib/pdf-ciclo";

export const Route = createFileRoute("/historico")({
  head: () => ({
    meta: [
      { title: "Histórico de horas — Meu Ponto" },
      { name: "description", content: "Veja suas horas por semana e o total do mês, com valor a receber opcional." },
      { property: "og:title", content: "Histórico de horas — Meu Ponto" },
      { property: "og:description", content: "Veja suas horas por semana e o total do mês, com valor a receber opcional." },
    ],
  }),
  component: () => (
    <AppShell>
      <History />
    </AppShell>
  ),
});

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function History() {
  const [now] = useState(() => new Date());
  // offset 0 = o ciclo que fecha neste mês; -1 = o anterior, e assim por diante.
  const [offset, setOffset] = useState(0);
  const ciclo = useMemo(() => {
    let c = cicloEmFoco(now);
    for (let i = 0; i < Math.abs(offset); i++) c = offset < 0 ? cicloAnterior(c) : cicloSeguinte(c);
    return c;
  }, [offset, now]);
  const { fromIso, toIso } = intervaloDoCiclo(ciclo);
  // O ciclo que fecha no dia 20 deste mês: em andamento até o dia 20, fechado
  // do dia 21 em diante. "tudo" mostra a linha do tempo inteira, para a ficha.
  const [scope, setScope] = useState<"ciclo" | "tudo">("ciclo");
  const [fixing, setFixing] = useState<Session | null>(null);
  // Intervalo do "período inteiro": o titular escolhe o dia de início e de fim.
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  // null = nada; guarda o nome do contato enquanto o PDF e gerado.
  const [enviando, setEnviando] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["ciclo", ciclo.inicio, ciclo.fim],
    queryFn: () => fetchSessionsBetween(fromIso, toIso),
  });
  const allQ = useQuery({ queryKey: ["all"], queryFn: fetchAllSessions, enabled: scope === "tudo" });
  const titularQ = useQuery({ queryKey: ["titular"], queryFn: fetchTitular, staleTime: Infinity });
  const localQ = useQuery({ queryKey: ["workplace"], queryFn: fetchWorkplace, staleTime: 300_000 });

  // O valor da hora é guardado por mês: usa o mês em que o ciclo fecha.
  const rateYm = { y: Number(ciclo.fim.slice(0, 4)), m: Number(ciclo.fim.slice(5, 7)) };
  const rateQ = useQuery({ queryKey: ["rate", rateYm.y, rateYm.m], queryFn: () => fetchRate(rateYm.y, rateYm.m) });
  const valorHora = scope === "ciclo" ? (rateQ.data ?? null) : null;

  const resumo = useMemo(() => resumoDoCiclo(q.data ?? [], ciclo), [q.data, ciclo]);
  const abertas = useMemo(() => resumo.dias.flatMap((d) => d.sessoes.filter((s) => !s.ended_at)), [resumo]);
  // Ciclo passado ja fechou; o atual so a partir do dia 21.
  const fechado = offset < 0 || podeEmitir(now);

  // Primeiro dia e último dia com registro: o intervalo começa neles.
  useEffect(() => {
    const sessoes = allQ.data ?? [];
    if (sessoes.length === 0 || (de && ate)) return;
    const ordenadas = [...sessoes].sort((a, b) => a.started_at.localeCompare(b.started_at));
    setDe(diaDe(ordenadas[0]!.started_at));
    setAte(diaDe(ordenadas[ordenadas.length - 1]!.started_at));
  }, [allQ.data, de, ate]);

  // Cada sessão conta no dia em que começou, igual ao resto do aplicativo.
  const sessoesDoPeriodo = useMemo(() => {
    const todas = allQ.data ?? [];
    if (!de || !ate) return todas;
    return todas.filter((s) => {
      const k = diaDe(s.started_at);
      return k >= de && k <= ate;
    });
  }, [allQ.data, de, ate]);

  const periodo = useMemo(() => {
    if (!de || !ate) return null;
    const rotulo = `${brDoDia(de)} a ${brDoDia(ate)}`;
    return resumoDoCiclo(sessoesDoPeriodo, { inicio: de, fim: ate, rotulo });
  }, [de, ate, sessoesDoPeriodo]);

  const fichaSessions = useMemo(() => {
    if (scope === "tudo") return sessoesDoPeriodo;
    return (q.data ?? []).slice().sort((a, b) => a.started_at.localeCompare(b.started_at));
  }, [scope, sessoesDoPeriodo, q.data]);

  const fichaTotal = useMemo(
    () => fichaSessions.reduce((acc, s) => acc + (sessionSeconds(s) ?? 0), 0),
    [fichaSessions],
  );
  const fichaDias = useMemo(
    () => new Set(fichaSessions.filter((s) => s.ended_at).map((s) => dayKey(new Date(s.started_at)))).size,
    [fichaSessions],
  );

  const periodLabel = useMemo(() => {
    if (scope === "ciclo") return `Ciclo ${ciclo.rotulo}`;
    if (de && ate) return `Período ${brDoDia(de)} a ${brDoDia(ate)}`;
    return "todo o período";
  }, [scope, de, ate, ciclo]);

  const enviarPeriodo = async (contato: Contato) => {
    if (!periodo) return;
    setEnviando(contato.nome);
    try {
      const blob = await gerarPdfDoCiclo({
        ciclo: periodo.ciclo,
        dias: periodo.dias,
        totalSegundos: periodo.totalSegundos,
        diasTrabalhados: periodo.diasTrabalhados,
        nome: titularQ.data?.nome ?? "",
        cpf: titularQ.data?.cpf ?? "",
        localTrabalho: localQ.data?.endereco ?? null,
        valorHora,
        emitidoEm: new Date(),
        subtitulo: `Todos os registros — ${periodo.ciclo.rotulo}`,
        rotuloTotal: "TOTAL DO PERÍODO",
      });
      const r = await compartilharPdf(blob, { ciclo: periodo.ciclo }, contato.nome);
      toast.success(r === "enviado" ? "PDF pronto. Escolha o WhatsApp e o contato." : "PDF baixado no celular.");
    } catch {
      toast.error("Não deu para gerar o PDF agora. Tente de novo.");
    } finally {
      setEnviando(null);
    }
  };

  const enviar = async (contato: Contato) => {
    setEnviando(contato.nome);
    try {
      const blob = await gerarPdfDoCiclo({
        ciclo,
        dias: resumo.dias,
        totalSegundos: resumo.totalSegundos,
        diasTrabalhados: resumo.diasTrabalhados,
        nome: titularQ.data?.nome ?? "",
        cpf: titularQ.data?.cpf ?? "",
        localTrabalho: localQ.data?.endereco ?? null,
        valorHora,
        emitidoEm: new Date(),
      });
      const r = await compartilharPdf(blob, { ciclo }, contato.nome);
      toast.success(r === "enviado" ? "PDF pronto. Escolha o WhatsApp e o contato." : "PDF baixado no celular.");
    } catch {
      toast.error("Não deu para gerar o PDF agora. Tente de novo.");
    } finally {
      setEnviando(null);
    }
  };

  return (
    <div className="space-y-6">
      {scope === "tudo" ? (
        <FullPeriod
          sessions={allQ.data ?? []}
          loading={allQ.isLoading}
          error={allQ.isError}
          onRetry={() => allQ.refetch()}
        />
      ) : q.isLoading ? (
        <div className="h-40 animate-pulse rounded-3xl bg-muted" />
      ) : q.isError ? (
        <section className="space-y-4 rounded-3xl bg-warning p-6 text-warning-foreground">
          <p className="flex items-center gap-2 text-lg font-bold">
            <WifiOff className="h-6 w-6" /> Sem conexão com seus horários
          </p>
          <p className="text-base">
            Não conseguimos carregar este ciclo agora. Confira a internet e tente de novo. Nada foi perdido.
          </p>
          <button
            onClick={() => q.refetch()}
            className="flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl bg-card px-4 text-lg font-bold text-foreground"
          >
            <RefreshCw className="h-6 w-6" /> TENTAR DE NOVO
          </button>
        </section>
      ) : (
        <>
          <ResumoCicloCard
            rotulo={ciclo.rotulo}
            fechado={fechado}
            onAnterior={() => setOffset((o) => o - 1)}
            onSeguinte={offset < 0 ? () => setOffset((o) => o + 1) : null}
            totalSegundos={resumo.totalSegundos}
            diasTrabalhados={resumo.diasTrabalhados}
            entradas={resumo.entradas}
            rateYm={rateYm}
            totals={{
              totalSeconds: resumo.totalSegundos,
              daysWorked: resumo.diasTrabalhados,
              sessionCount: resumo.entradas,
            }}
          />

          {abertas.length > 0 && (
            <section className="rounded-3xl bg-warning p-5 text-warning-foreground">
              <p className="flex items-center gap-2 text-lg font-bold">
                <AlertTriangle className="h-6 w-6" /> Você esqueceu de finalizar?
              </p>
              <p className="mt-1 text-base">Essas horas só entram na soma depois que você informar a saída.</p>
              {abertas.map((s) => (
                <div key={s.id} className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-base font-bold">
                    Entrada {fmtDate(s.started_at)} às {fmtTime(s.started_at)}
                  </span>
                  <button
                    onClick={() => setFixing(s)}
                    className="min-h-14 rounded-xl bg-card px-4 text-base font-bold text-foreground"
                  >
                    Informar saída
                  </button>
                </div>
              ))}
            </section>
          )}

          <AcoesDoCiclo
            fechado={fechado}
            rotulo={`Ciclo ${ciclo.rotulo}`}
            enviando={enviando}
            onEnviar={enviar}
            onImprimir={() => window.print()}
            onTudo={() => setScope("tudo")}
            valorHora={valorHora}
            totalSegundos={resumo.totalSegundos}
          />

          {resumo.entradas === 0 ? (
            <section className="rounded-3xl bg-card p-8 text-center shadow-soft">
              <CalendarX className="mx-auto h-12 w-12 text-muted-foreground" />
              <p className="mt-4 text-xl font-bold">Nenhum horário neste ciclo</p>
              <p className="mt-2 text-base text-muted-foreground">
                O ciclo {ciclo.rotulo} vai do dia 21 do mês passado ao dia 20 deste mês.
              </p>
            </section>
          ) : (
            <TabelaDoCiclo dias={resumo.dias} totalSegundos={resumo.totalSegundos} />
          )}

          <ProvaIntegridade />
        </>
      )}

      {scope === "tudo" && (
        <>
          <button
            onClick={() => setScope("ciclo")}
            className="no-print min-h-16 w-full rounded-2xl bg-secondary px-4 text-lg font-bold text-secondary-foreground"
          >
            VOLTAR PARA O CICLO
          </button>
          <section className="no-print space-y-3 rounded-3xl border-2 border-primary bg-card p-5 shadow-soft">
            <h2 className="font-display text-lg font-extrabold text-primary">ESCOLHER O PERÍODO</h2>
            <div className="flex gap-3">
              <label className="flex-1 text-sm font-bold">
                De
                <input
                  type="date"
                  value={de}
                  onChange={(e) => setDe(e.target.value)}
                  className="mt-1 min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-base font-normal"
                />
              </label>
              <label className="flex-1 text-sm font-bold">
                Até
                <input
                  type="date"
                  value={ate}
                  onChange={(e) => setAte(e.target.value)}
                  className="mt-1 min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-base font-normal"
                />
              </label>
            </div>
            {periodo && (
              <p className="text-base font-bold">
                {periodo.ciclo.rotulo} · {periodo.diasTrabalhados} dia(s) trabalhado(s) ·{" "}
                {formatDuration(periodo.totalSegundos)}
              </p>
            )}
          </section>

          <AcoesDoCiclo
            fechado
            rotulo={periodLabel}
            enviando={enviando}
            onEnviar={enviarPeriodo}
            onImprimir={() => window.print()}
            onTudo={null}
            valorHora={null}
            totalSegundos={fichaTotal}
          />
        </>
      )}

      <FichaPonto
        sessions={fichaSessions}
        periodo={{ rotulo: periodLabel, de: null, ate: null }}
        valorHora={valorHora}
        totalSeconds={fichaTotal}
        diasTrabalhados={fichaDias}
        nome={titularQ.data?.nome ?? ""}
        cpf={titularQ.data?.cpf ?? ""}
        localTrabalho={localQ.data?.endereco ?? null}
      />

      <FixDialog session={fixing} onClose={() => setFixing(null)} />
    </div>
  );
}

/** Resumo do ciclo, com o campo do valor da hora. */
function ResumoCicloCard({
  rotulo,
  fechado,
  onAnterior,
  onSeguinte,
  totalSegundos,
  diasTrabalhados,
  entradas,
  rateYm,
  totals,
}: {
  rotulo: string;
  fechado: boolean;
  onAnterior: () => void;
  onSeguinte: (() => void) | null;
  totalSegundos: number;
  diasTrabalhados: number;
  entradas: number;
  rateYm: { y: number; m: number };
  totals: { totalSeconds: number; daysWorked: number; sessionCount: number };
}) {
  const qc = useQueryClient();
  const rateQ = useQuery({ queryKey: ["rate", rateYm.y, rateYm.m], queryFn: () => fetchRate(rateYm.y, rateYm.m) });
  const [text, setText] = useState("");
  useEffect(() => {
    setText(rateQ.data != null ? String(rateQ.data).replace(".", ",") : "");
  }, [rateQ.data, rateYm.y, rateYm.m]);
  const parsed = text.trim() ? Number(text.replace(/\./g, "").replace(",", ".")) : null;
  const valid = parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  const save = useMutation({
    mutationFn: () => saveRate(rateYm.y, rateYm.m, valid, totals),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rate", rateYm.y, rateYm.m] }),
    onError: () => toast.error("Não foi possível salvar o valor. Tente de novo."),
  });

  return (
    <section className="rounded-3xl border-2 border-primary bg-card p-6 shadow-soft">
      <div className="flex items-center gap-2">
        <button
          aria-label="Ciclo anterior"
          onClick={onAnterior}
          className="rounded-2xl bg-secondary p-3"
        >
          <ChevronLeft className="h-7 w-7" />
        </button>
        <div className="flex-1 text-center">
          <h2 className="font-display text-lg font-extrabold text-primary">CICLO {rotulo}</h2>
          <span
            className={`mt-1 inline-block rounded-full px-3 py-0.5 text-xs font-bold ${fechado ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}
          >
            {fechado ? "FECHADO" : "EM ANDAMENTO"}
          </span>
        </div>
        <button
          aria-label="Próximo ciclo"
          onClick={onSeguinte ?? undefined}
          disabled={!onSeguinte}
          className="rounded-2xl bg-secondary p-3 disabled:opacity-30"
        >
          <ChevronRight className="h-7 w-7" />
        </button>
      </div>
      <p className="mt-4 text-xl font-bold text-muted-foreground">Total trabalhado</p>
      <p className="font-display text-4xl font-extrabold text-primary">{formatDuration(totalSegundos)}</p>
      <dl className="mt-4 space-y-2 border-t pt-3 text-base">
        <div className="flex justify-between">
          <dt>Dias com trabalho</dt>
          <dd className="font-bold">{diasTrabalhados}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Entradas registradas</dt>
          <dd className="font-bold">{entradas}</dd>
        </div>
      </dl>
      <label className="mt-6 block">
        <span className="mb-1 block text-base font-bold">Quanto você ganha por hora? (opcional)</span>
        <span className="mb-2 block text-sm text-muted-foreground">
          Preencha só se quiser ver o valor a receber. Pode deixar vazio.
        </span>
        <div className="flex items-center gap-2 rounded-2xl border-2 border-input bg-background px-4 focus-within:border-primary">
          <span className="text-xl font-bold text-muted-foreground">R$</span>
          <input
            inputMode="decimal"
            placeholder="0,00"
            className="w-full bg-transparent py-3 text-lg outline-none"
            value={text}
            onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ""))}
            onBlur={() => save.mutate()}
          />
        </div>
      </label>
      {valid !== null && (
        <div className="mt-4 flex items-center justify-between rounded-2xl bg-accent p-4">
          <span className="text-base font-bold text-accent-foreground">Valor a receber</span>
          <span className="font-display text-2xl font-extrabold text-accent-foreground">
            {formatBRL(earningsCents(totalSegundos, valid))}
          </span>
        </div>
      )}
    </section>
  );
}

/** Tabela do ciclo: horas de cada dia em amarelo, total do ciclo em azul. */
function TabelaDoCiclo({
  dias,
  totalSegundos,
}: {
  dias: ReturnType<typeof resumoDoCiclo>["dias"];
  totalSegundos: number;
}) {
  const comTrabalho = dias.filter((d) => d.sessoes.length > 0);
  return (
    <section className="overflow-hidden rounded-3xl bg-card shadow-soft">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="bg-secondary text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Dia</th>
            <th className="px-2 py-2">Entrada</th>
            <th className="px-2 py-2">Saída</th>
            <th className="px-3 py-2 text-right">Total do dia</th>
          </tr>
        </thead>
        <tbody>
          {comTrabalho.map((d) => {
            const linhas = d.sessoes.length;
            return (
              <Fragment key={d.key}>
                {d.sessoes.map((s, i) => (
                  <tr key={s.id} className={i === linhas - 1 ? "border-b border-border" : ""}>
                    {i === 0 && (
                      <td rowSpan={linhas} className="bg-accent/40 px-3 py-3 align-top">
                        <div className="font-bold">{d.dow}</div>
                        <div className="text-muted-foreground">
                          {String(d.dia).padStart(2, "0")}/{String(d.mes).padStart(2, "0")}
                        </div>
                      </td>
                    )}
                    <td className="px-2 py-2.5">
                      {fmtTime(s.started_at)}
                      {s.start_geo_status === STATUS_ENTRADA_AUTO && (
                        <div className="text-xs text-muted-foreground">entrada automática</div>
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      {s.ended_at ? (
                        <>
                          <span className={sessaoSuspeita(s) ? "font-bold text-destructive" : undefined}>
                            {fmtTime(s.ended_at)}
                          </span>
                          {sessaoSuspeita(s) && (
                            <span className="ml-1 rounded bg-destructive/20 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-destructive">
                              conferir
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="font-bold text-destructive">em aberto</span>
                      )}
                      {observacaoSaidaAutomatica(s.end_geo_status) && (
                        <div className="text-xs text-muted-foreground">fechada automaticamente</div>
                      )}
                    </td>
                    {i === 0 && (
                      <td rowSpan={linhas} className="px-3 py-2.5 text-right align-top">
                        <span
                          className={
                            diaSuspeito(d.segundos)
                              ? "inline-block rounded-lg bg-destructive/20 px-2 py-1 font-bold text-destructive"
                              : "inline-block rounded-lg bg-amber-400/20 px-2 py-1 font-bold text-amber-300"
                          }
                        >
                          {formatDuration(d.segundos)}
                        </span>
                        {diaSuspeito(d.segundos) && (
                          <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-destructive">
                            conferir
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-blue-600 text-white">
            <td colSpan={3} className="px-3 py-3 text-sm font-bold uppercase tracking-wide">
              Total do ciclo
            </td>
            <td className="px-3 py-3 text-right font-display text-xl font-extrabold">
              {formatDuration(totalSegundos)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/** Os botões do fim da tela: PDF pelo WhatsApp, impressão e o período inteiro. */
function AcoesDoCiclo({
  fechado,
  rotulo,
  enviando,
  onEnviar,
  onImprimir,
  onTudo,
  valorHora,
  totalSegundos,
  mostrarEnvio = true,
}: {
  mostrarEnvio?: boolean;
  fechado: boolean;
  rotulo: string;
  enviando: string | null;
  onEnviar: (contato: Contato) => void;
  onImprimir: () => void;
  onTudo: (() => void) | null;
  valorHora: number | null;
  totalSegundos: number;
}) {
  return (
    <section className="no-print space-y-4 rounded-3xl border-2 border-primary bg-card p-5 shadow-soft">
      <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-primary">
        <ShieldCheck className="h-6 w-6" /> HISTÓRICO DO CICLO
      </h2>
      <p className="text-sm text-muted-foreground">
        {rotulo} · {formatDuration(totalSegundos)}
        {valorHora !== null ? ` · ${formatBRL(earningsCents(totalSegundos, valorHora))}` : ""}
      </p>

      {/* Um botao por contato: o WhatsApp do celular manda um arquivo para um
          contato por vez, entao cada envio e um toque. */}
      {mostrarEnvio && CONTATOS.map((c) => (
        <div key={c.numero} className="space-y-1">
          <button
            onClick={() => onEnviar(c)}
            disabled={!fechado || enviando !== null || !telefoneValido(c.numero)}
            className="flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-primary px-4 text-base font-extrabold text-primary-foreground disabled:opacity-50"
          >
            <Share2 className="h-6 w-6" />
            {enviando === c.nome ? "GERANDO O PDF…" : `ENVIAR PARA ${c.nome.toUpperCase()}`}
          </button>
          <p className="text-center text-sm text-muted-foreground">
            {telefoneValido(c.numero) ? "WhatsApp" : "Número incompleto:"} {telefoneVisivel(c.numero)} ·{" "}
            <a className="font-bold text-primary underline" href={`https://wa.me/${c.numero}`}>
              abrir a conversa
            </a>
          </p>
        </div>
      ))}
      {mostrarEnvio && !fechado && (
        <p className="text-center text-base font-bold text-muted-foreground">
          O envio abre no dia 21, quando o ciclo fecha.
        </p>
      )}

      <button
        onClick={onImprimir}
        className="flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-secondary px-4 text-base font-bold text-secondary-foreground"
      >
        <Printer className="h-6 w-6" /> IMPRIMIR FICHA / GERAR PDF
      </button>

      {onTudo && (
        <button
          onClick={onTudo}
          className="min-h-14 w-full rounded-2xl border-2 border-border bg-card px-4 text-base font-bold text-foreground"
        >
          VER TODO O PERÍODO
        </button>
      )}
    </section>
  );
}

function FullPeriod({
  sessions,
  loading,
  error,
  onRetry,
}: {
  sessions: Session[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const total = sessions.reduce((acc, s) => acc + (s.ended_at ? (sessionSeconds(s) ?? 0) : 0), 0);
  const dias = new Set(sessions.filter((s) => s.ended_at).map((s) => dayKey(new Date(s.started_at)))).size;

  if (loading) return <div className="h-40 animate-pulse rounded-3xl bg-muted" />;
  if (error)
    return (
      <section className="space-y-4 rounded-3xl bg-warning p-6 text-warning-foreground">
        <p className="text-lg font-bold">Não deu para carregar o histórico completo.</p>
        <button onClick={onRetry} className="flex min-h-16 w-full items-center justify-center gap-2 rounded-2xl bg-card px-4 text-lg font-bold text-foreground">
          <RefreshCw className="h-6 w-6" /> TENTAR DE NOVO
        </button>
      </section>
    );

  return (
    <>
      <section className="rounded-3xl border-2 border-primary bg-card p-6 shadow-soft">
        <h2 className="font-display text-2xl font-extrabold text-primary">TODO O PERÍODO</h2>
        <p className="mt-4 text-xl font-bold text-muted-foreground">Total trabalhado</p>
        <p className="font-display text-4xl font-extrabold text-primary">{formatDuration(total)}</p>
        <dl className="mt-4 space-y-2 border-t pt-3 text-base">
          <div className="flex justify-between"><dt>Dias com trabalho</dt><dd className="font-bold">{dias}</dd></div>
          <div className="flex justify-between"><dt>Entradas registradas</dt><dd className="font-bold">{sessions.length}</dd></div>
        </dl>
      </section>

      <section className="overflow-hidden rounded-3xl bg-card shadow-soft">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="bg-secondary text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Dia</th>
              <th className="px-2 py-2">Entrada</th>
              <th className="px-2 py-2">Saída</th>
              <th className="px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {sessions.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">Nada registrado ainda.</td></tr>
            )}
            {sessions.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="px-3 py-3 font-bold">{fmtDate(s.started_at)}</td>
                <td className="px-2 py-2.5">
                  {fmtTime(s.started_at)}
                  {s.start_geo_status === STATUS_ENTRADA_AUTO && (
                    <div className="text-xs text-muted-foreground">entrada automática</div>
                  )}
                </td>
                <td className="px-2 py-2.5">
                  {s.ended_at ? fmtTime(s.ended_at) : <span className="font-bold text-destructive">em aberto</span>}
                  {observacaoSaidaAutomatica(s.end_geo_status) && (
                    <div className="text-xs text-muted-foreground">fechada automaticamente</div>
                  )}
                </td>
                <td className="px-3 py-3 text-right font-bold">{s.ended_at ? formatDuration(sessionSeconds(s) ?? 0) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function FixDialog({ session, onClose }: { session: Session | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const fechada = !!session?.ended_at;

  // Sessão já fechada abre com a saída atual preenchida: corrigir, não digitar do zero.
  useEffect(() => {
    setValue(session?.ended_at ? isoToLocalInput(session.ended_at) : "");
    setReason("");
  }, [session]);
  const fix = useMutation({
    mutationFn: async () => {
      const iso = localInputToIso(value);
      if (!session) throw new Error("Sessão inválida.");
      if (iso <= session.started_at) throw new Error("A saída precisa ser depois da entrada.");
      if (new Date(iso) > new Date()) throw new Error("A saída não pode ser no futuro.");
      // Passa pela funcao do banco: exige motivo, audita e recalcula o lacre.
      const err = await fixSession(session.id, iso, reason);
      if (err) throw new Error(err);
    },
    onSuccess: () => {
      toast.success(fechada ? "Correção salva. O lacre do dia foi refeito." : "Saída registrada! As horas entraram na soma.");
      qc.invalidateQueries();
      setReason("");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar. Tente de novo."),
  });
  return (
    <Dialog open={!!session} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-2xl">
            {fechada ? "Corrigir horário de saída" : "Informar horário de saída"}
          </DialogTitle>
        </DialogHeader>
        {session && <p className="text-lg">Entrada: {fmtDate(session.started_at)} às {fmtTime(session.started_at)}</p>}
        {fechada && session?.ended_at && (
          <p className="text-base text-muted-foreground">
            Registrado agora: saída em {fmtDate(session.ended_at)} às {fmtTime(session.ended_at)}.
          </p>
        )}
        <p className="text-base text-muted-foreground">Escolha abaixo o horário em que você parou de trabalhar.</p>
        <input type="datetime-local" className="w-full rounded-2xl border-2 border-input px-4 py-4 text-xl" value={value} onChange={(e) => setValue(e.target.value)} />
        <label className="block">
          <span className="mb-1 block text-base font-bold">Por que está corrigindo?</span>
          <span className="mb-2 block text-sm text-muted-foreground">
            Fica registrado na auditoria com o lacre anterior, e o lacre do dia é recalculado.
          </span>
          <input
            placeholder="Ex.: esqueci de finalizar e parei às 17h"
            className="w-full rounded-2xl border-2 border-input bg-background px-4 py-4 text-lg"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button
          disabled={!value || reason.trim().length < 3 || fix.isPending}
          onClick={() => fix.mutate()}
          className="btn-giant btn-start !min-h-16 !text-xl"
        >
          {fechada ? "SALVAR CORREÇÃO" : "SALVAR SAÍDA"}
        </button>
      </DialogContent>
    </Dialog>
  );
}

/** "2026-11-20" -> "20/11/2026". */
const brDoDia = (dia: string): string => dia.split("-").reverse().join("/");
