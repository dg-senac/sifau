// ============================================================================
// SIFAU — Arquivos no Supabase Storage
// ============================================================================
// Até o passo 10 a foto era gravada em base64 DENTRO da linha do banco. Isso
// pesava ~7,8 MB por ciclo de fiscalização (ocorrência com 5 fotos mais
// vistoria com 3), e 99,7% desse peso era conteúdo que nenhuma tela exibe.
//
// Agora o arquivo vai para o bucket privado `sifau-anexos` e o banco guarda o
// caminho. Duas consequências que valem estar escritas aqui:
//
//   1. O caminho é MONTADO ANTES do upload, a partir do id do fiscal e do id do
//      anexo (que o app já gera na hora de enfileirar). Isso é o que permite
//      gravar a linha offline com o caminho certo e subir o arquivo depois,
//      sem precisar reescrever a linha.
//
//   2. O upload é idempotente (`upsert`). Se o app for fechado no meio do envio,
//      a próxima tentativa sobe o mesmo caminho de novo, sem duplicar arquivo.
//
// A política do bucket exige que a PRIMEIRA pasta do caminho seja o id do
// fiscal (`{fiscal_id}/{ano}/{mes}/{anexo_id}.jpg`). É por isso que o caminho
// não é escolhido pela tela: quem monta é esta função.
// ============================================================================

import { supabase } from '@/lib/supabase';

export const ANEXOS_BUCKET = 'sifau-anexos';

/** Momento do arquivo na linha do tempo: registro da ocorrência ou vistoria. */
export type Momento = 'antes' | 'depois';

/** Tipos aceitos pela tabela `public.anexos` (o CHECK do banco é a autoridade). */
export type TipoAnexo =
  | 'foto'
  | 'foto_depois'
  | 'assinatura'
  | 'documento'
  | 'relatorio'
  | 'auto_infracao'
  | 'anexo_mensagem';

/**
 * Monta o caminho do objeto no bucket.
 *
 * `{fiscal_id}/{ano}/{mes}/{anexo_id}.jpg` — o primeiro nível é o que a
 * política de acesso usa para separar um fiscal do outro.
 */
export function buildAnexoPath(
  fiscalId: string,
  anexoId: string,
  quando: Date = new Date(),
  extensao = 'jpg',
): string {
  const ano = String(quando.getFullYear());
  const mes = String(quando.getMonth() + 1).padStart(2, '0');
  return `${fiscalId}/${ano}/${mes}/${anexoId}.${extensao}`;
}

/**
 * Caminho da foto de perfil no bucket.
 *
 * `{fiscal_id}/perfil/foto-perfil.jpg` — o primeiro nível continua sendo o id
 * do fiscal, então as políticas existentes do bucket (`anexos_storage_*`)
 * já autorizam o dono a subir, trocar e ler a própria foto, sem política
 * nova. O nome é fixo de propósito: trocar a foto sobrescreve o mesmo
 * objeto (`upsert`), sem acumular arquivo antigo pagando cota.
 */
export function buildFotoPerfilPath(fiscalId: string): string {
  return `${fiscalId}/perfil/foto-perfil.jpg`;
}

/** Evita que a CDN do Storage reapresente uma versão antiga após trocar a foto. */
export function urlComCacheBuster(url: string, versao: number = Date.now()): string {
  const separador = url.includes('?') ? '&' : '?';
  return `${url}${separador}v=${versao}`;
}

/** Converte o data URL que o `PhotoUpload` produz em Blob, sem passar pela rede. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const separador = dataUrl.indexOf(',');
  if (separador < 0) throw new Error('Arquivo de imagem inválido.');

  const cabecalho = dataUrl.slice(0, separador);
  const corpo = dataUrl.slice(separador + 1);
  const mime = /:(.*?);/.exec(cabecalho)?.[1] ?? 'image/jpeg';

  const binario = atob(corpo);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Tamanho real do arquivo, em bytes, a partir do data URL. */
export function dataUrlBytes(dataUrl: string): number {
  const separador = dataUrl.indexOf(',');
  if (separador < 0) return 0;
  const corpo = dataUrl.slice(separador + 1);
  // Cada 4 caracteres base64 viram 3 bytes; o `padding` desconta o recheio.
  const recheio = corpo.endsWith('==') ? 2 : corpo.endsWith('=') ? 1 : 0;
  return Math.floor((corpo.length * 3) / 4) - recheio;
}

/** Dimensões da imagem, para o relatório de uso em `anexos.largura/altura`. */
function measure(dataUrl: string): Promise<{ largura: number; altura: number }> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ largura: image.naturalWidth, altura: image.naturalHeight });
    // Sem dimensão não se perde o arquivo: a linha fica sem largura/altura.
    image.onerror = () => resolve({ largura: 0, altura: 0 });
    image.src = dataUrl;
  });
}

export type DadosDoAnexo = { largura: number; altura: number; bytes: number };

/** Lê as informações do arquivo antes de subir, para gravar em `anexos`. */
export async function inspecionarArquivo(dataUrl: string): Promise<DadosDoAnexo> {
  const { largura, altura } = await measure(dataUrl);
  return { largura, altura, bytes: dataUrlBytes(dataUrl) };
}

/**
 * Sobe o arquivo para o bucket. Idempotente: subir o mesmo caminho duas vezes
 * substitui o arquivo em vez de falhar.
 *
 * Não trata erro de propósito — quem chama decide se enfileira para depois
 * (o caso de campo, sem sinal) ou se mostra a mensagem.
 */
export async function uploadAnexo(path: string, dataUrl: string): Promise<void> {
  const blob = dataUrlToBlob(dataUrl);
  const { error } = await supabase.storage
    .from(ANEXOS_BUCKET)
    .upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
  if (error) throw error;
}

/**
 * Remove o arquivo do bucket. Usado quando o registro que o referenciava não
 * chegou a existir, para não deixar arquivo órfão pagando cota.
 */
export async function removerAnexo(path: string): Promise<void> {
  const { error } = await supabase.storage.from(ANEXOS_BUCKET).remove([path]);
  if (error) throw error;
}

/**
 * URL assinada de curta duração para um arquivo do bucket privado.
 *
 * O bucket não tem leitura pública: a tela pede a URL na hora de exibir, e ela
 * expira. Quem não tem direito ao arquivo não recebe URL — a política de SELECT
 * do bucket é conferida nesta chamada, com a sessão do usuário.
 *
 * `download` faz o navegador baixar em vez de abrir; `nome` é o nome sugerido
 * do arquivo, para o fiscal não receber `3f9c...jpg`.
 */
export async function getSignedUrl(
  path: string,
  { expiresIn = 3600, nome }: { expiresIn?: number; nome?: string | null } = {},
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(ANEXOS_BUCKET)
    .createSignedUrl(path, expiresIn, nome ? { download: nome } : undefined);
  if (error) throw error;
  if (!data?.signedUrl) throw new Error('O Storage não devolveu a URL do arquivo.');
  return data.signedUrl;
}

/** Extensão do arquivo no caminho, em minúsculas. */
export function extensaoDoPath(path: string): string {
  return path.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
}

/** Um caminho de imagem pode ser mostrado direto na tela; o resto é download. */
export function ehImagem(path: string): boolean {
  return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'].includes(extensaoDoPath(path));
}

/** Nome do arquivo a partir do caminho, para exibir e para baixar. */
export function nomeDoPath(path: string): string {
  return path.split('/').pop() ?? path;
}
