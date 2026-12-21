import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { fetchRate, fetchSessionsBetween, fetchTitular, fetchWorkplace } from "@/lib/sessions-api";
import {
  cicloEmFoco,
  intervaloDoCiclo,
  podeEmitir,
  resumoDoCiclo,
  telefoneValido,
  type Contato,
} from "@/lib/ciclo";
import { compartilharPdf, gerarPdfDoCiclo } from "@/lib/pdf-ciclo";

/**
 * Atalho da tela inicial: do dia 21 em diante o ciclo fechou e este botao manda
 * o PDF do ciclo direto para um contato, sem passar pelo historico.
 */
export function BotaoEnviarCiclo({ contato }: { contato: Contato }) {
  const [agora] = useState(() => new Date());
  const [enviando, setEnviando] = useState(false);
  const ciclo = useMemo(() => cicloEmFoco(agora), [agora]);
  const { fromIso, toIso } = useMemo(() => intervaloDoCiclo(ciclo), [ciclo]);

  const sessoesQ = useQuery({
    queryKey: ["ciclo", ciclo.inicio, ciclo.fim],
    queryFn: () => fetchSessionsBetween(fromIso, toIso),
  });
  const titularQ = useQuery({ queryKey: ["titular"], queryFn: fetchTitular, staleTime: Infinity });
  const localQ = useQuery({ queryKey: ["workplace"], queryFn: fetchWorkplace, staleTime: 300_000 });
  const ano = Number(ciclo.fim.slice(0, 4));
  const mes = Number(ciclo.fim.slice(5, 7));
  const rateQ = useQuery({ queryKey: ["rate", ano, mes], queryFn: () => fetchRate(ano, mes) });

  const resumo = useMemo(() => resumoDoCiclo(sessoesQ.data ?? [], ciclo), [sessoesQ.data, ciclo]);
  const completo = telefoneValido(contato.numero);

  if (!podeEmitir(agora)) return null;

  const enviar = async () => {
    setEnviando(true);
    try {
      const blob = await gerarPdfDoCiclo({
        ciclo,
        dias: resumo.dias,
        totalSegundos: resumo.totalSegundos,
        diasTrabalhados: resumo.diasTrabalhados,
        nome: titularQ.data?.nome ?? "",
        cpf: titularQ.data?.cpf ?? "",
        localTrabalho: localQ.data?.endereco ?? null,
        valorHora: rateQ.data ?? null,
        emitidoEm: new Date(),
      });
      const r = await compartilharPdf(blob, { ciclo }, contato.nome);
      toast.success(r === "enviado" ? "Escolha o WhatsApp e o contato." : "PDF baixado no celular.");
    } catch {
      toast.error("Não deu para gerar o PDF agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="no-print fixed bottom-24 right-4 z-30 flex flex-col-reverse items-end gap-1.5">
      <button
        onClick={enviar}
        disabled={enviando || !completo}
        className="flex items-center gap-2 rounded-full border-2 border-primary bg-card px-4 py-2.5 text-sm font-bold text-primary shadow-soft disabled:opacity-60"
      >
        <Share2 className="h-4 w-4" />
        {enviando ? "Gerando o PDF…" : `Enviar p/ ${contato.nome}`}
      </button>
      {!completo && (
        <span className="rounded-full bg-destructive px-2 py-0.5 text-[11px] font-bold text-destructive-foreground">
          número incompleto
        </span>
      )}
    </div>
  );
}
