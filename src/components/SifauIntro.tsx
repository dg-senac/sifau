import { useEffect, useRef, useState } from 'react';

/**
 * SIFAU — Animação de entrada (splash de abertura).
 *
 * Desenho da entrada:
 *   1. Fundo escuro da marca aparece.
 *   2. O escudo da logo entra com animação de revelação (scale + rotação + glow).
 *   3. Depois de alguns segundos some suavemente e chama `onConcluir`.
 *
 * Não usa biblioteca de animação: são classes CSS e `setTimeout`.
 * A intenção é o app parecer pronto no primeiro toque, não um vídeo de marca
 * que o fiscal precisa assistir toda vez que abre.
 */
export function SifauIntro({ onConcluir }: { onConcluir: () => void }) {
  const [saindo, setSaindo] = useState(false);
  const logoRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const t1 = window.setTimeout(() => setSaindo(true), 2600);
    const t2 = window.setTimeout(onConcluir, 3600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onConcluir]);

  if (saindo) return null;

  return (
    <div className="sifau-intro">
      <div className="sifau-fundo" />
      <div className="sifau-conteudo">
        <div className="sifau-escudo-wrap">
          <img
            ref={logoRef}
            src="/logo-sifau.png"
            alt="Marca SIFAU"
            className="sifau-logo visivel"
            draggable={false}
          />
        </div>
      </div>
    </div>
  );
}
