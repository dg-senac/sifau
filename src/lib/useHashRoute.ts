import { useCallback, useEffect, useRef, useState } from 'react';
import type { Screen } from '@/lib/types';

// ============================================================================
// SIFAU — Roteamento por hash (`#/dashboard`, `#/map`, ...)
// ============================================================================
// Antes, a tela atual vivia só no estado do React: sem URL, sem deep-link,
// sem botão "voltar" confiável no PWA/APK e sem como compartilhar uma tela.
//
// O hash (e não o caminho) é de propósito: o app é um SPA estático servido
// de qualquer caminho (`base: './'`), e o servidor não reescreve rotas — com
// hash, abrir `#/dashboard` direto funciona sem configuração de servidor.
//
// CUIDADO: o Supabase devolve tokens no hash (`#access_token=...`). Só o que
// começa com `#/` é rota; qualquer outro hash é ignorado aqui e continua
// sendo lido por `lib/recuperacaoDeSenha.ts`.
// ============================================================================

const SCREENS: Screen[] = [
  'home', 'new', 'inspection', 'dashboard', 'orders', 'audit', 'users',
  'more', 'profile', 'appearance', 'notifications', 'messages', 'map', 'documents', 'admin',
];

function telaDoEndereco(): Screen {
  const rota = window.location.hash.replace(/^#\/?/, '').split(/[?#]/)[0];
  return (SCREENS as string[]).includes(rota) ? (rota as Screen) : 'home';
}

/**
 * Tela atual sincronizada com o hash. `setScreen` aceita valor ou função
 * (como o `setState` do React), para os chamadores existentes continuarem
 * funcionando sem mudança.
 */
export function useHashRoute(): readonly [
  Screen,
  (proxima: Screen | ((atual: Screen) => Screen)) => void,
] {
  const [screen, setScreenState] = useState<Screen>(telaDoEndereco);
  const screenRef = useRef(screen);

  useEffect(() => {
    const aoMudar = () => {
      const hash = window.location.hash;
      // Hash de credencial do Supabase não é rota: ignora.
      if (hash && !hash.startsWith('#/')) return;
      const tela = telaDoEndereco();
      screenRef.current = tela;
      setScreenState(tela);
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  const setScreen = useCallback((proxima: Screen | ((atual: Screen) => Screen)) => {
    const destino = typeof proxima === 'function' ? proxima(screenRef.current) : proxima;
    screenRef.current = destino;
    setScreenState(destino);
    const alvo = `#/${destino}`;
    if (window.location.hash !== alvo) window.location.hash = alvo;
  }, []);

  return [screen, setScreen] as const;
}

/**
 * Página pública de privacidade (LGPD), em `#/privacidade`.
 *
 * É pública de propósito: quem ainda não tem conta precisa poder ler a
 * política antes de se cadastrar, e a loja de aplicativos exige o link.
 */
export function usePaginaPrivacidade(): boolean {
  const [privacidade, setPrivacidade] = useState(
    () => window.location.hash === '#/privacidade',
  );

  useEffect(() => {
    const aoMudar = () => setPrivacidade(window.location.hash === '#/privacidade');
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  return privacidade;
}
