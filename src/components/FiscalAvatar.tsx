import { useEffect, useRef, useState } from 'react';
import { Fiscal } from '@/lib/types';
import { getSignedUrl, urlComCacheBuster } from '@/lib/storage';

/** Retrato reutilizável do fiscal, com fallback para a inicial do nome. */
export function FiscalAvatar({
  fiscal,
  className = '',
}: {
  fiscal: Pick<Fiscal, 'id' | 'nome' | 'foto_perfil'> | null;
  className?: string;
}) {
  const caminho = fiscal?.foto_perfil ?? null;
  const [url, setUrl] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  const tentativas = useRef(0);
  const requisicao = useRef(0);

  useEffect(() => {
    let cancelado = false;
    const idDaRequisicao = ++requisicao.current;
    tentativas.current = 0;
    setUrl(null);
    setFalhou(false);
    if (!caminho) return () => { cancelado = true; };

    void getSignedUrl(caminho)
      .then((signedUrl) => {
        if (!cancelado && requisicao.current === idDaRequisicao) {
          setUrl(urlComCacheBuster(signedUrl));
        }
      })
      .catch((error: unknown) => {
        if (cancelado) return;
        setFalhou(true);
        console.error('Não foi possível carregar o retrato do fiscal:', error);
      });

    return () => { cancelado = true; };
  }, [caminho]);

  const renovarUrl = () => {
    if (!caminho || tentativas.current >= 1) {
      setFalhou(true);
      return;
    }
    tentativas.current += 1;
    const idDaRequisicao = ++requisicao.current;
    void getSignedUrl(caminho)
      .then((signedUrl) => {
        if (requisicao.current === idDaRequisicao) {
          setFalhou(false);
          setUrl(urlComCacheBuster(signedUrl));
        }
      })
      .catch((error: unknown) => {
        if (requisicao.current === idDaRequisicao) setFalhou(true);
        console.error('Não foi possível renovar a URL do retrato:', error);
      });
  };

  const inicial = fiscal?.nome?.trim().charAt(0).toUpperCase() || 'F';
  return (
    <span className={`avatar avatar-foto ${className}`.trim()} aria-hidden="true">
      {url && !falhou ? <img src={url} alt="" onError={renovarUrl} onLoad={() => { tentativas.current = 0; }} /> : inicial}
    </span>
  );
}
