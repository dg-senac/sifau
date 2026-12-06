import { useState, useRef } from 'react';
import { 
  Image as ImageIcon, 
  FileText, 
  Download, 
  Trash2, 
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  Info,
  AlertCircle
} from 'lucide-react';
import { Documento } from '@/lib/types';
import { fileUtils } from '@/lib/fileUtils';
import { AnexoImagem, BotaoBaixarAnexo } from '@/components/StorageFile';
import { useModalFocus } from '@/lib/useModalFocus';

interface DocumentGalleryProps {
  documentos: Documento[];
  onUpload?: (files: File[]) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onReorder?: (documentos: { id: string; ordem: number }[]) => Promise<void>;
  editable?: boolean;
  showMetadata?: boolean;
}

export function DocumentGallery({
  documentos,
  onUpload,
  onDelete,
  onReorder,
  editable = false,
  showMetadata = false,
}: DocumentGalleryProps) {
  const [selectedDoc, setSelectedDoc] = useState<Documento | null>(null);
  const [draggedItem, setDraggedItem] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [uploadError, setUploadError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { containerRef: lightboxRef, onKeyDown: lightboxKeyDown } = useModalFocus<HTMLDivElement>(
    () => setSelectedDoc(null),
  );

  const filteredDocs = [...documentos].sort((a, b) => a.ordem - b.ordem);
  const imageDocs = filteredDocs.filter(d => d.tipo_documento === 'foto');
  const otherDocs = filteredDocs.filter(d => d.tipo_documento !== 'foto');

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setUploadError('');
    
    if (files.length > 0 && onUpload) {
      try {
        // Validar tamanho dos arquivos antes de fazer upload
        for (const file of files) {
          if (!fileUtils.validateFileSize(file, 5)) {
            throw new Error(`Arquivo "${file.name}" excede o limite de 5MB`);
          }
          if (!fileUtils.validateFileType(file)) {
            throw new Error(`Tipo de arquivo não permitido: ${file.name}`);
          }
        }
        await onUpload(files);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Erro ao fazer upload');
      }
    }
    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedItem(id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedItem || draggedItem === targetId || !onReorder) return;

    const draggedIndex = filteredDocs.findIndex(d => d.id === draggedItem);
    const targetIndex = filteredDocs.findIndex(d => d.id === targetId);

    if (draggedIndex === -1 || targetIndex === -1) return;

    const newOrder = [...filteredDocs];
    const [removed] = newOrder.splice(draggedIndex, 1);
    newOrder.splice(targetIndex, 0, removed);

    const reorderedDocs = newOrder.map((doc, index) => ({
      id: doc.id,
      ordem: index,
    }));

    await onReorder(reorderedDocs);
    setDraggedItem(null);
  };

  const handleNext = () => {
    if (currentIndex < imageDocs.length - 1) {
      setCurrentIndex(currentIndex + 1);
      setSelectedDoc(imageDocs[currentIndex + 1]);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
      setSelectedDoc(imageDocs[currentIndex - 1]);
    }
  };

  const getDocumentIcon = (tipo: string) => {
    switch (tipo) {
      case 'foto':
        return ImageIcon;
      case 'assinatura':
        return FileText;
      case 'documento':
      case 'relatorio':
      case 'auto_infracao':
        return FileText;
      default:
        return FileText;
    }
  };

  const isImage = (doc: Documento) => {
    return doc.tipo_documento === 'foto' || 
           doc.arquivo_tipo?.startsWith('image/');
  };

  return (
    <div className="document-gallery">
      {/* Header com botão de upload se editável */}
      {editable && (
        <div className="gallery-header">
          <h3>Documentos ({documentos.length})</h3>
          <button
            className="upload-button"
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus size={18} />
            Adicionar
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx"
            onChange={handleFileSelect}
            style={{ display: 'none' }}
          />
        </div>
      )}

      {/* Erro de upload */}
      {uploadError && (
        <div className="gallery-error">
          <AlertCircle size={14} />
          {uploadError}
        </div>
      )}

      {/* Galeria de imagens */}
      {imageDocs.length > 0 && (
        <div className="gallery-section">
          <h4>Fotos ({imageDocs.length})</h4>
          <div className="gallery-grid">
            {imageDocs.map((doc, index) => (
              <div
                key={doc.id}
                className={`gallery-item ${draggedItem === doc.id ? 'dragging' : ''}`}
                draggable={editable}
                onDragStart={(e) => handleDragStart(e, doc.id)}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, doc.id)}
                onClick={() => {
                  setSelectedDoc(doc);
                  setCurrentIndex(index);
                }}
              >
                <div className="gallery-item-image">
                  <AnexoImagem path={doc.arquivo_path} alt={doc.titulo || 'Foto'} />
                  <div className="gallery-item-overlay">
                    <BotaoBaixarAnexo
                      path={doc.arquivo_path}
                      nome={doc.arquivo_nome}
                      titulo={`Baixar ${doc.arquivo_nome || 'arquivo'}`}
                    >
                      <Download size={16} />
                    </BotaoBaixarAnexo>
                    {editable && onDelete && (
                      <button
                        className="icon-button delete"
                        aria-label={`Excluir ${doc.titulo || doc.arquivo_nome || 'documento'}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(doc.id);
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                {showMetadata && (
                  <div className="gallery-item-meta">
                    <span className="gallery-item-title">
                      {doc.titulo || `Foto ${index + 1}`}
                    </span>
                    {doc.arquivo_tamanho && (
                      <span className="gallery-item-size">
                        {fileUtils.formatFileSize(doc.arquivo_tamanho)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Outros documentos */}
      {otherDocs.length > 0 && (
        <div className="gallery-section">
          <h4>Outros documentos ({otherDocs.length})</h4>
          <div className="document-list">
            {otherDocs.map((doc) => {
              const Icon = getDocumentIcon(doc.tipo_documento);
              return (
                <div
                  key={doc.id}
                  className="document-item"
                  draggable={editable}
                  onDragStart={(e) => handleDragStart(e, doc.id)}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, doc.id)}
                >
                  <div className="document-item-icon">
                    <Icon size={24} />
                  </div>
                  <div className="document-item-info">
                    <span className="document-item-title">
                      {doc.titulo || doc.tipo_documento}
                    </span>
                    {doc.descricao && (
                      <span className="document-item-desc">
                        {doc.descricao}
                      </span>
                    )}
                    {doc.arquivo_tamanho && (
                      <span className="document-item-size">
                        {fileUtils.formatFileSize(doc.arquivo_tamanho)}
                      </span>
                    )}
                  </div>
                  <div className="document-item-actions">
                    <BotaoBaixarAnexo
                      path={doc.arquivo_path}
                      nome={doc.arquivo_nome}
                      titulo={`Baixar ${doc.arquivo_nome || 'arquivo'}`}
                    />
                    {editable && onDelete && (
                      <button
                        className="icon-button delete"
                        aria-label={`Excluir ${doc.titulo || doc.arquivo_nome || 'documento'}`}
                        onClick={() => onDelete(doc.id)}
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Estado vazio */}
      {documentos.length === 0 && (
        <div className="gallery-empty">
          <ImageIcon size={48} />
          <p>Nenhum documento</p>
          {editable && (
            <button
              className="upload-button empty"
              onClick={() => fileInputRef.current?.click()}
            >
              <Plus size={18} />
              Adicionar primeiro documento
            </button>
          )}
        </div>
      )}

      {/* Modal de visualização de imagem */}
      {selectedDoc && isImage(selectedDoc) && (
        <div className="image-modal" onClick={() => setSelectedDoc(null)}>
          <div
            className="image-modal-content"
            role="dialog"
            aria-modal="true"
            aria-label={selectedDoc.titulo || selectedDoc.arquivo_nome || 'Visualizador de imagem'}
            ref={lightboxRef}
            onKeyDown={lightboxKeyDown}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              aria-label="Fechar visualizador"
              onClick={() => setSelectedDoc(null)}
            >
              <X size={24} />
            </button>
            
            <button
              className="modal-nav prev"
              onClick={handlePrevious}
              disabled={currentIndex === 0}
            >
              <ChevronLeft size={32} />
            </button>
            
            <div className="modal-image-container">
              <AnexoImagem
                path={selectedDoc.arquivo_path}
                alt={selectedDoc.titulo || 'Foto'}
                className="modal-imagem"
              />
            </div>
            
            <button
              className="modal-nav next"
              onClick={handleNext}
              disabled={currentIndex === imageDocs.length - 1}
            >
              <ChevronRight size={32} />
            </button>

            {showMetadata && (
              <div className="modal-metadata">
                <h4>{selectedDoc.titulo || `Foto ${currentIndex + 1}`}</h4>
                {selectedDoc.descricao && (
                  <p>{selectedDoc.descricao}</p>
                )}
                <div className="metadata-grid">
                  {selectedDoc.arquivo_tamanho && (
                    <span><Info size={14} /> {fileUtils.formatFileSize(selectedDoc.arquivo_tamanho)}</span>
                  )}
                  <span><Info size={14} /> {new Date(selectedDoc.criado_em).toLocaleString('pt-BR')}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
