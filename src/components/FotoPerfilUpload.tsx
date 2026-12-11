import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, Loader2, X, Image as ImageIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { buildAnexoPath, dataUrlToBlob, uploadAnexo, getSignedUrl } from '@/lib/storage';

/**
 * Upload de foto de perfil do fiscal.
 *
 * O arquivo vai para o bucket `sifau-anexos` na pasta `{fiscal_id}/fotos/`,
 * e o caminho é guardado em `fiscais.foto_path`. A URL assinada é gerada na
 * hora de exibir (bucket privado, sem leitura pública).
 */
export function FotoPerfilUpload({
  fiscalId,
  fotoPath,
  onChange,
}: {
  fiscalId: string;
  fotoPath: string | null;
  onChange: (novoCaminho: string | null) => void;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!fotoPath) {
      setSignedUrl(null);
      return;
    }
    void getSignedUrl(fotoPath, { nome: 'foto-perfil.jpg' })
      .then(setSignedUrl)
      .catch(() => setSignedUrl(null));
  }, [fotoPath]);

  const selecionarArquivo = async (arquivo: File) => {
    if (!arquivo.type.startsWith('image/')) {
      setError('O arquivo não é uma imagem.');
      return;
    }
    if (arquivo.size > 3 * 1024 * 1024) {
      setError('A imagem excede 3 MB.');
      return;
    }

    setError('');
    setUploading(true);

    const leitor = new FileReader();
    leitor.onload = async () => {
      const resultado = typeof leitor.result === 'string' ? leitor.result : '';
      setDataUrl(resultado);

      const anexoId = crypto.randomUUID();
      const caminho = buildAnexoPath(fiscalId, anexoId, new Date(), 'jpg');
      const blob = dataUrlToBlob(resultado);

      try {
        await uploadAnexo(caminho, resultado);
        const url = await getSignedUrl(caminho, { nome: 'foto-perfil.jpg' });
        setSignedUrl(url);
        onChange(caminho);
      } catch {
        setError('Não foi possível enviar a foto. Tente novamente.');
      } finally {
        setUploading(false);
      }
    };
    leitor.readAsDataURL(arquivo);
  };

  const removerFoto = async () => {
    if (fotoPath) {
      try {
        await supabase.storage.from('sifau-anexos').remove([fotoPath]);
      } catch {
        // Ignora: o caminho deixa de ser referenciado mesmo assim.
      }
    }
    setDataUrl(null);
    setSignedUrl(null);
    onChange(null);
  };

  return (
    <div className="foto-perfil-wrap">
      <div className="foto-perfil-preview">
        {signedUrl ? (
          <>
            <img src={signedUrl} alt="Foto de perfil" />
            <button
              type="button"
              className="foto-perfil-camera"
              onClick={() => inputRef.current?.click()}
              aria-label="Alterar foto de perfil"
              title="Alterar foto de perfil"
            >
              <Camera size={18} />
            </button>
            {fotoPath && (
              <button
                type="button"
                className="foto-perfil-remover"
                onClick={removerFoto}
                aria-label="Remover foto de perfil"
              >
                <X size={16} />
              </button>
            )}
          </>
        ) : (
          <>
            <div className="foto-perfil-placeholder">
              <ImageIcon size={32} />
            </div>
            <button
              type="button"
              className="foto-perfil-camera"
              onClick={() => inputRef.current?.click()}
              aria-label="Adicionar foto de perfil"
              title="Adicionar foto de perfil"
            >
              <Camera size={18} />
            </button>
          </>
        )}
      </div>

      {error && (
        <div className="form-message" role="alert">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={uploading}
        onChange={(evento) => {
          const arquivo = evento.target.files?.[0];
          if (arquivo) void selecionarArquivo(arquivo);
          evento.target.value = '';
        }}
        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
      />
    </div>
  );
}
