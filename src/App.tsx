import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, ClipboardList, FileText, Home as HomeIcon, Menu as MenuIcon } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { Fiscal, Screen } from '@/lib/types';
import { AppShell, LoadingScreen } from '@/components/AppShell';
import { MapScreenBoundary } from '@/components/MapScreenBoundary';
import { useSession } from '@/lib/useSession';
import { signOut } from '@/lib/authActions';
import { SkeletonPage } from '@/components/ui';
import { FISCAL_COLUMNS } from '@/lib/columns';
import { useHashRoute, usePaginaPrivacidade } from '@/lib/useHashRoute';
import { AuthScreen } from '@/screens/AuthScreen';
import { NovaSenhaScreen } from '@/screens/NovaSenhaScreen';
import { PrivacyScreen } from '@/screens/PrivacyScreen';
import { HomeScreen } from '@/screens/HomeScreen';
import { NewOccurrence } from '@/screens/NewOccurrence';
import { Inspection } from '@/screens/Inspection';
import { isRecoverableSyncError, setQueueUser, startAutoSync } from '@/lib/offlineQueue';
import { registerPush, unregisterPush } from '@/lib/push';
import { locationTracker } from '@/lib/locationTracking';

const Dashboard = lazy(() => import('@/screens/Dashboard').then((module) => ({ default: module.Dashboard })));
const Orders = lazy(() => import('@/screens/Orders').then((module) => ({ default: module.Orders })));
const Audit = lazy(() => import('@/screens/Audit').then((module) => ({ default: module.Audit })));
const UsersScreen = lazy(() => import('@/screens/UsersScreen').then((module) => ({ default: module.UsersScreen })));
const MoreScreen = lazy(() => import('@/screens/MoreScreen').then((module) => ({ default: module.MoreScreen })));
const ProfileScreen = lazy(() => import('@/screens/ProfileScreen').then((module) => ({ default: module.ProfileScreen })));
const AppearanceScreen = lazy(() => import('@/screens/AppearanceScreen').then((module) => ({ default: module.AppearanceScreen })));
const NotificationsScreen = lazy(() => import('@/screens/NotificationsScreen').then((module) => ({ default: module.NotificationsScreen })));
const MessagesScreen = lazy(() => import('@/screens/MessagesScreen').then((module) => ({ default: module.MessagesScreen })));
const MAP_CHUNK_RELOAD_KEY = 'sifau-map-chunk-reload';
const MapScreen = lazy(() => import('@/screens/MapScreen')
  .then((module) => {
    // Se houve uma recarga por chunk desatualizado, a versão nova abriu: remove
    // a trava para que uma futura publicação possa usar a mesma recuperação.
    try { window.sessionStorage.removeItem(MAP_CHUNK_RELOAD_KEY); } catch { /* armazenamento opcional */ }
    return { default: module.MapScreen };
  })
  .catch((error: unknown) => {
    const detalhe = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    const falhaDeChunk = /failed to fetch dynamically imported module|importing a module script failed|chunkloaderror|loading chunk .* failed/i.test(detalhe);
    if (falhaDeChunk) {
      try {
        if (window.sessionStorage.getItem(MAP_CHUNK_RELOAD_KEY) !== '1') {
          window.sessionStorage.setItem(MAP_CHUNK_RELOAD_KEY, '1');
          // Após uma publicação, o shell pode continuar apontando para o nome
          // antigo do chunk do mapa. Atualizar o documento busca os nomes novos.
          window.location.reload();
          return new Promise<{ default: typeof import('@/screens/MapScreen').MapScreen }>(() => undefined);
        }
      } catch { /* segue para a recuperação visual do mapa */ }
    }
    throw error;
  }));
const DocumentsScreen = lazy(() => import('@/screens/DocumentsScreen').then((module) => ({ default: module.DocumentsScreen })));
const AdminScreen = lazy(() => import('@/screens/AdminScreen').then((module) => ({ default: module.AdminScreen })));

const navItems: { id: Screen; label: string; icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'Início', icon: HomeIcon },
  { id: 'inspection', label: 'Vistoria', icon: ClipboardList },
  { id: 'dashboard', label: 'Painel', icon: BarChart3 },
  { id: 'orders', label: 'Ordens', icon: FileText },
  { id: 'more', label: 'Mais', icon: MenuIcon },
];

// 'pending' saiu junto com o cadastro público: conta criada pelo administrador
// já nasce ativa, então o único estado negativo possível é 'banned'.
// 'inactive' cobre o caso da conta desativada fora do fluxo (ex.: suspendida
// no painel e o RPC de checagem ainda não refletiu) — a mensagem é diferente
// de banimento porque a saída também é: falar com a administração.
type AccessState = 'idle' | 'checking' | 'allowed' | 'inactive' | 'banned' | 'error';

function App() {
  const { session, loading, recuperacao, encerrarRecuperacao } = useSession();
  const paginaPrivacidade = usePaginaPrivacidade();
  const currentUserRef = useRef(session?.user.id);
  currentUserRef.current = session?.user.id;
  const [accessUserId, setAccessUserId] = useState<string | null>(null);
  // A tela vive no hash (`#/dashboard`): deep-link, botão voltar e tela
  // compartilhável. Ver lib/useHashRoute.ts.
  const [screen, setScreen] = useHashRoute();
  const [profileError, setProfileError] = useState(false);
  const [fiscal, setFiscal] = useState<Fiscal | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [accessState, setAccessState] = useState<AccessState>('idle');

  useEffect(() => {
    const userId = session?.user.id;
    setAccessUserId(userId ?? null);
    // Troca de conta (ou saída) volta ao início; o hash acompanha.
    setScreen('home');
    setUnreadCount(0);
    setProfileError(false);
    if (!userId) {
      setAccessState('idle');
      setIsAdmin(false);
      setFiscal(null);
      return;
    }

    let cancelled = false;
    let checkingAccess = false;
    let lastVerifiedAllowed = false;
    let lastVerifiedAdmin = false;
    setAccessState('checking');

    const verifyAccess = async () => {
      if (checkingAccess || cancelled) return;
      checkingAccess = true;
      try {
        const { data: privacyReady, error: privacyError } = await supabase.rpc('account_isolation_ready');
        if (cancelled) return;
        if (privacyError || privacyReady !== true) {
          if (!lastVerifiedAllowed || !isRecoverableSyncError(privacyError)) setAccessState('error');
          return;
        }
        const { data: adminResult, error: adminError } = await supabase.rpc('is_admin');
        if (cancelled) return;
        if (adminError) {
          console.error('Não foi possível verificar o perfil administrativo:', adminError);
          if (!lastVerifiedAllowed || !isRecoverableSyncError(adminError)) setAccessState('error');
          return;
        }
        if (adminResult) {
          lastVerifiedAllowed = true;
          lastVerifiedAdmin = true;
          setIsAdmin(true);
          setAccessState('allowed');
          return;
        }

        if (lastVerifiedAdmin) lastVerifiedAllowed = false;
        lastVerifiedAdmin = false;
        setIsAdmin(false);
        const [{ data: banned, error: banError }, { data: active, error: activeError }] = await Promise.all([
          supabase.rpc('is_user_banned'),
          supabase.rpc('is_active_fiscal'),
        ]);
        if (cancelled) return;
        if (banError || activeError) {
          const accessError = banError ?? activeError;
          console.error('Não foi possível verificar o acesso do fiscal:', accessError);
          if (!lastVerifiedAllowed || !isRecoverableSyncError(accessError)) setAccessState('error');
        } else if (banned) {
          lastVerifiedAllowed = false;
          setAccessState('banned');
        } else if (active) {
          lastVerifiedAllowed = true;
          setAccessState('allowed');
        } else {
          lastVerifiedAllowed = false;
          setAccessState('inactive');
        }
      } catch (error) {
        console.error('Não foi possível verificar o acesso:', error);
        if (!lastVerifiedAllowed || !isRecoverableSyncError(error)) setAccessState('error');
      } finally {
        checkingAccess = false;
      }
    };

    void verifyAccess();
    const intervalId = window.setInterval(() => {
      if (!document.hidden) void verifyAccess();
    }, 60000);
    const verifyOnFocus = () => { void verifyAccess(); };
    window.addEventListener('focus', verifyOnFocus);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', verifyOnFocus);
    };
  }, [session?.user.id, setScreen]);

  const sessionUserId = session?.user.id;
  const loadFiscal = useCallback(async () => {
    if (!sessionUserId || accessState !== 'allowed') {
      setFiscal(null);
      return;
    }

    setProfileError(false);
    const { data, error } = await supabase
      .from('fiscais')
      .select(FISCAL_COLUMNS)
      .eq('id', sessionUserId)
      .maybeSingle();

    if (currentUserRef.current !== sessionUserId) return;
    if (error || !data) {
      setProfileError(true);
      console.error('Erro ao carregar fiscal:', error);
      return;
    }
    setFiscal(data);
  }, [sessionUserId, accessState]);

  useEffect(() => { void loadFiscal(); }, [loadFiscal]);

  // Um administrador COMEÇA no painel, mas não fica preso nele: ele também é
  // fiscal de campo e precisa alcançar as outras telas. Com `screen` entre as
  // dependências, este efeito rodava a cada navegação e desfazia o toque no
  // mesmo instante — o app voltava para o painel e a navegação parecia morta.
  // Agora a troca só acontece quando a CONDIÇÃO de administrador muda.
  useEffect(() => {
    setScreen((atual) => {
      if (isAdmin) return 'admin';
      return atual === 'admin' ? 'home' : atual;
    });
    // `setScreen` é estável (useCallback sem dependências em useHashRoute).
  }, [isAdmin, setScreen]);

  useEffect(() => {
    setQueueUser(accessState === 'allowed' && accessUserId === sessionUserId ? sessionUserId ?? null : null);
  }, [sessionUserId, accessState, accessUserId]);

  useEffect(() => {
    if (accessState === 'allowed' && accessUserId === sessionUserId) return startAutoSync();
  }, [sessionUserId, accessState, accessUserId]);

  useEffect(() => {
    const fiscalId = fiscal?.id;
    if (accessState === 'allowed' && fiscalId && !isAdmin) {
      void registerPush(fiscalId);
      return;
    }
    void unregisterPush();
  }, [accessState, fiscal?.id, isAdmin]);

  useEffect(() => {
    const fiscalId = fiscal?.id;
    if (accessState !== 'allowed' || !fiscalId || isAdmin) {
      locationTracker.stopTracking();
      return;
    }

    const start = () => {
      if (!document.hidden) locationTracker.startTracking(fiscalId);
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        void locationTracker.markOffline();
        locationTracker.stopTracking();
      } else {
        start();
      }
    };
    const handleBeforeUnload = () => {
      void locationTracker.markOffline();
      locationTracker.stopTracking();
    };

    start();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      void locationTracker.markOffline();
      locationTracker.stopTracking();
    };
  }, [accessState, fiscal?.id, isAdmin]);

  useEffect(() => {
    try {
      if (accessState === 'allowed' && localStorage.getItem('sifau-open-notifications')) {
        localStorage.removeItem('sifau-open-notifications');
        setScreen('notifications');
      }
    } catch (error) {
      console.error('Erro ao acessar localStorage:', error);
    }
  }, [accessState, setScreen]);

  useEffect(() => {
    const fiscalId = fiscal?.id;
    if (accessState !== 'allowed' || !fiscalId || isAdmin) {
      setUnreadCount(0);
      return;
    }

    const refreshUnread = async () => {
      const { count, error } = await supabase
        .from('notificacoes')
        .select('id', { count: 'exact', head: true })
        .eq('fiscal_id', fiscalId)
        .eq('lida', false);
      if (error) {
        console.error('Erro ao consultar notificações não lidas:', error);
        return;
      }
      setUnreadCount(count ?? 0);
    };

    void refreshUnread();
    const channel = supabase
      .channel(`unread-${fiscalId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notificacoes', filter: `fiscal_id=eq.${fiscalId}` },
        () => { void refreshUnread(); },
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [accessState, fiscal?.id, isAdmin]);

  // A política de privacidade é pública: vem antes de qualquer checagem de
  // sessão ou de configuração, para quem ainda não tem conta poder lê-la.
  if (paginaPrivacidade) return <PrivacyScreen />;

  if (!isSupabaseConfigured) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>Configuração necessária</h1>
          <p className="muted">O SIFAU precisa das credenciais públicas do projeto Supabase para iniciar.</p>
          <ol>
            <li>Copie <code>.env.example</code> para <code>.env</code>.</li>
            <li>Preencha <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code>.</li>
            <li>Reinicie o servidor de desenvolvimento.</li>
          </ol>
          <p className="muted">Nunca use a chave <code>service_role</code> no aplicativo.</p>
        </div>
      </div>
    );
  }

  if (loading) return <LoadingScreen message="Carregando SIFAU" />;

  // O link de recuperação abre uma sessão ANTES de o fiscal definir a senha.
  // Por isso esta tela vem antes da checagem de sessão: sem isso, abrir o link
  // levaria direto para dentro do aplicativo, com a senha ainda valendo a antiga.
  if (recuperacao.situacao !== 'nenhuma') {
    return (
      <NovaSenhaScreen
        problema={recuperacao.situacao === 'erro' ? recuperacao.mensagem : null}
        email={session?.user.email ?? null}
        onConcluir={encerrarRecuperacao}
      />
    );
  }

  if (!session) return <AuthScreen />;
  if (accessUserId !== session.user.id) return <LoadingScreen message="Verificando sua conta" />;
  if (accessState === 'checking' || accessState === 'idle') return <LoadingScreen message="Verificando permissões" />;
  if (accessState === 'inactive' || accessState === 'banned' || accessState === 'error') {
    const title = accessState === 'inactive'
      ? 'Conta desativada'
      : accessState === 'banned'
        ? 'Acesso bloqueado'
        : 'Não foi possível verificar seu acesso';
    const message = accessState === 'inactive'
      ? 'Sua conta está desativada no SIFAU. Fale com a administração para reativar o acesso.'
      : accessState === 'banned'
        ? 'Sua conta está bloqueada por decisão administrativa. Entre em contato com a administração do sistema.'
        : 'Verifique a conexão e se a atualização de privacidade SQL_EDITOR_ISOLAR_CONTAS.txt foi aplicada. O acesso fica bloqueado até a verificação para não expor dados de outra conta.';

    return (
      <div className="auth-page">
        <div className="auth-card">
          <h1>{title}</h1>
          <p className="muted">{message}</p>
          <button className="ghost-button full" onClick={() => void signOut()}>Encerrar sessão</button>
        </div>
      </div>
    );
  }

  if (profileError) return <div className="auth-page"><div className="auth-card">
    <h1>Não foi possível carregar seu perfil</h1><p className="muted">Confira a conexão e tente novamente. Nenhum dado de outra conta será exibido.</p>
    <button className="primary-button full" onClick={() => void loadFiscal()}>Tentar novamente</button>
    <button className="ghost-button full" onClick={() => void signOut()}>Encerrar sessão</button>
  </div></div>;
  if (!fiscal || fiscal.id !== session.user.id) return <LoadingScreen message="Carregando seu perfil" />;

  const renderScreen = () => {
    switch (screen) {
      case 'new':
        return <NewOccurrence fiscal={fiscal} onDone={() => setScreen('home')} />;
      case 'inspection':
        return <Inspection fiscal={fiscal} />;
      case 'dashboard':
        return <Dashboard />;
      case 'orders':
        return <Orders fiscal={fiscal} isAdmin={isAdmin} />;
      case 'audit':
        return <Audit />;
      case 'users':
        return <UsersScreen currentFiscal={fiscal} />;
      case 'more':
        return <MoreScreen fiscal={fiscal} unreadCount={unreadCount} onNavigate={setScreen} isAdmin={isAdmin} />;
      case 'profile':
        return <ProfileScreen fiscal={fiscal} onUpdated={loadFiscal} />;
      case 'appearance':
        return <AppearanceScreen onNavigate={setScreen} />;
      case 'notifications':
        return <NotificationsScreen fiscal={fiscal} onNavigate={setScreen} />;
      case 'messages':
        return <MessagesScreen fiscal={fiscal} />;
      case 'map':
        return <MapScreenBoundary onReturn={() => setScreen('home')}><MapScreen /></MapScreenBoundary>;
      case 'documents':
        return <DocumentsScreen fiscal={fiscal} />;
      case 'admin':
        return isAdmin ? <AdminScreen /> : <HomeScreen fiscal={fiscal} onNavigate={setScreen} />;
      default:
        return <HomeScreen fiscal={fiscal} onNavigate={setScreen} isAdmin={isAdmin} />;
    }
  };

  return (
    <AppShell
      key={session.user.id}
      fiscal={fiscal}
      screen={screen}
      onScreen={setScreen}
      navItems={navItems}
      unreadCount={unreadCount}
      isAdmin={isAdmin}
    >
      <Suspense fallback={<SkeletonPage />}>
        {renderScreen()}
      </Suspense>
    </AppShell>
  );
}

export default App;
