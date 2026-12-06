import { useEffect, useRef } from 'react';

/**
 * Foco e teclado em modal.
 *
 * Um modal que aparece sem levar o foco para dentro dele deixa o leitor de
 * tela navegando na página de trás — e sem `Esc` quem usa teclado precisa
 * procurar o botão de fechar. Aqui:
 *
 *   * o foco entra no modal ao abrir e volta para o botão de origem ao fechar;
 *   * `Tab` circula dentro do modal (nada escapa para a tela atrás);
 *   * `Esc` fecha.
 */
export function useModalFocus<T extends HTMLElement>(onClose: () => void) {
  const containerRef = useRef<T>(null);

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const container = containerRef.current;
    if (container) {
      const focavel = container.querySelector<HTMLElement>(
        'input:not([type="hidden"]), textarea, select, button, [href], [tabindex]:not([tabindex="-1"])',
      );
      (focavel ?? container).focus();
    }
    return () => {
      // `isConnected`: se o botão de origem saiu da tela, não insistimos nele.
      if (anterior?.isConnected) anterior.focus();
    };
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<T>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;

    const container = containerRef.current;
    if (!container) return;
    const focaveis = Array.from(container.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    )).filter((elemento) => elemento.offsetParent !== null);
    if (focaveis.length === 0) return;

    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const ativo = document.activeElement;
    if (event.shiftKey && (ativo === primeiro || !container.contains(ativo))) {
      event.preventDefault();
      ultimo.focus();
    } else if (!event.shiftKey && ativo === ultimo) {
      event.preventDefault();
      primeiro.focus();
    }
  };

  return { containerRef, onKeyDown };
}
