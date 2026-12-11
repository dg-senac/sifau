import { useCallback, useRef, useState } from 'react';
import { AlertCircle, Camera, Loader2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { buildAnexoPath, dataUrlToBlob, uploadAnexo } from '@/lib/storage';

/**
 * Ações de foto de perfil sobrepostas ao avatar (letra inicial ou foto).
 *
 * - Sem foto: um botão (câmera) para adicionar.
 * - Com foto: dois botões — trocar (câmera) e remover (lixeira).
 *
 * O arquivo vai para o bucket privado `sifau-anexos` e o caminho é guardado
 * em `fiscais.foto_path`.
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
  const [removing, setRemoving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const ocupado = uploading || removing;

  const selecionarArquivo = useCallback((arquivo: File) => {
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
  }, [fiscalId, onChange]);

  const removerFoto = useCallback(async () => {
    if (!fotoPath) return;
    setRemoving(true);
    setError('');
    try {
      await supabase.storage.from('sifau-anexos').remove([fotoPath]);
    } catch {
      // Mesmo se a exclusão do arquivo falhar, o caminho é desreferenciado.
    }
    onChange(null);
    setRemoving(false);
  }, [fotoPath, onChange]);

  return (
    <>
      <div className="foto-perfil-acoes">
        <button
          type="button"
          className="foto-perfil-botao"
          onClick={() => inputRef.current?.click()}
          disabled={ocupado}
          aria-label={fotoPath ? 'Trocar foto de perfil' : 'Adicionar foto de perfil'}
          title={fotoPath ? 'Trocar foto de perfil' : 'Adicionar foto de perfil'}
        >
          {uploading ? <Loader2 className="spin" size={16} /> : <Camera size={16} />}
        </button>
        {fotoPath && (
          <button
            type="button"
            className="foto-perfil-botao remover"
            onClick={() => void removerFoto()}
            disabled={ocupado}
            aria-label="Remover foto de perfil"
            title="Remover foto de perfil"
          >
            {removing ? <Loader2 className="spin" size={16} /> : <Trash2 size={16} />}
          </button>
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
        disabled={ocupado}
        onChange={(evento) => {
          const arquivo = evento.target.files?.[0];
          if (arquivo) selecionarArquivo(arquivo);
          evento.target.value = '';
        }}
        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
        aria-hidden="true"
        tabIndex={-1}
      />
    </>
  );
}
