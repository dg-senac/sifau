import { useEffect, useRef, useState } from 'react';

/**
 * SIFAU — Animação de entrada (splash de abertura).
 *
 * Desenho da entrada:
 *   1. Fundo escuro da marca aparece.
 *   2. O escudo da logo entra com um traço que se fecha (animação de desenho)
 *      e um brilho que passa por cima — a marca se revela sozinha.
 *   3. O nome "SIFAU" desce e aparece embaixo do escudo.
 *   4. Depois de alguns segundos some suavemente e chama `onConcluir`.
 *
 * Não usa biblioteca de animação: são duas classes CSS e dois `setTimeout`.
 * A intenção é o app parecer pronto no primeiro toque, não um vídeo de marca
 * que o fiscal precisa assistir toda vez que abre.
 */
export function SifauIntro({ onConcluir }: { onConcluir: () => void }) {
  const [etapa, setEtapa] = useState<'escudo' | 'nome' | 'saindo' | 'fim'>('escudo');
  const logoRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const t1 = window.setTimeout(() => setEtapa('nome'), 700);
    const t2 = window.setTimeout(() => setEtapa('saindo'), 2600);
    const t3 = window.setTimeout(onConcluir, 3600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [onConcluir]);

  if (etapa === 'fim') return null;

  const visibilidade = etapa === 'saindo' ? 'saia' : etapa;
  const opacidadeNome = etapa === 'nome' || etapa === 'saindo' ? 1 : 0;

  return (
    <div className="sifau-intro" data-etapa={visibilidade}>
      <div className="sifau-fundo" />
      <div className="sifau-conteudo">
        <div className="sifau-escudo-wrap">
          <img
            ref={logoRef}
            src="/logo-sifau.png"
            alt="Marca SIFAU"
            className={`sifau-logo ${visibilidade === 'escudo' || visibilidade === 'nome' || visibilidade === 'saindo' ? 'visivel' : ''}`}
            draggable={false}
          />
        </div>
        {opacidadeNome > 0 && (
          <h1 className={`sifau-nome ${visibilidade === 'nome' || visibilidade === 'saindo' ? 'visivel' : ''}`}>
            SIFAU
          </h1>
        )}
      </div>
    </div>
  );
}
