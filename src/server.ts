import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { BUILD } from "./lib/version";

// Registro de partida no log do servidor (Vercel → Deployments → Functions).
// Serve para conferir, do lado de fora do celular, QUAL versao esta no ar e
// desde quando. A falha de conexao com o banco aparece logo depois, com o nome
// da funcao que falhou — e e isso que mostra a causa real em vez de "sem
// internet".
console.log(
  `[meu-ponto] servidor iniciado — versão ${BUILD.versao}, código de ${BUILD.modificadoEm}`,
);

// Batimento do banco. O plano gratuito do Supabase PAUSA o projeto depois de
// alguns dias sem uso — e o projeto pausado nao responde, o que aparecia no
// aplicativo como "sem internet". Este endpoint toca o banco de leve e e
// chamado por um cron diario (vercel.json), para o projeto nunca ficar tempo
// suficiente parado a ponto de ser pausado. Tambem serve de sonda honesta:
// diz se o banco respondeu e qual versao esta no ar, sem inventar causa.
async function healthResponse(): Promise<Response> {
  const corpo: { ok: boolean; versao: string; codigo: string; banco: string; fechadas: number } = {
    ok: false,
    versao: BUILD.versao,
    codigo: BUILD.modificadoEm,
    banco: "nao_verificado",
    fechadas: 0,
  };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("app_config").select("installation_id").limit(1);
    if (error) throw new Error(error.message);
    corpo.ok = true;
    corpo.banco = "respondeu";

    // Varredura diaria da sessao esquecida. O fechamento tambem roda em toda
    // leitura do app; este aqui garante que ele aconteca mesmo se ninguem abrir
    // o aplicativo naquele dia. O horario gravado e sempre 06:00, nao a hora em
    // que o cron passou.
    try {
      const { closeForgottenSessions } = await import("@/lib/sessions.server");
      corpo.fechadas = await closeForgottenSessions();
      if (corpo.fechadas > 0) {
        console.log("[meu-ponto] sessao esquecida fechada automaticamente as 06:00");
      }
    } catch (erro) {
      // A falha da varredura nao muda o diagnostico do banco.
      console.error("[meu-ponto] varredura de sessao esquecida falhou:", erro);
    }
  } catch (erro) {
    corpo.banco = erro instanceof Error ? erro.message : String(erro);
    console.error("[meu-ponto] batimento do banco falhou:", corpo.banco);
  }
  return new Response(JSON.stringify(corpo), {
    status: corpo.ok ? 200 : 503,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// Ponto automatico pelo GPS. Quem chama e o servico de localizacao do celular
// (MacroDroid/Automate no Android, Atalhos no iPhone ou um app proprio), porque
// o navegador nao acompanha o GPS com o aplicativo fechado. O token fica na
// variavel PONTO_TOKEN do Vercel; sem ela o endereco nao faz nada.
//
//   POST /api/ponto?acao=chegada&token=...&lat=-27.59&lng=-48.54
//   POST /api/ponto?acao=saida&token=...
async function pontoResponse(request: Request, url: URL): Promise<Response> {
  const json = (corpo: unknown, status: number) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });

  const esperado = process.env["PONTO_TOKEN"];
  if (!esperado) return json({ ok: false, motivo: "PONTO_TOKEN não configurado" }, 503);

  const recebido = request.headers.get("x-ponto-token") ?? url.searchParams.get("token") ?? "";
  if (recebido !== esperado) return json({ ok: false, motivo: "token inválido" }, 401);

  const acao = url.searchParams.get("acao");
  if (acao !== "chegada" && acao !== "saida") {
    return json({ ok: false, motivo: "acao deve ser chegada ou saida" }, 400);
  }

  const numero = (v: string | null) => {
    if (v === null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && Math.abs(n) <= 180 ? n : null;
  };
  const lat = numero(url.searchParams.get("lat"));
  const lng = numero(url.searchParams.get("lng"));

  try {
    const { pontoAutomatico } = await import("@/lib/sessions.server");
    const r = await pontoAutomatico(acao, { lat, lng });
    console.log(`[meu-ponto] ponto automático (${acao}): ${r.feito} — ${r.motivo}`);
    return json({ ok: true, acao, ...r }, 200);
  } catch (erro) {
    const motivo = erro instanceof Error ? erro.message : String(erro);
    console.error("[meu-ponto] ponto automático falhou:", motivo);
    return json({ ok: false, motivo }, 500);
  }
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") return healthResponse();
    if (url.pathname === "/api/ponto") return pontoResponse(request, url);
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
