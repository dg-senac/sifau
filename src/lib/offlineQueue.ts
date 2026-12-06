import { supabase } from '@/lib/supabase';
import { uploadAnexo } from '@/lib/storage';

/**
 * Arquivo que acompanha um registro pendente (passo 10: foto no Storage).
 *
 * O arquivo viaja junto do registro, e não como item separado, por dois
 * motivos: a contagem do aviso de sincronização continua contando REGISTROS
 * (uma ocorrência com 3 fotos é 1 pendência, não 4), e a ordem fica garantida —
 * o arquivo sobe antes de a linha que o referencia ser gravada.
 */
export type ArquivoPendente = {
  /** Caminho no bucket, já montado antes do envio. */
  path: string;
  /** O arquivo em si, no formato que o `PhotoUpload` produz. */
  dataUrl: string;
  /** Linha de `public.anexos` a inserir depois que o vínculo existir. */
  anexo: Record<string, unknown>;
};

export type QueueItem = {
  id: string;
  table: string;
  op: 'insert' | 'update';
  payload: Record<string, unknown>;
  match?: Record<string, unknown>;
  label: string;
  createdAt: string;
  error?: string;
  /** Arquivos a subir para o Storage antes de gravar a linha. */
  uploads?: ArquivoPendente[];
};

/** Resultado de uma escrita na fila: os itens gravados e o destino da gravação. */
export type QueueWriteResult = { items: QueueItem[]; persisted: 'indexeddb' | 'local' };

// `sifau-offline-queue` era a única chave, com a fila inteira em JSON (fotos em
// base64 inclusive) — ~5 MB de cota, estourando na terceira foto de um turno.
// Agora cada pendência é uma entrada e o IndexedDB (cota de centenas de MB) é
// o armazenamento principal; o formato antigo é lido na migração.
const STORAGE_KEY = 'sifau-offline-queue';
const DB_NAME = 'sifau-offline';
const DB_VERSION = 1;
const STORE_NAME = 'fila';
/** Registro único por conta, para a leitura em massa (contagem, aviso) ser barata. */
const MIRROR_KEY = 'sifau-offline-queue-mirror';

type Listener = (queue: QueueItem[]) => void;
const listeners = new Set<Listener>();
let currentQueueUserId: string | null = null;
let flushing = false;
let lastQueue: QueueItem[] = [];
/** Última gravação caiu no localStorage (aparelho sem IndexedDB / sem cota). */
let storageReduced = false;
/** Promessa da escrita em andamento — `flushQueue` espera antes de ler. */
let pendingWrite: Promise<void> = Promise.resolve();

function getStorageKey(userId = currentQueueUserId): string {
  return `${STORAGE_KEY}:${userId ?? 'anonymous'}`;
}

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'chave' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB indisponível'));
    request.onblocked = () => reject(new Error('IndexedDB bloqueado por outra aba'));
  });
}

async function lerDoIndexedDb(userId: string): Promise<QueueItem[] | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    try {
      const itens = await new Promise<unknown>((resolve, reject) => {
        const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return (Array.isArray(itens) ? itens : [])
        .filter((registro): registro is { chave: string; item?: unknown } =>
          isRecord(registro) && typeof registro.chave === 'string')
        .filter((registro) => registro.chave.startsWith(`${userId}:`))
        .map((registro) => registro.item)
        .filter(isQueueItem)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } finally {
      db.close();
    }
  } catch (error) {
    console.error('Não foi possível ler a fila offline do IndexedDB:', error);
    return null;
  }
}

async function gravarNoIndexedDb(userId: string, queue: QueueItem[]): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      // Recomeça o conjunto desta conta: o que saiu da fila deixa de existir
      // no banco, sem deixar foto órfã ocupando espaço.
      for (const registro of queue) store.put({ chave: `${userId}:${registro.id}`, item: registro });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    // Segunda passada: apaga o que saiu da fila (registro enviado ou
    // descartado), para a foto não ficar ocupando espaço no aparelho.
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAllKeys();
      const mantidas = new Set(queue.map((registro) => `${userId}:${registro.id}`));
      request.onsuccess = () => {
        for (const chave of request.result) {
          if (typeof chave === 'string' && chave.startsWith(`${userId}:`) && !mantidas.has(chave)) {
            store.delete(chave);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Espelho pequeno no localStorage: só o necessário para a tela avisar pendências. */
function writeMirror(queue: QueueItem[]): void {
  try {
    const resumo = queue.map(({ id, table, op, payload, match, label, createdAt, error, uploads }) => ({
      id, table, op, payload, match, label, createdAt, error,
      uploads: uploads?.map(({ path, anexo }) => ({ path, anexo })),
    }));
    localStorage.setItem(MIRROR_KEY, JSON.stringify(resumo));
  } catch {
    // Sem espelho a fila continua no IndexedDB; só o aviso imediato se perde.
  }
}

function readMirror(): QueueItem[] {
  try {
    const raw = localStorage.getItem(MIRROR_KEY);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.map((item) => (isRecord(item) && Array.isArray(item.uploads)
      ? { ...item, uploads: [] }
      : item)).filter(isQueueItem);
  } catch {
    return [];
  }
}

/**
 * Isola os dados pendentes por conta neste aparelho compartilhado.
 *
 * A leitura é assíncrona (IndexedDB), mas o aviso da tela é imediato: quem
 * estava com pendências no formato antigo as vê no espelho e na migração.
 */
export function setQueueUser(userId: string | null) {
  if (currentQueueUserId === userId) return;
  currentQueueUserId = userId;
  const imediata = userId ? readMirror() : [];
  lastQueue = imediata;
  listeners.forEach((listener) => listener(imediata));
  if (!userId) return;
  pendingWrite = pendingWrite
    .then(async () => {
      const fila = await loadQueue(userId);
      if (currentQueueUserId !== userId) return;
      lastQueue = fila;
      listeners.forEach((listener) => listener(fila));
    })
    .catch(() => undefined);
}

export function createQueueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.random() * 16 | 0;
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function isRecoverableSyncError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (typeof error !== 'object' || error === null) return false;

  const details = error as { status?: unknown; statusCode?: unknown; code?: unknown; message?: unknown };
  const statusValue = details.status ?? details.statusCode;
  const status = typeof statusValue === 'number' ? statusValue : Number(statusValue);
  const code = typeof details.code === 'string' ? details.code : '';
  const message = typeof details.message === 'string' ? details.message.toLowerCase() : '';
  return status === 0 || status === 408 || status === 429 || status >= 500
    || /network|fetch|timeout|temporar|connection reset/.test(message)
    || ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH'].includes(code);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Um arquivo pendente só é válido se tiver caminho, conteúdo e linha de anexo. */
function isArquivoPendente(value: unknown): value is ArquivoPendente {
  return isRecord(value) &&
    typeof value.path === 'string' && value.path.length > 0 &&
    typeof value.dataUrl === 'string' && value.dataUrl.startsWith('data:') &&
    isRecord(value.anexo);
}

function isQueueItem(item: unknown): item is QueueItem {
  return isRecord(item) &&
    typeof item.id === 'string' && typeof item.table === 'string' &&
    (item.op === 'insert' || item.op === 'update') &&
    isRecord(item.payload) &&
    (item.op !== 'update' || (isRecord(item.match) && Object.keys(item.match).length > 0)) &&
    typeof item.label === 'string' && typeof item.createdAt === 'string' &&
    (item.uploads === undefined ||
      (Array.isArray(item.uploads) && item.uploads.every(isArquivoPendente)));
}

/** Formato antigo: lista JSON inteira, com as fotos em base64, no localStorage. */
function readLegacyQueue(userId: string): QueueItem[] {
  try {
    const raw = localStorage.getItem(getStorageKey(userId)) ?? localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isQueueItem) : [];
  } catch {
    return [];
  }
}

/**
 * Move a fila antiga (localStorage) para o IndexedDB e apaga a cópia antiga.
 * Roda uma vez; se falhar, a fila antiga continua legível e nenhuma pendência
 * é perdida.
 */
async function migrateLegacyQueue(userId: string): Promise<QueueItem[]> {
  const antiga = readLegacyQueue(userId);
  if (antiga.length === 0) return [];
  if (!hasIndexedDb()) return antiga;
  try {
    const atual = (await lerDoIndexedDb(userId)) ?? [];
    const porId = new Map<string, QueueItem>(atual.map((item) => [item.id, item]));
    for (const item of antiga) if (!porId.has(item.id)) porId.set(item.id, item);
    const fila = [...porId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    await gravarNoIndexedDb(userId, fila);
    try {
      localStorage.removeItem(getStorageKey(userId));
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Se a remoção falhar, a migração é idempotente e roda de novo depois.
    }
    return fila;
  } catch (error) {
    console.error('Não foi possível migrar a fila offline antiga:', error);
    return antiga;
  }
}

/** Lê a fila da conta: IndexedDB primeiro, migration do formato antigo depois. */
async function loadQueue(userId: string): Promise<QueueItem[]> {
  if (!hasIndexedDb()) return readLegacyQueue(userId);
  const fila = await lerDoIndexedDb(userId);
  if (fila) {
    if (fila.length > 0) return fila;
    const migrada = await migrateLegacyQueue(userId);
    return migrada.length > 0 ? migrada : fila;
  }
  return readLegacyQueue(userId);
}

/** Fila em memória para leitura síncrona da tela (atualizada a cada escrita). */
export function getQueue(): QueueItem[] {
  return lastQueue;
}

/**
 * `true` quando a fila está em modo reduzido (localStorage em vez de
 * IndexedDB). O banner de pendências avisa, porque nesse modo uma foto grande
 * pode não caber e o fiscal precisa saber disso em campo.
 */
export function isQueueStorageReduced(): boolean {
  return storageReduced;
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  listener(lastQueue);
  return () => listeners.delete(listener);
}

function publish(queue: QueueItem[]): void {
  lastQueue = queue;
  writeMirror(queue);
  listeners.forEach((listener) => listener(queue));
}

type QueueOperationInput =
  | { table: string; op: 'insert'; payload: Record<string, unknown>; label: string; uploads?: ArquivoPendente[] }
  | { table: string; op: 'update'; match: Record<string, unknown>; payload: Record<string, unknown>; label: string };

/**
 * Grava operações pendentes e devolve o destino da gravação.
 *
 * É assíncrona porque o IndexedDB é assíncrono — e os chamadores PRECISAM
 * aguardar: antes, o `try/catch` de `NewOccurrence`/`Inspection`/`AutoInfracao`
 * não pegava nada, porque a escrita acontecia depois do `catch` e uma falha de
 * cota virava `unhandledrejection` com o registro perdido.
 */
export async function enqueueBatch(operations: QueueOperationInput[]): Promise<QueueWriteResult> {
  if (!currentQueueUserId) throw new Error('A fila offline exige uma sessão de usuário ativa.');
  if (operations.length === 0) return { items: [], persisted: 'indexeddb' };
  if (operations.some((operation) => operation.op === 'update' && Object.keys(operation.match).length === 0)) {
    throw new Error('Uma operação offline de atualização precisa de um filtro seguro.');
  }
  // Uma gravação por vez: enfileirar duas coisas ao mesmo tempo não pode
  // perder uma delas por leitura desatualizada.
  await pendingWrite;

  const userId = currentQueueUserId;
  const items = operations.map((operation): QueueItem => {
    const id = createQueueId();
    const payload = operation.op === 'insert' && typeof operation.payload.id !== 'string'
      ? { ...operation.payload, id }
      : operation.payload;
    return { ...operation, payload, id, createdAt: new Date().toISOString() };
  });

  const base = await loadQueue(userId);
  const next = [...base, ...items];

  let persisted: QueueWriteResult['persisted'] = 'indexeddb';
  if (hasIndexedDb()) {
    try {
      await gravarNoIndexedDb(userId, next);
    } catch (error) {
      // Sem IndexedDB (ou sem cota), o formato antigo ainda funciona para
      // registros pequenos: melhor gravar com espaço limitado que perder tudo.
      console.error('IndexedDB indisponível; usando localStorage:', error);
      try {
        localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
        persisted = 'local';
      } catch (localError) {
        console.error('Não foi possível salvar a fila offline neste aparelho:', localError);
        throw localError;
      }
    }
  } else {
    try {
      localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
      persisted = 'local';
    } catch (localError) {
      console.error('Não foi possível salvar a fila offline neste aparelho:', localError);
      throw localError;
    }
  }

  storageReduced = persisted === 'local';
  if (currentQueueUserId === userId) publish(next);
  return { items, persisted };
}

/** Adiciona uma operação pendente com ID estável para tentativas idempotentes. */
export async function enqueue(
  table: string,
  payload: Record<string, unknown>,
  label: string,
  uploads?: ArquivoPendente[],
): Promise<QueueWriteResult> {
  return enqueueBatch([{ table, op: 'insert', payload, label, uploads }]);
}

export async function enqueueUpdate(
  table: string,
  match: Record<string, unknown>,
  payload: Record<string, unknown>,
  label: string,
): Promise<QueueWriteResult> {
  return enqueueBatch([{ table, op: 'update', payload, match, label }]);
}

async function replaceQueue(userId: string, next: QueueItem[]): Promise<void> {
  if (hasIndexedDb()) {
    try {
      await gravarNoIndexedDb(userId, next);
      try {
        localStorage.removeItem(getStorageKey(userId));
      } catch {
        // Cópia antiga: o IndexedDB é a fonte; a remoção pode ser repetida.
      }
    } catch (error) {
      console.error('Não foi possível atualizar a fila offline:', error);
      localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
    }
  } else {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(next));
  }
  if (currentQueueUserId === userId) publish(next);
}

export async function removeFromQueue(id: string): Promise<void> {
  if (!currentQueueUserId) return;
  const userId = currentQueueUserId;
  await pendingWrite;
  const next = (await loadQueue(userId)).filter((item) => item.id !== id);
  await replaceQueue(userId, next);
}

/** Envia pendências somente na sessão proprietária, mantendo falhas para retry. */
export async function flushQueue(): Promise<{ sent: number; remaining: number }> {
  if (flushing || !currentQueueUserId || !navigator.onLine) {
    return { sent: 0, remaining: getQueue().length };
  }

  // Nenhuma escrita em andamento pode ser atropelada pela leitura do envio.
  await pendingWrite;
  const queueUserId = currentQueueUserId;
  flushing = true;
  let sent = 0;

  try {
    const pending = await loadQueue(queueUserId);
    for (const item of pending) {
      if (!navigator.onLine || currentQueueUserId !== queueUserId) break;

      let error: { message: string } | null = null;
      if (item.op === 'update') {
        const { data, error: updateError } = await supabase
          .from(item.table)
          .update(item.payload)
          .match(item.match ?? {})
          .select('id');
        error = updateError;
        if (!error && (!data || data.length === 0)) {
          const atual = await loadQueue(queueUserId);
          await replaceQueue(queueUserId, atual.map((current) => current.id === item.id
            ? { ...current, error: 'O registro não foi atualizado; confirme se ele ainda existe e se sua conta tem acesso.' }
            : current));
          continue;
        }
      } else {
        // Os arquivos sobem ANTES da linha: o registro grava caminhos, e um
        // caminho sem arquivo é pior que um arquivo sem registro. O envio é
        // idempotente, então repetir depois de uma falha parcial é seguro.
        for (const arquivo of item.uploads ?? []) {
          try {
            await uploadAnexo(arquivo.path, arquivo.dataUrl);
          } catch (uploadError) {
            error = { message: `Falha ao enviar a foto: ${(uploadError as Error).message}` };
            break;
          }
        }

        if (!error) {
          const { error: insertError } = await supabase.from(item.table).upsert(
            { ...item.payload, id: item.payload.id ?? item.id },
            { onConflict: 'id', ignoreDuplicates: true },
          );
          error = insertError;
        }

        // Só com a linha gravada é que o vínculo existe para os anexos.
        if (!error) {
          for (const arquivo of item.uploads ?? []) {
            const { error: anexoError } = await supabase
              .from('anexos')
              .upsert(arquivo.anexo, { onConflict: 'id', ignoreDuplicates: true });
            if (anexoError) {
              // O arquivo e o caminho já estão salvos; o que falta é a
              // descrição do arquivo. Vale registrar sem descartar o pendente.
              console.error('Anexo gravado sem descrição:', anexoError);
              break;
            }
          }
        }
      }

      // Uma troca de usuário durante a requisição não pode modificar a fila de outra conta.
      if (currentQueueUserId !== queueUserId) break;
      const atual = await loadQueue(queueUserId);
      if (error) {
        await replaceQueue(queueUserId, atual.map((current) => current.id === item.id
          ? { ...current, error: error.message }
          : current));
      } else {
        await replaceQueue(queueUserId, atual.filter((queued) => queued.id !== item.id));
        // Libera a memória da foto enviada assim que ela deixa a fila.
        sent += 1;
      }
    }

    return { sent, remaining: (await loadQueue(queueUserId)).length };
  } catch (error) {
    console.error('Falha inesperada ao sincronizar a fila offline:', error);
    return { sent, remaining: getQueue().length };
  } finally {
    flushing = false;
  }
}

/** Tenta sincronizar ao voltar online e por polling como fallback. */
export function startAutoSync(): () => void {
  const handleOnline = () => { void flushQueue(); };
  const intervalId = window.setInterval(() => {
    if (navigator.onLine) void flushQueue();
  }, 30000);

  window.addEventListener('online', handleOnline);
  if (navigator.onLine) void flushQueue();

  return () => {
    window.removeEventListener('online', handleOnline);
    window.clearInterval(intervalId);
  };
}
