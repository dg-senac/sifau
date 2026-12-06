import { Camera, Clock, FileText, MessageSquare, Send, X } from 'lucide-react';
import { ehImagem } from '@/lib/storage';
import { AnexoImagem, BotaoBaixarAnexo } from '@/components/StorageFile';
import { nomeDoAnexoDaMensagem } from '@/lib/mensagens';
import { useModalFocus } from '@/lib/useModalFocus';
import type { AdminMessage, AnexoPendente } from './useAdminChat';
import type { FiscalWithStatus } from './useAdminData';

/** Conversa com um fiscal, em modal. */
export function AdminChatModal({
  fiscal, messages, newMessage, setNewMessage, anexosPendentes, enviando,
  chatEndRef, fileInputRef, onSend, onFileUpload, onRemoveAttachment, onClose,
}: {
  fiscal: FiscalWithStatus;
  messages: AdminMessage[];
  newMessage: string;
  setNewMessage: (valor: string) => void;
  anexosPendentes: AnexoPendente[];
  enviando: boolean;
  chatEndRef: React.RefObject<HTMLDivElement>;
  fileInputRef: React.RefObject<HTMLInputElement>;
  onSend: () => void;
  onFileUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (indice: number) => void;
  onClose: () => void;
}) {
  const { containerRef, onKeyDown } = useModalFocus<HTMLDivElement>(onClose);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="chat-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Conversa com ${fiscal.nome}`}
        ref={containerRef}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="chat-header">
          <div className="chat-fiscal-info">
            <div className="chat-avatar">{fiscal.nome.charAt(0)}</div>
            <div>
              <h3>{fiscal.nome}</h3>
              <p>{fiscal.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="icon-button" aria-label="Fechar conversa">
            <X size={20} />
          </button>
        </div>
        <div className="chat-messages" aria-live="polite">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <MessageSquare size={48} />
              <p>Nenhuma mensagem ainda</p>
              <small>Inicie uma conversa com {fiscal.nome}</small>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={`chat-message ${msg.sender_type === 'admin' ? 'sent' : 'received'}`}>
                <div className="message-content">
                  <p>{msg.message}</p>
                  {msg.attachments.length > 0 && (
                    <div className="message-attachments">
                      {msg.attachments.map((caminho) => (
                        <div key={caminho} className="attachment-preview">
                          {ehImagem(caminho) ? (
                            <AnexoImagem path={caminho} alt="Anexo da mensagem" />
                          ) : (
                            <div className="file-attachment">
                              <FileText size={24} />
                              <span>{nomeDoAnexoDaMensagem(caminho)}</span>
                              <BotaoBaixarAnexo
                                path={caminho}
                                nome={nomeDoAnexoDaMensagem(caminho)}
                                titulo="Baixar anexo"
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <small className="message-time">
                    {new Date(msg.created_at).toLocaleString('pt-BR')}
                    {msg.read_at && ' • Lida'}
                  </small>
                </div>
              </div>
            ))
          )}
          <div ref={chatEndRef} />
        </div>
        <div className="chat-input">
          {anexosPendentes.length > 0 && (
            <div className="chat-attachments">
              {anexosPendentes.map((item, i) => (
                <div key={item.arquivo.name + i} className="attachment-preview small">
                  {item.preview ? (
                    <img src={item.preview} alt={item.arquivo.name} />
                  ) : (
                    <FileText size={20} />
                  )}
                  <button
                    onClick={() => onRemoveAttachment(i)}
                    title={`Remover ${item.arquivo.name}`}
                    aria-label={`Remover ${item.arquivo.name}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="input-row">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="icon-button"
              title="Anexar arquivo"
              aria-label="Anexar arquivo"
            >
              <Camera size={20} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx"
              style={{ display: 'none' }}
              onChange={onFileUpload}
            />
            <input
              type="text"
              placeholder="Digite sua mensagem..."
              aria-label="Mensagem"
              value={newMessage}
              onChange={(event) => setNewMessage(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') void onSend(); }}
            />
            <button
              onClick={() => void onSend()}
              className="send-button"
              disabled={enviando}
              aria-label="Enviar mensagem"
            >
              {enviando ? <Clock size={20} /> : <Send size={20} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
