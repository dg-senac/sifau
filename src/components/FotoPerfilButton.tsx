import { useCallback, useRef, useState } from 'react';
import { AlertCircle, Camera, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { buildAnexoPath, dataUrlToBlob, uploadAnexo } from '@/lib/storage';

/**
 * Botão de câmera sobreposto ao avatar (letra ou foto).
 * Clique abre o seletor de arquivo; o caminho é guardado em `fiscais.foto_path`.
 */
export function FotoPerfilButton({
  fiscalId,
  fotoPath,
  onChange,
}: {
  fiscalId: string;
  fotoPath: string | null;
  onChange: (novoCaminho: string | null) => void;
}) {
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selecionarArquivo = useCallback(async (arquivo: File) => {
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
      const anexoId = crypto.randomUUID();
      const caminho = buildAnexoPath(fiscalId, anexoId, new Date(), 'jpg');
      const blob = dataUrlToBlob(resultado);

      try {
        await uploadAnexo(caminho, resultado);
        onChange(caminho);
      } catch {
        setError('Não foi possível enviar a foto. Tente novamente.');
      } finally {
        setUploading(false);
      }
    };
    leitor.readAsDataURL(arquivo);
  }, [fiscalId]);

  return (
    <>
      <button
        type="button"
        className="foto-perfil-botao"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        aria-label="Alterar foto de perfil"
        title="Alterar foto de perfil"
      >
        {uploading ? <Loader2 className="spin" size={16} /> : <Camera size={16} />}
      </button>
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
    </>
  );
}
