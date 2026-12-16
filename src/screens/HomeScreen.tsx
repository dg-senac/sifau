import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, BarChart3, ChevronRight, Clock3, FileText, MapPin, Plus, SlidersHorizontal, X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Fiscal, Occurrence, Screen } from '@/lib/types';
import { PageTitle, EmptyState, UrgencyBadge, Badge, SkeletonList } from '@/components/ui';
import { OCCURRENCE_COLUMNS } from '@/lib/columns';
import { OccurrenceDetail } from '@/screens/OccurrenceDetail';
import { rascunhosDisponiveis } from '@/lib/rascunhos';

export function HomeScreen({
  fiscal,
  onNavigate,
  isAdmin = false,
}: {
  fiscal: Fiscal | null;
  onNavigate: (s: Screen) => void;
  isAdmin?: boolean;
}) {
  const [items, setItems] = useState<Occurrence[]>([]);
  const [categoria, setCategoria] = useState('Todas');
  const [bairro, setBairro] = useState('Todos');
  const [loading, setLoading] = useState(true);
  const [totalProprias, setTotalProprias] = useState(0);
  const [resolvedCount, setResolvedCount] = useState(0);
  const [compliance, setCompliance] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [detail, setDetail] = useState<Occurrence | null>(null);
  const [rascunhoOcorrencia, setRascunhoOcorrencia] = useState(false);
  const [rascunhoOS, setRascunhoOS] = useState(false);

  const fiscalId = fiscal?.id;
  const load = useCallback(async () => {
    setLoading(true);
    // A lista recente é baseada na trilha imutável: isso identifica quem
    // efetivamente registrou a resolução, em vez de quem abriu a ocorrência.
    const desde = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const [{ data: resolucoes }, { data: diretorio }] = await Promise.all([
      supabase.from('auditoria').select('ocorrencia_id, fiscal_id, created_at')
        .eq('status_novo', 'Resolvida').gte('created_at', desde)
        .order('created_at', { ascending: false }).limit(50),
      supabase.rpc('get_recent_resolution_fiscals'),
    ]);
    const latestByOccurrence = new Map<string, { fiscalId: string; resolvedAt: string }>();
    (resolucoes ?? []).forEach((row) => {
      if (!latestByOccurrence.has(row.ocorrencia_id)) {
        latestByOccurrence.set(row.ocorrencia_id, { fiscalId: row.fiscal_id, resolvedAt: row.created_at });
      }
    });
    const occurrenceIds = [...latestByOccurrence.keys()];
    if (occurrenceIds.length) {
      // A lista não pede `fotos`: a coluna guarda arquivos e não é exibida aqui.
      let query = supabase.from('ocorrencias').select(OCCURRENCE_COLUMNS)
        .in('id', occurrenceIds).eq('status', 'Resolvida');
      if (categoria !== 'Todas') query = query.eq('categoria', categoria);
      if (bairro !== 'Todos') query = query.eq('bairro', bairro);
      const { data } = await query;
      const names = new Map((diretorio ?? []).map((fiscal: { id: string; nome: string }) => [fiscal.id, fiscal.nome]));
      const byId = new Map((data ?? []).map((item) => [item.id, item]));
      setItems(occurrenceIds.flatMap((id) => {
        const item = byId.get(id);
        const resolution = latestByOccurrence.get(id);
        return item && resolution ? [{ ...item, resolvedBy: names.get(resolution.fiscalId) ?? 'Fiscal', resolvedAt: resolution.resolvedAt }] : [];
      }));
    } else {
      setItems([]);
    }
    setLoading(false);

    if (fiscalId) {
      const { count: resolved } = await supabase
        .from('ocorrencias').select('id', { count: 'exact', head: true })
        .eq('fiscal_registrou', fiscalId).eq('status', 'Resolvida');
      const { count: totalAssigned } = await supabase
        .from('ocorrencias').select('id', { count: 'exact', head: true })
        .eq('fiscal_registrou', fiscalId);
      setTotalProprias(totalAssigned ?? 0);
      setResolvedCount(resolved ?? 0);
      setCompliance(totalAssigned ? Math.round(((resolved ?? 0) / totalAssigned) * 100) : 0);
    }
  }, [categoria, bairro, fiscalId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    let ativo = true;
    if (!fiscalId) {
      setRascunhoOcorrencia(false);
      setRascunhoOS(false);
      return () => { ativo = false; };
    }
    void rascunhosDisponiveis(fiscalId).then((tipos) => {
      if (!ativo) return;
      setRascunhoOcorrencia(tipos.includes('nova-ocorrencia'));
      setRascunhoOS(tipos.includes('nova-os'));
    });
    return () => { ativo = false; };
  }, [fiscalId]);

  const bairros = [...new Set(items.map((i) => i.bairro))];
  const abertasComPrazo = items.filter((item) => !['Resolvida', 'Arquivada'].includes(item.status)
    && Number.isFinite(new Date(item.sla_deadline).getTime()));
  const prazosAtrasados = abertasComPrazo.filter((item) => new Date(item.sla_deadline).getTime() < Date.now());
  const prazosEmBreve = abertasComPrazo.sort((a, b) => new Date(a.sla_deadline).getTime() - new Date(b.sla_deadline).getTime()).slice(0, 3);

  if (detail) {
    return <OccurrenceDetail item={detail} fiscal={fiscal} isAdmin={isAdmin} onClose={() => { setDetail(null); load(); }} />;
  }

  return (
    <>
      <PageTitle
        eyebrow={`Olá, ${fiscal?.nome?.split(' ')[0] ?? 'Fiscal'}`}
        title="Central de fiscalização"
        action={
          <button
            className="icon-button light"
            onClick={() => setShowFilters(!showFilters)}
            aria-label={showFilters ? 'Fechar filtros' : 'Abrir filtros'}
            aria-expanded={showFilters}
            aria-controls={showFilters ? 'filtros-ocorrencias' : undefined}
            title={showFilters ? 'Fechar filtros' : 'Abrir filtros'}
          >
            <SlidersHorizontal size={19} />
          </button>
        }
      />
      <section className="personal-summary">
        <div>
          <span>Meus registros</span>
          <b>{totalProprias}</b>
          <small>ocorrências</small>
        </div>
        <div>
          <span>Resolvidas</span>
          <b>{resolvedCount}</b>
          <small>no total</small>
        </div>
        <div>
          <span>Concluídas</span>
          <b>{compliance}%</b>
          <small>dos meus registros</small>
        </div>
      </section>
      <button className="activity-shortcut" onClick={() => onNavigate('dashboard')}>
        <BarChart3 size={23} aria-hidden="true" /><span><b>Meu acompanhamento</b><small>Ocorrências, OS, documentos e mais</small></span><ChevronRight size={19} aria-hidden="true" />
      </button>
      <button className="new-report" onClick={() => onNavigate('new')}>
        <div className="new-report-icon"><Plus size={22} /></div>
        <div>
          <b>Registrar ocorrência</b>
          <span>Envie uma nova denúncia de fiscalização</span>
        </div>
        <ChevronRight size={20} />
      </button>
      <button className="home-quick-action" onClick={() => onNavigate('orders')}>
        <FileText size={19} aria-hidden="true" />
        <span><b>Ordens de serviço</b><small>Consultar ou abrir uma nova OS</small></span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>

      {(rascunhoOcorrencia || rascunhoOS) && (
        <section className="home-drafts" aria-labelledby="home-drafts-title">
          <h2 id="home-drafts-title">Retomar rascunho</h2>
          {rascunhoOcorrencia && <button onClick={() => onNavigate('new')}>
            <span><b>Ocorrência em andamento</b><small>Salva neste aparelho · toque para continuar</small></span><ChevronRight size={18} aria-hidden="true" />
          </button>}
          {rascunhoOS && <button onClick={() => onNavigate('orders')}>
            <span><b>Ordem de serviço em andamento</b><small>Salva neste aparelho · toque para continuar</small></span><ChevronRight size={18} aria-hidden="true" />
          </button>}
        </section>
      )}

      {!loading && prazosEmBreve.length > 0 && (
        <section className={`home-deadlines ${prazosAtrasados.length ? 'has-overdue' : ''}`} aria-labelledby="home-deadlines-title">
          <div className="home-deadlines-heading">
            <AlertTriangle size={19} aria-hidden="true" />
            <span><b id="home-deadlines-title">Prazos de atendimento</b><small>{prazosAtrasados.length ? `${prazosAtrasados.length} prazo${prazosAtrasados.length === 1 ? '' : 's'} vencido${prazosAtrasados.length === 1 ? '' : 's'} nos registros recentes` : 'Próximos prazos nos registros recentes'}</small></span>
          </div>
          <div className="home-deadline-list">
            {prazosEmBreve.map((item) => {
              const vencido = new Date(item.sla_deadline).getTime() < Date.now();
              return <button key={item.id} onClick={() => setDetail(item)}>
                <span><b>{item.categoria}</b><small>{item.bairro} · {item.status}</small></span>
                <time className={vencido ? 'overdue' : ''} dateTime={item.sla_deadline}>{vencido ? 'Vencido' : new Date(item.sla_deadline).toLocaleDateString('pt-BR')}</time>
              </button>;
            })}
          </div>
        </section>
      )}

      {showFilters && (
        <div className="filter-panel" id="filtros-ocorrencias">
          <div className="filter-panel-header">
            <b>Filtros</b>
            <button className="icon-button" aria-label="Fechar filtros" onClick={() => setShowFilters(false)}><X size={18} /></button>
          </div>
          <label>
            Categoria
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option>Todas</option>
              {['Buraco na via', 'Iluminação pública', 'Poluição sonora', 'Entulho / lixo irregular', 'Poda de árvore / risco de queda', 'Vazamento de água / esgoto', 'Ocupação irregular de calçada', 'Sinalização de trânsito danificada', 'Comércio/obra sem licença'].map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label>
            Bairro
            <select value={bairro} onChange={(e) => setBairro(e.target.value)}>
              <option>Todos</option>
              {bairros.map((b) => <option key={b}>{b}</option>)}
            </select>
          </label>
          <button className="ghost-button small" onClick={() => { setCategoria('Todas'); setBairro('Todos'); }}>Limpar filtros</button>
        </div>
      )}

      <div className="section-heading">
        <h2>Ocorrências recentes</h2>
        <button onClick={() => onNavigate('dashboard')}>Ver painel</button>
      </div>
      <div className="filter-row">
        <span className="result-count">{items.length} resolvidas nos últimos 3 dias</span>
      </div>
      {loading ? (
        <SkeletonList linhas={3} label="Carregando ocorrências" />
      ) : items.length === 0 ? (
        <EmptyState icon={<MapPin size={27} />} title="Nenhuma ocorrência resolvida recentemente" message="As situações resolvidas por fiscais nos últimos três dias aparecerão aqui." />
      ) : (
        <div className="occurrence-list">
          {items.map((item) => (
            <OccurrenceCard key={item.id} item={item} onClick={() => setDetail(item)} />
          ))}
        </div>
      )}
    </>
  );
}

export function OccurrenceCard({ item, onClick }: { item: Occurrence & { resolvedBy?: string; resolvedAt?: string }; onClick?: () => void }) {
  const overdue = new Date(item.sla_deadline).getTime() < Date.now() && !['Resolvida', 'Arquivada'].includes(item.status);
  return (
    <article
      className="occurrence-card tapable"
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => { if (onClick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(); } }}
    >
      <div className="card-top">
        <span className={`status-dot ${item.status.toLowerCase().replace(/ /g, '-')}`} />
        <span className="card-category">{item.categoria}</span>
        <UrgencyBadge urgency={item.urgencia} />
      </div>
      <h3>{item.descricao}</h3>
      <div className="card-meta">
        <span><MapPin size={14} />{item.bairro}</span>
        <span><Clock3 size={14} />{overdue ? 'SLA estourado' : `SLA ${new Date(item.sla_deadline).toLocaleDateString('pt-BR')}`}</span>
      </div>
      <div className="card-footer">
        <Badge danger={overdue}>{item.status}</Badge>
        <span>{item.resolvedBy ? `Resolvida por ${item.resolvedBy} · ${new Date(item.resolvedAt ?? item.created_at).toLocaleDateString('pt-BR')}` : new Date(item.created_at).toLocaleDateString('pt-BR')}</span>
      </div>
    </article>
  );
}
