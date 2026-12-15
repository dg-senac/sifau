import { useSyncExternalStore } from 'react';
import {
  Bell, Check, ChevronDown, ChevronRight, Eye, FileText, Headphones,
  LockKeyhole, Moon, Palette, Phone, Sun, TriangleAlert,
} from 'lucide-react';
import { CHAVE_TEMA, trocarTema, type Tema } from '@/lib/tema';
import { aplicarPreferenciasAcessibilidade, CHAVE_ACESSIBILIDADE, lerPreferenciasAcessibilidade, salvarPreferenciasAcessibilidade } from '@/lib/acessibilidade';
import type { Screen } from '@/lib/types';

function observarTema(onChange: () => void) {
  const aoMudarStorage = (event: StorageEvent) => {
    if (event.key === CHAVE_TEMA || event.key === null) onChange();
  };
  window.addEventListener('sifau:tema-alterado', onChange);
  window.addEventListener('storage', aoMudarStorage);
  return () => {
    window.removeEventListener('sifau:tema-alterado', onChange);
    window.removeEventListener('storage', aoMudarStorage);
  };
}

function temaAtual(): Tema {
  return document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro';
}

function observarAcessibilidade(onChange: () => void) {
  const aoMudarStorage = (event: StorageEvent) => {
    if (event.key !== CHAVE_ACESSIBILIDADE && event.key !== null) return;
    aplicarPreferenciasAcessibilidade(lerPreferenciasAcessibilidade({
      getItem: (chave) => chave === CHAVE_ACESSIBILIDADE ? event.newValue : null,
    }));
    onChange();
  };
  window.addEventListener('sifau:acessibilidade-alterada', onChange);
  window.addEventListener('storage', aoMudarStorage);
  return () => {
    window.removeEventListener('sifau:acessibilidade-alterada', onChange);
    window.removeEventListener('storage', aoMudarStorage);
  };
}

function acessibilidadeAtual(): string {
  const raiz = document.documentElement;
  return `${raiz.dataset.tamanhoTexto === 'grande' ? 'grande' : 'normal'}|${raiz.dataset.altoContraste === 'sim' ? 'sim' : 'nao'}`;
}

export function AppearanceScreen({ onNavigate }: { onNavigate: (screen: Screen) => void }) {
  const tema = useSyncExternalStore(observarTema, temaAtual, () => 'claro');
  const [tamanhoTexto, altoContraste] = useSyncExternalStore(observarAcessibilidade, acessibilidadeAtual, () => 'normal|nao').split('|');

  return (
    <>
      <div className="page-title appearance-page-title">
        <Palette className="appearance-title-icon" size={23} aria-hidden="true" />
        <h1>Aparência</h1>
      </div>

      <section className="appearance-panel" aria-labelledby="appearance-colors-title">
        <h2 id="appearance-colors-title">Tema de Cores</h2>
        <div className="appearance-themes" role="group" aria-label="Escolha o tema de cores">
          <button
            type="button"
            className={`appearance-theme-card ${tema === 'claro' ? 'selected' : ''}`}
            aria-pressed={tema === 'claro'}
            onClick={() => trocarTema('claro')}
          >
            {tema === 'claro' && <span className="appearance-selected-mark" aria-label="Tema ativo"><Check size={15} /></span>}
            <span className="appearance-theme-heading">
              <span className="appearance-theme-icon light"><Sun size={19} aria-hidden="true" /></span>
              <span className="appearance-theme-copy">
                <b>Padrão (Azul)</b>
                <small>Tema claro com as cores institucionais</small>
              </span>
            </span>
            <span className="appearance-swatches light" aria-hidden="true">
              <i /><i /><i />
            </span>
            {tema === 'claro' && <span className="appearance-active-label">✓ Tema ativo</span>}
          </button>

          <button
            type="button"
            className={`appearance-theme-card ${tema === 'escuro' ? 'selected' : ''}`}
            aria-pressed={tema === 'escuro'}
            onClick={() => trocarTema('escuro')}
          >
            {tema === 'escuro' && <span className="appearance-selected-mark" aria-label="Tema ativo"><Check size={15} /></span>}
            <span className="appearance-theme-heading">
              <span className="appearance-theme-icon dark"><Moon size={19} aria-hidden="true" /></span>
              <span className="appearance-theme-copy">
                <b>Modo Escuro</b>
                <small>Ideal para uso noturno ou ambientes escuros</small>
              </span>
            </span>
            <span className="appearance-swatches dark" aria-hidden="true">
              <i /><i /><i />
            </span>
            {tema === 'escuro' && <span className="appearance-active-label">✓ Tema ativo</span>}
          </button>
        </div>
        <p className="appearance-hint">O tema é aplicado imediatamente em todo o aplicativo e salvo automaticamente.</p>
      </section>

      <section className="appearance-accordions" aria-label="Preferências">
        <details className="appearance-accordion">
          <summary>
            <Bell size={20} aria-hidden="true" />
            <span>Notificações</span>
            <ChevronDown className="appearance-chevron" size={19} aria-hidden="true" />
          </summary>
          <div className="appearance-accordion-content">
            <p>Configure os avisos de prazos e outras preferências de notificação no seu perfil.</p>
            <button type="button" className="appearance-inline-link" onClick={() => onNavigate('profile')}>
              Abrir preferências do perfil <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </details>

        <details className="appearance-accordion">
          <summary>
            <Eye size={20} aria-hidden="true" />
            <span>Acessibilidade</span>
            <ChevronDown className="appearance-chevron" size={19} aria-hidden="true" />
          </summary>
          <div className="appearance-accordion-content">
            <p>Ajuste a leitura para este aparelho. As preferências são aplicadas imediatamente e salvas localmente.</p>
            <div className="appearance-accessibility-controls">
              <fieldset>
                <legend>Tamanho do texto</legend>
                <div className="appearance-choice-row" role="group" aria-label="Tamanho do texto">
                  <button type="button" aria-pressed={tamanhoTexto === 'normal'} onClick={() => salvarPreferenciasAcessibilidade({ tamanhoTexto: 'normal', altoContraste: altoContraste === 'sim' })}>Padrão</button>
                  <button type="button" aria-pressed={tamanhoTexto === 'grande'} onClick={() => salvarPreferenciasAcessibilidade({ tamanhoTexto: 'grande', altoContraste: altoContraste === 'sim' })}>Texto maior</button>
                </div>
              </fieldset>
              <label className="appearance-switch-row">
                <span><b>Alto contraste</b><small>Reforça textos, bordas e separação das superfícies.</small></span>
                <input type="checkbox" checked={altoContraste === 'sim'} onChange={(event) => salvarPreferenciasAcessibilidade({ tamanhoTexto: tamanhoTexto === 'grande' ? 'grande' : 'normal', altoContraste: event.target.checked })} />
              </label>
            </div>
            <p className="appearance-accessibility-note">O foco visível e a preferência do aparelho por movimento reduzido continuam ativos.</p>
          </div>
        </details>
      </section>

      <section className="appearance-section" aria-labelledby="appearance-legal-title">
        <h2 id="appearance-legal-title"><FileText size={20} aria-hidden="true" /> Legal</h2>
        <details className="appearance-legal-card">
          <summary>
            <span className="appearance-legal-icon terms"><FileText size={21} aria-hidden="true" /></span>
            <span className="appearance-legal-copy"><b>Termos de Uso</b><small>Orientações para utilização do SIFAU</small></span>
            <ChevronRight className="appearance-legal-chevron" size={18} aria-hidden="true" />
          </summary>
          <div className="appearance-legal-body">
            <p>O SIFAU é destinado ao uso da equipe autorizada de fiscalização municipal. Utilize-o para atividades oficiais e registre informações verdadeiras. Os registros e alterações podem integrar a trilha de auditoria e documentos administrativos.</p>
            <small>Este resumo não substitui os atos e normas do município. Em caso de dúvida, consulte a administração do órgão responsável.</small>
          </div>
        </details>
        <a className="appearance-legal-card appearance-legal-link" href="#/privacidade">
          <span className="appearance-legal-icon privacy"><LockKeyhole size={21} aria-hidden="true" /></span>
          <span className="appearance-legal-copy"><b>Política de Privacidade</b><small>LGPD e tratamento de dados pessoais</small></span>
          <ChevronRight className="appearance-legal-chevron" size={18} aria-hidden="true" />
        </a>
      </section>

      <section className="appearance-section" aria-labelledby="appearance-support-title">
        <h2 id="appearance-support-title"><Headphones size={20} aria-hidden="true" /> Suporte</h2>
        <div className="appearance-support-card">
          <div className="appearance-support-heading">
            <span className="appearance-support-icon"><TriangleAlert size={21} aria-hidden="true" /></span>
            <span><b>Central de Suporte</b><small><i /> Temporariamente indisponível</small></span>
          </div>
          <p>O suporte técnico por chat e ligação está em manutenção. Para ajuda, procure a administração do órgão municipal responsável pelo SIFAU.</p>
          <div className="appearance-support-actions">
            <button type="button" disabled><Headphones size={17} /> Chat ao Vivo — Indisponível <em>Em breve</em></button>
            <button type="button" disabled><Phone size={17} /> Ligação — Indisponível <em>Em breve</em></button>
          </div>
        </div>
      </section>
    </>
  );
}
