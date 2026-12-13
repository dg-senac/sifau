import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Check, Loader2, Move, X } from 'lucide-react';
import { calcularRecorteQuadrado } from '@/lib/fotoPerfil';
import { useModalFocus } from '@/lib/useModalFocus';

const TAMANHO_MOLDURA = 256;
const TAMANHO_SALVO = 512;

type Props = {
  file: File;
  saving: boolean;
  error?: string;
  onCancel: () => void;
  onSave: (dataUrl: string) => Promise<void>;
};

/** Editor local: arraste para posicionar, use o zoom e salve sempre um quadrado. */
export function ProfilePhotoCropper({ file, saving, error, onCancel, onSave }: Props) {
  const [source, setSource] = useState('');
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [cropError, setCropError] = useState('');
  const imageRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const savingRef = useRef(saving);
  savingRef.current = saving;
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>(() => {
    if (!savingRef.current) onCancel();
  });

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setSource(objectUrl);
    setDimensions(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setCropError('');
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const recorte = useMemo(() => {
    if (!dimensions) return null;
    return calcularRecorteQuadrado(dimensions.width, dimensions.height, TAMANHO_MOLDURA, zoom, offset.x, offset.y);
  }, [dimensions, zoom, offset]);

  const ajustarZoom = (value: number) => {
    setZoom(value);
    setOffset((current) => {
      if (!dimensions) return { x: 0, y: 0 };
      const result = calcularRecorteQuadrado(dimensions.width, dimensions.height, TAMANHO_MOLDURA, value, current.x, current.y);
      return { x: result.deslocamentoX, y: result.deslocamentoY };
    });
  };

  const iniciarArraste = (event: PointerEvent<HTMLDivElement>) => {
    if (!recorte || saving) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, offsetX: recorte.deslocamentoX, offsetY: recorte.deslocamentoY };
  };

  const moverRecorte = (event: PointerEvent<HTMLDivElement>) => {
    const inicio = dragRef.current;
    if (!inicio || !recorte) return;
    setOffset({
      x: inicio.offsetX + event.clientX - inicio.x,
      y: inicio.offsetY + event.clientY - inicio.y,
    });
  };

  const moverPeloTeclado = (event: KeyboardEvent<HTMLDivElement>) => {
    const passo = event.shiftKey ? 24 : 8;
    const direcao: Record<string, { x: number; y: number }> = {
      ArrowLeft: { x: -passo, y: 0 }, ArrowRight: { x: passo, y: 0 },
      ArrowUp: { x: 0, y: -passo }, ArrowDown: { x: 0, y: passo },
    };
    const delta = direcao[event.key];
    if (!delta) return;
    event.preventDefault();
    setOffset((current) => ({ x: current.x + delta.x, y: current.y + delta.y }));
  };

  const salvarRecorte = async () => {
    const image = imageRef.current;
    if (!image || !dimensions || !recorte) {
      setCropError('A imagem ainda está sendo preparada. Aguarde um instante.');
      return;
    }
    setCropError('');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = TAMANHO_SALVO;
      canvas.height = TAMANHO_SALVO;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Não foi possível preparar o recorte.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, TAMANHO_SALVO, TAMANHO_SALVO);
      context.drawImage(
        image,
        recorte.x, recorte.y, recorte.tamanho, recorte.tamanho,
        0, 0, TAMANHO_SALVO, TAMANHO_SALVO,
      );
      await onSave(canvas.toDataURL('image/jpeg', 0.9));
    } catch (saveError) {
      console.error('Não foi possível recortar a foto de perfil:', saveError);
      setCropError('Não foi possível preparar esta imagem. Tente outra foto.');
    }
  };

  return (
    <div className="foto-crop-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !saving) onCancel(); }}>
      <section
        className="foto-crop-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="foto-crop-titulo"
        ref={containerRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <header className="foto-crop-header">
          <div><span className="eyebrow">Ajuste da foto</span><h2 id="foto-crop-titulo">Enquadrar retrato</h2></div>
          <button type="button" className="icon-button" aria-label="Fechar editor" onClick={onCancel} disabled={saving}><X size={20} /></button>
        </header>

        <p className="foto-crop-instrucao"><Move size={16} /> Arraste a imagem para escolher o enquadramento. A moldura redonda mostra como ela aparecerá.</p>

        <div
          className="foto-crop-viewport"
          role="img"
          aria-label="Prévia circular do recorte. Use as setas do teclado para mover a imagem."
          tabIndex={0}
          onPointerDown={iniciarArraste}
          onPointerMove={moverRecorte}
          onPointerUp={() => { dragRef.current = null; }}
          onPointerCancel={() => { dragRef.current = null; }}
          onKeyDown={moverPeloTeclado}
        >
          {source && <img
            ref={imageRef}
            src={source}
            alt=""
            draggable={false}
            onLoad={(event) => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            style={recorte ? {
              width: `${recorte.larguraExibida}px`,
              height: `${recorte.alturaExibida}px`,
              left: `${TAMANHO_MOLDURA / 2 + recorte.deslocamentoX}px`,
              top: `${TAMANHO_MOLDURA / 2 + recorte.deslocamentoY}px`,
            } : undefined}
          />}
          {!dimensions && <span className="foto-crop-loading"><Loader2 className="spin" size={24} />Preparando imagem…</span>}
          <span className="foto-crop-outline" aria-hidden="true" />
        </div>

        <label className="foto-crop-zoom">Zoom
          <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(event) => ajustarZoom(Number(event.target.value))} aria-label="Aproximar ou afastar a foto" />
          <span>{Math.round(zoom * 100)}%</span>
        </label>
        <p className="foto-crop-note">A imagem será salva como um quadrado e exibida em círculo para você, a administração e os fiscais.</p>
        {(cropError || error) && <p className="foto-crop-error" role="alert">{cropError || error}</p>}
        <footer className="foto-crop-actions">
          <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>Cancelar</button>
          <button type="button" className="primary-button" onClick={() => void salvarRecorte()} disabled={saving || !dimensions}>
            {saving ? <><Loader2 className="spin" size={17} /> Salvando…</> : <><Check size={17} /> Salvar foto</>}
          </button>
        </footer>
      </section>
    </div>
  );
}
