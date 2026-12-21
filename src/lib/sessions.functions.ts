// Client-callable endpoints. Each handler runs on the server and lazily imports
// the service-role data layer, so no privileged code or key reaches the bundle.
import { createServerFn } from "@tanstack/react-start";
import { toMonthInput, toMonthRateInput, toRangeInput } from "./validation";

/**
 * Executa o corpo do handler registrando a falha real no log do servidor.
 *
 * Sem isto, uma falha de banco (Supabase fora do ar, chave ausente, projeto
 * suspenso) chega ao navegador como um erro generico — e a tela, sem saber a
 * causa, culpa a internet de quem usa. O `console.error` daqui aparece no log
 * da Vercel (Deployments → Functions), que é onde a causa de verdade é lida.
 */
async function registrar<T>(nome: string, corpo: () => Promise<T>): Promise<T> {
  try {
    return await corpo();
  } catch (erro) {
    const detalhe = erro instanceof Error ? `${erro.name}: ${erro.message}` : String(erro);
    console.error(`[serverFn ${nome}] falhou: ${detalhe}`, erro);
    throw erro;
  }
}

const devicePattern = /^[A-Za-z0-9-]{16,64}$/;

/** Erro unico de aparelho nao liberado: a tela reconhece esta frase. */
const MSG_APARELHO = "Este aparelho não está liberado. Digite a senha de 6 números.";

/** Normaliza o codigo do aparelho que veio na chamada. */
function toDeviceInput(data: { device?: string } | undefined): { device: string } {
  if (typeof data?.device !== "string" || !devicePattern.test(data.device)) {
    throw new Error(MSG_APARELHO);
  }
  return { device: data.device };
}

/**
 * A senha protege a LEITURA, nao so a tela.
 *
 * Antes, as funcoes de leitura respondiam para qualquer um que soubesse o
 * endereco do site: historico, ficha, CPF e coordenadas eram publicos, porque
 * a trava do aparelho vivia no navegador. Agora o servidor so entrega dado
 * pessoal para um aparelho que esta em `trusted_devices` — e entrar nessa lista
 * exige a senha de 6 numeros (device_authorize).
 */
async function exigirAparelho(device: string): Promise<void> {
  const { checkDevice } = await import("./sessions.server");
  const r = await checkDevice(device);
  if (!r.conhecido) throw new Error(MSG_APARELHO);
}

export const getOpenSession = createServerFn({ method: "GET" })
  .validator(toDeviceInput)
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectOpenSession } = await import("./sessions.server");
    return registrar("getOpenSession", () => selectOpenSession());
  });

export const getSessionsBetween = createServerFn({ method: "GET" })
  .validator((data: { from: string; to: string; device?: string }) => ({
    ...toRangeInput(data),
    ...toDeviceInput(data),
  }))
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectSessionsBetween } = await import("./sessions.server");
    return registrar("getSessionsBetween", () => selectSessionsBetween(data.from, data.to));
  });

export const getAllSessions = createServerFn({ method: "GET" })
  .validator(toDeviceInput)
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectAllSessions } = await import("./sessions.server");
    return registrar("getAllSessions", () => selectAllSessions());
  });

export const getTitular = createServerFn({ method: "GET" })
  .validator(toDeviceInput)
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectTitular } = await import("./sessions.server");
    return registrar("getTitular", () => selectTitular());
  });

export const getAllRates = createServerFn({ method: "GET" })
  .validator(toDeviceInput)
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectAllRates } = await import("./sessions.server");
    return registrar("getAllRates", () => selectAllRates());
  });

/**
 * Estado de integridade do banco: impressao digital do schema e ultimo marco.
 * Continua sem aparelho de proposito: nao devolve dado pessoal nenhum (so o
 * hash da estrutura), e precisa responder para a conferencia e para o cron.
 */
export const getIntegrityState = createServerFn({ method: "GET" }).handler(async () => {
  const { selectIntegrityState } = await import("./sessions.server");
  return registrar("getIntegrityState", () => selectIntegrityState());
});

/**
 * Confere a senha de confirmacao no servidor. O aplicativo nunca ve o hash, e a
 * funcao do banco ainda bloqueia por 5 minutos depois de 5 erros seguidos.
 */
export const checkPin = createServerFn({ method: "POST" })
  .validator((data: { pin: string; device?: string }) => {
    if (typeof data?.pin !== "string" || !/^[0-9]{6}$/.test(data.pin)) {
      throw new Error("A senha tem 6 números.");
    }
    return { pin: data.pin, ...toDeviceInput(data) };
  })
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { verifyPin } = await import("./sessions.server");
    return registrar("checkPin", () => verifyPin(data.pin));
  });

const geoFields = (d: { lat?: unknown; lng?: unknown; geoStatus?: unknown }) => {
  const num = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    // Faixa valida do planeta: descarta valor corrompido em vez de gravar lixo.
    return n;
  };
  const lat = num(d.lat);
  const lng = num(d.lng);
  const valid =
    lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  return {
    lat: valid ? lat : null,
    lng: valid ? lng : null,
    geoStatus: typeof d.geoStatus === "string" ? d.geoStatus.slice(0, 20) : null,
  };
};

const isIso = (v: unknown): v is string =>
  typeof v === "string" && !Number.isNaN(new Date(v).getTime());

export const startWork = createServerFn({ method: "POST" })
  .validator(
    (
      data:
        | {
            at?: string;
            lat?: number | null;
            lng?: number | null;
            geoStatus?: string | null;
            device?: string;
          }
        | undefined,
    ) => {
      if (data?.at !== undefined && !isIso(data.at)) throw new Error("Horário inválido.");
      return { at: data?.at, ...geoFields(data ?? {}), ...toDeviceInput(data) };
    },
  )
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { insertStart } = await import("./sessions.server");
    return registrar("startWork", () =>
      insertStart({ startedAt: data.at, lat: data.lat, lng: data.lng, geoStatus: data.geoStatus }),
    );
  });

export const endWork = createServerFn({ method: "POST" })
  .validator(
    (data: {
      id: string;
      endedAt?: string;
      lat?: number | null;
      lng?: number | null;
      geoStatus?: string | null;
      device?: string;
    }) => {
      if (!data?.id) throw new Error("Sessão inválida.");
      if (data.endedAt !== undefined && !isIso(data.endedAt)) throw new Error("Horário inválido.");
      return { id: data.id, endedAt: data.endedAt, ...geoFields(data), ...toDeviceInput(data) };
    },
  )
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { updateEnd } = await import("./sessions.server");
    return registrar("endWork", () =>
      updateEnd({
        id: data.id,
        endedAt: data.endedAt,
        lat: data.lat,
        lng: data.lng,
        geoStatus: data.geoStatus,
      }),
    );
  });

/** Correcao com motivo: passa pela funcao do banco, que audita e recalcula o lacre. */
export const correctWork = createServerFn({ method: "POST" })
  .validator((data: { id: string; endedAt: string; reason: string; device?: string }) => {
    if (!data?.id) throw new Error("Sessão inválida.");
    if (!isIso(data.endedAt)) throw new Error("Horário inválido.");
    if (!data.reason || data.reason.trim().length < 3)
      throw new Error("Informe o motivo da correção.");
    return {
      id: data.id,
      endedAt: data.endedAt,
      reason: data.reason.trim().slice(0, 300),
      ...toDeviceInput(data),
    };
  })
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { correctEnd } = await import("./sessions.server");
    return registrar("correctWork", () => correctEnd(data.id, data.endedAt, data.reason));
  });

export const getMonthRate = createServerFn({ method: "GET" })
  .validator((data: { year: number | string; month: number | string; device?: string }) => ({
    ...toMonthInput(data),
    ...toDeviceInput(data),
  }))
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectMonthRate } = await import("./sessions.server");
    return registrar("getMonthRate", () => selectMonthRate(data.year, data.month));
  });

export const saveMonthRate = createServerFn({ method: "POST" })
  .validator((data: Parameters<typeof toMonthRateInput>[0] & { device?: string }) => ({
    ...toMonthRateInput(data),
    ...toDeviceInput(data),
  }))
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { upsertMonthRate } = await import("./sessions.server");
    await registrar("saveMonthRate", () => upsertMonthRate(data));
  });

/**
 * Este aparelho ja esta liberado? A resposta tambem diz quantos existem, para a
 * tela saber se precisa pedir a senha (aparelho novo) ou nao.
 */
export const checkDevice = createServerFn({ method: "POST" })
  .validator((data: { device: string }) => {
    if (typeof data?.device !== "string" || !devicePattern.test(data.device)) {
      throw new Error("Aparelho inválido.");
    }
    return { device: data.device };
  })
  .handler(async ({ data }) => {
    const { checkDevice: run } = await import("./sessions.server");
    return registrar("checkDevice", () => run(data.device));
  });

/**
 * Libera um aparelho novo. Exige a mesma senha de 6 numeros usada para bater o
 * ponto; o primeiro aparelho entra sozinho, senao nao haveria como comecar.
 * Por isso a senha vazia e aceita aqui: o banco so a dispensa quando a lista
 * ainda esta vazia — em qualquer outro caso, senha vazia nao libera nada.
 */
export const authorizeDevice = createServerFn({ method: "POST" })
  .validator((data: { device: string; pin: string }) => {
    if (typeof data?.device !== "string" || !devicePattern.test(data.device)) {
      throw new Error("Aparelho inválido.");
    }
    const pin = typeof data?.pin === "string" ? data.pin : "";
    if (pin !== "" && !/^[0-9]{6}$/.test(pin)) {
      throw new Error("A senha tem 6 números.");
    }
    return { device: data.device, pin };
  })
  .handler(async ({ data }) => {
    const { authorizeDevice: run } = await import("./sessions.server");
    return registrar("authorizeDevice", () => run(data.device, data.pin));
  });

/** Local de trabalho em uso agora (a empresa onde ele esta). */
export const getWorkplace = createServerFn({ method: "GET" })
  .validator(toDeviceInput)
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectWorkplace } = await import("./sessions.server");
    return registrar("getWorkplace", () => selectWorkplace());
  });

/** Troca o local de trabalho. Exige motivo e deixa rastro em workplace_audit. */
export const changeWorkplace = createServerFn({ method: "POST" })
  .validator(
    (data: {
      nome: string;
      endereco: string;
      reason: string;
      lat?: number | null;
      lng?: number | null;
      raioMetros?: number | null;
      device?: string;
    }) => {
      if (typeof data?.endereco !== "string" || data.endereco.trim().length < 5) {
        throw new Error("Informe o endereço do local de trabalho.");
      }
      if (typeof data?.reason !== "string" || data.reason.trim().length < 3) {
        throw new Error("Informe o motivo da troca de local.");
      }
      // Coordenada e opcional, mas so entra em par valido: meia coordenada nao
      // serve para medir distancia.
      const { lat, lng } = geoFields(data ?? {});
      const temCoordenada = lat !== null && lng !== null;
      const raio = Number(data?.raioMetros);
      const raioMetros = Number.isFinite(raio)
        ? Math.min(5000, Math.max(30, Math.round(raio)))
        : 300;
      return {
        nome: typeof data.nome === "string" ? data.nome.trim().slice(0, 120) : "",
        endereco: data.endereco.trim().slice(0, 200),
        reason: data.reason.trim().slice(0, 300),
        lat: temCoordenada ? lat : null,
        lng: temCoordenada ? lng : null,
        raioMetros,
        ...toDeviceInput(data),
      };
    },
  )
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { setWorkplace } = await import("./sessions.server");
    await registrar("changeWorkplace", () =>
      setWorkplace(data.nome, data.endereco, data.reason, data.lat, data.lng, data.raioMetros),
    );
  });

/** Histórico das trocas de local, para conferência. */
export const getWorkplaceHistory = createServerFn({ method: "GET" })
  .validator(toDeviceInput)
  .handler(async ({ data }) => {
    await exigirAparelho(data.device);
    const { selectWorkplaceHistory } = await import("./sessions.server");
    return registrar("getWorkplaceHistory", () => selectWorkplaceHistory());
  });
