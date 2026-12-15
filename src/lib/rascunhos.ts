import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

type Rascunho<T> = { versao: 1; dados: T; atualizadoEm: string };
const DB_NOME = 'sifau-rascunhos';
const DB_VERSAO = 1;
const STORE = 'formularios';

function abrirBanco(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Armazenamento local não disponível neste aparelho.'));
      return;
    }
    const request = indexedDB.open(DB_NOME, DB_VERSAO);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'chave' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Não foi possível abrir o armazenamento de rascunhos.'));
    request.onblocked = () => reject(new Error('O armazenamento de rascunhos está ocupado por outra aba.'));
  });
}

function chaveDoRascunho(usuarioId: string, formulario: string): string {
  return `${usuarioId}:${formulario}`;
}

async function ler<T>(usuarioId: string, formulario: string): Promise<T | null> {
  const db = await abrirBanco();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(chaveDoRascunho(usuarioId, formulario));
      request.onsuccess = () => {
        const valor = request.result as Rascunho<T> | undefined;
        resolve(valor?.versao === 1 ? valor.dados : null);
      };
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

async function gravar<T>(usuarioId: string, formulario: string, dados: T): Promise<void> {
  const db = await abrirBanco();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({
        chave: chaveDoRascunho(usuarioId, formulario), versao: 1, dados, atualizadoEm: new Date().toISOString(),
      } satisfies Rascunho<T> & { chave: string });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Não foi possível salvar o rascunho.'));
      tx.onabort = () => reject(tx.error ?? new Error('O salvamento do rascunho foi cancelado.'));
    });
  } finally { db.close(); }
}

async function apagar(usuarioId: string, formulario: string): Promise<void> {
  const db = await abrirBanco();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(chaveDoRascunho(usuarioId, formulario));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Não foi possível remover o rascunho salvo.'));
      tx.onabort = () => reject(tx.error ?? new Error('A remoção do rascunho foi cancelada.'));
    });
  } finally { db.close(); }
}

/**
 * Rascunhos privados por conta e formulário, guardados no IndexedDB para
 * comportar os dados e fotos sem expor conteúdo no localStorage.
 */
export function useRascunho<T>(
  formulario: string,
  usuarioId: string | null,
  inicial: T,
  validar: (valor: unknown) => valor is T,
  vazio: (valor: T) => boolean,
) {
  const [dados, setDadosInternos] = useState(inicial);
  const [carregando, setCarregando] = useState(Boolean(usuarioId));
  const [restaurado, setRestaurado] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState('');
  const dadosRef = useRef(dados);
  const inicialRef = useRef(inicial);
  const validarRef = useRef(validar);
  const vazioRef = useRef(vazio);
  inicialRef.current = inicial;
  validarRef.current = validar;
  vazioRef.current = vazio;
  const prontoRef = useRef(!usuarioId);
  const persistirRef = useRef(true);
  const timerRef = useRef<number | null>(null);
  const identidade = usuarioId ? chaveDoRascunho(usuarioId, formulario) : null;
  dadosRef.current = dados;

  const setDados: Dispatch<SetStateAction<T>> = useCallback((valor) => {
    persistirRef.current = true;
    setDadosInternos((anterior) => {
      const proximo = typeof valor === 'function' ? (valor as (anterior: T) => T)(anterior) : valor;
      dadosRef.current = proximo;
      return proximo;
    });
  }, []);

  useEffect(() => {
    let ativo = true;
    prontoRef.current = false;
    persistirRef.current = true;
    setCarregando(Boolean(usuarioId));
    setRestaurado(false);
    setSalvo(false);
    setErro('');
    if (!usuarioId) {
      prontoRef.current = true;
      setDadosInternos(inicialRef.current);
      dadosRef.current = inicialRef.current;
      setCarregando(false);
      return () => { ativo = false; };
    }
    void ler<unknown>(usuarioId, formulario).then((guardado) => {
      if (!ativo) return;
      if (validarRef.current(guardado)) {
        setDadosInternos(guardado);
        dadosRef.current = guardado;
        setRestaurado(true);
      } else {
        setDadosInternos(inicialRef.current);
        dadosRef.current = inicialRef.current;
      }
      prontoRef.current = true;
      setCarregando(false);
    }).catch((falha: unknown) => {
      if (!ativo) return;
      setErro(falha instanceof Error ? falha.message : 'Não foi possível acessar os rascunhos deste aparelho.');
      prontoRef.current = true;
      setCarregando(false);
    });
    return () => { ativo = false; };
  }, [formulario, usuarioId]);

  useEffect(() => {
    if (!usuarioId || !identidade || !prontoRef.current || !persistirRef.current) return undefined;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const operacao = vazioRef.current(dados)
        ? apagar(usuarioId, formulario).then(() => { setSalvo(false); setRestaurado(false); })
        : gravar(usuarioId, formulario, dados).then(() => { setSalvo(true); });
      void operacao.then(() => {
        setErro('');
      }).catch((falha: unknown) => {
        setSalvo(false);
        setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar o rascunho neste aparelho.');
      });
    }, 220);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [dados, formulario, identidade, usuarioId]);

  // Navegar para outra tela ou fechar o app também grava o último estado.
  useEffect(() => () => {
    if (usuarioId && prontoRef.current && persistirRef.current && !vazioRef.current(dadosRef.current)) {
      void gravar(usuarioId, formulario, dadosRef.current).catch(() => undefined);
    }
  }, [formulario, usuarioId]);

  const concluir = useCallback(async () => {
    persistirRef.current = false;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    if (usuarioId) await apagar(usuarioId, formulario);
  }, [formulario, usuarioId]);

  const descartar = useCallback(async () => {
    persistirRef.current = false;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    if (usuarioId) await apagar(usuarioId, formulario);
    setRestaurado(false);
    setSalvo(false);
    setErro('');
    setDadosInternos(inicialRef.current);
    dadosRef.current = inicialRef.current;
    persistirRef.current = true;
  }, [formulario, usuarioId]);

  return { dados, setDados, carregando, restaurado, salvo, erro, concluir, descartar };
}

export type TipoRascunho = 'nova-ocorrencia' | 'nova-os';

/** Consulta somente os identificadores disponíveis; o conteúdo fica isolado e local. */
export async function rascunhosDisponiveis(usuarioId: string): Promise<TipoRascunho[]> {
  const tipos: TipoRascunho[] = ['nova-ocorrencia', 'nova-os'];
  const resultados = await Promise.allSettled(tipos.map((formulario) => ler<unknown>(usuarioId, formulario)));
  return tipos.filter((_, indice) => {
    const resultado = resultados[indice];
    return resultado.status === 'fulfilled' && resultado.value !== null;
  });
}
