import { Bell, ChevronRight, FileCheck2, FileText, LogOut, Map, MessageSquare, Palette, ShieldCheck, User, Users } from 'lucide-react';
import { signOut } from '@/lib/authActions';
import { Fiscal, Screen } from '@/lib/types';
import { PageTitle } from '@/components/ui';
import { FiscalAvatar } from '@/components/FiscalAvatar';

export function MoreScreen({
  fiscal,
  unreadCount,
  onNavigate,
  isAdmin = false,
}: {
  fiscal: Fiscal | null;
  unreadCount: number;
  onNavigate: (s: Screen) => void;
  isAdmin?: boolean;
}) {
  const items: { id: Screen; label: string; desc: string; icon: typeof User; badge?: number }[] = [
    // O painel vem primeiro para o administrador: é a tela que ele mais usa e
    // que não existe na barra de baixo.
    ...(isAdmin
      ? [{ id: 'admin' as Screen, label: 'Painel Administrativo', desc: 'Aprovar contas e gerenciar os registros gerais', icon: ShieldCheck }]
      : []),
    { id: 'profile', label: 'Meu perfil', desc: 'Dados pessoais e notificações', icon: User },
    { id: 'appearance', label: 'Aparência', desc: 'Tema, acessibilidade e informações legais', icon: Palette },
    { id: 'notifications', label: 'Notificações', desc: 'Avisos, prazos e status', icon: Bell, badge: unreadCount },
    { id: 'messages', label: 'Mensagens', desc: 'Conversa com a administração', icon: MessageSquare },
    { id: 'map', label: 'Mapa da cidade', desc: 'Ocorrências geolocalizadas', icon: Map },
    { id: 'audit', label: 'Auditoria', desc: 'Histórico imutável de ações', icon: FileCheck2 },
    { id: 'documents', label: 'Documentos', desc: 'Fotos e arquivos de fiscalização', icon: FileText },
    { id: 'users', label: 'Fiscais cadastrados', desc: 'Equipe municipal', icon: Users },
  ];

  return (
    <>
      <PageTitle eyebrow="Área do fiscal" title="Mais opções" />
      <div className="profile-card">
        <FiscalAvatar fiscal={fiscal} />
        <div>
          <b>{fiscal?.nome ?? 'Fiscal'}</b>
          <span>{fiscal?.bairro ?? 'Região não definida'}</span>
        </div>
      </div>
      <div className="more-list">
        {items.map(({ id, label, desc, icon: Icon, badge }) => (
          <button key={id} className="more-item tapable" onClick={() => onNavigate(id)}>
            <div className="more-icon"><Icon size={18} /></div>
            <div>
              <b>{label}</b>
              <span>{desc}</span>
            </div>
            {!!badge && <span className="more-badge">{badge}</span>}
            <ChevronRight size={18} className="order-chevron" />
          </button>
        ))}
      </div>
      <a className="drawer-link" href="#/privacidade">
        <ShieldCheck size={19} /> Política de privacidade
      </a>
      <button className="drawer-link logout" onClick={() => void signOut()}>
        <LogOut size={19} /> Encerrar sessão
      </button>
    </>
  );
}
