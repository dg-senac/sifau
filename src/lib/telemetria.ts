// ============================================================================
// SIFAU — Telemetria de erros (sem dependência externa)
// ============================================================================
// Antes, um erro em produção só existia no `console.*` do aparelho do fiscal:
// ninguém da administração ficava sabendo. Este módulo é o ponto único por
// onde os erros saem do app:
//
//   * sempre vão para o console (comportamento atual, preservado);
//   * se `VITE_TELEMETRY_URL` estiver definido, são enviados por
//     `navigator.sendBeacon` para um coletor HTTP (Sentry, endpoint próprio,
//     etc.) — sem SDK, sem custo de bundle, e sem bloquear a tela.
//
// Sem a variável, nada sai do aparelho: o app continua funcionando igual.
// ============================================================================

type ContextoErro = Record<string, unknown>;

const TELEMETRY_URL = import.meta.env.VITE_TELEMETRY_URL as string | undefined;

let iniciado = false;

/** Relata um erro: console sempre; rede apenas quando há coletor configurado. */
export function relatarErro(erro: unknown, contexto: ContextoErro = {}): void {
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  const pilha = erro instanceof Error ? erro.stack : undefined;
  console.error('[SIFAU]', mensagem, contexto, pilha ?? '');

  if (!TELEMETRY_URL) return;
  try {
    const payload = JSON.stringify({
      app: 'sifau',
      mensagem,
      pilha,
      url: typeof window !== 'undefined' ? window.location.href : '',
      quando: new Date().toISOString(),
      ...contexto,
    });
    // sendBeacon sobrevive ao fechamento da página — é o caso do erro fatal.
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(TELEMETRY_URL, new Blob([payload], { type: 'application/json' }));
    }
  } catch {
    // Telemetria nunca pode quebrar o app que ela deveria observar.
  }
}

/** Liga os ouvintes globais uma única vez (chamado no `main.tsx`). */
export function iniciarTelemetria(): void {
  if (iniciado || typeof window === 'undefined') return;
  iniciado = true;

  window.addEventListener('error', (evento) => {
    relatarErro(evento.error ?? evento.message, { origem: 'window.onerror' });
  });
  window.addEventListener('unhandledrejection', (evento) => {
    relatarErro(evento.reason, { origem: 'unhandledrejection' });
  });
}
