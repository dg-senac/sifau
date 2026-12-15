import { useModalFocus } from '@/lib/useModalFocus';
import { Camera, ImagePlus } from 'lucide-react';

export function PhotoSourceDialog({
  onChooseFile,
  onTakeSelfie,
  onCancel,
}: {
  onChooseFile: () => void;
  onTakeSelfie: () => void;
  onCancel: () => void;
}) {
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>(onCancel);

  return (
    <div className="photo-source-backdrop" onClick={(event) => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <section
        className="photo-source-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="photo-source-title"
        ref={containerRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <h2 id="photo-source-title">Foto de Perfil</h2>
        <button type="button" className="photo-source-choice" onClick={onChooseFile}>
          <span className="photo-source-icon file"><ImagePlus size={20} aria-hidden="true" /></span>
          <span><b>Escolher Foto</b><small>JPG, PNG ou WebP (máx. 10 MB)</small></span>
        </button>
        <button type="button" className="photo-source-choice" onClick={onTakeSelfie}>
          <span className="photo-source-icon camera"><Camera size={20} aria-hidden="true" /></span>
          <span><b>Tirar Selfie</b><small>Usar a câmera frontal do aparelho</small></span>
        </button>
        <button type="button" className="photo-source-cancel" onClick={onCancel}>Cancelar</button>
      </section>
    </div>
  );
}
