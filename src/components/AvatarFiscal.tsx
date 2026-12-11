import { useEffect, useState } from 'react';
import { getSignedUrl } from '@/lib/storage';

/**
 * Avatar do fiscal: mostra a foto de perfil quando existe, senão a letra
 * inicial do nome. A URL é assinada na hora (bucket privado).
 */
export function AvatarFiscal({
  fotoPath,
  nome,
  tamanho = 44,
}: {
  fotoPath: string | null;
  nome: string;
  tamanho?: number;
}) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!fotoPath) {
      setSignedUrl(null);
      return;
    }
    void getSignedUrl(fotoPath, { nome: 'foto-perfil.jpg' })
      .then(setSignedUrl)
      .catch(() => setSignedUrl(null));
  }, [fotoPath]);

  const letra = nome?.charAt(0)?.toUpperCase() ?? 'F';

  return (
    <div
      className="avatar-fiscal"
      style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.42) }}
      aria-label={nome}
    >
      {signedUrl ? (
        <img src={signedUrl} alt={`Foto de perfil de ${nome}`} />
      ) : (
        letra
      )}
    </div>
  );
}
