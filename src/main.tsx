import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AvisoDeAtualizacao } from './components/AvisoDeAtualizacao';
import { ErrorBoundary } from './components/ErrorBoundary';
import { iniciarTelemetria } from './lib/telemetria';
// As fontes vêm do próprio bundle (ver o porquê em `fonts.ts`), e por isso
// entram antes do CSS: as declarações de @font-face precisam existir quando a
// folha de estilo for aplicada.
import './fonts';
import './index.css';
import { inicializarTema } from './lib/tema';
import { inicializarAcessibilidade } from './lib/acessibilidade';

// Aplica a preferência antes da primeira renderização do React.
inicializarTema();
inicializarAcessibilidade();

// Erros globais (fora do React) também são relatados — ver lib/telemetria.ts.
iniciarTelemetria();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    {/*
      Fora do App de propósito: o aviso de versão nova não pertence a nenhuma
      tela — ele também precisa aparecer na tela de entrada, antes de o fiscal
      entrar. Como é posicionado por CSS, o lugar na árvore não importa.
    */}
    <AvisoDeAtualizacao />
  </StrictMode>
);
