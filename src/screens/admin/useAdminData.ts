import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  FISCAL_COLUMNS,
  FISCAL_LOCATION_COLUMNS,
} from '@/lib/columns';
import type { Fiscal } from '@/lib/types';

export type FiscalWithStatus = Fiscal & {
  is_online: boolean;
  last_seen: string;
  /** Último registro feito pelo fiscal (qualquer módulo), ou null se nunca registrou. */
  ultimo_registro: string | null;
  current_location: { lat: number; lng: number } | null;
  battery_level: number | null;
  occurrence_count: number;
  resolved_count: number;
  is_banned: boolean;
};

export type AdminStats = {
  total: number;
  online: number;
  offline: number;
  banned: number;
  total_occurrences: number;
  resolved_today: number;
};

type LocationRow = {
  fiscal_id: string;
  latitude: number;
  longitude: number;
  battery_level: number | null;
  is_online: boolean;
  last_seen: string;
};

type OccurrenceStatsRow = { fiscal_registrou: string | null; status: string; created_at: string };
type BanRow = { id: string; ban_type: 'temporary' | 'permanent'; expires_at: string | null };

const STATS_VAZIO: AdminStats = {
  total: 0, online: 0, offline: 0, banned: 0, total_occurrences: 0, resolved_today: 0,
};

/**
 * Dados do painel administrativo: fiscais com situação, localização e
 * contagens; logins do dia; banimentos.
 *
 * Extraído da tela (que tinha 20 `useState` e 4 `useEffect` num arquivo só):
 * aqui mora a consulta e a agregação; a tela cuida de apresentar e agir.
 *
 * A busca de localização é resiliente de propósito: se a RLS de
 * `fiscal_location` falhar, o painel ainda mostra a equipe (só sem a coluna
 * "online"), em vez de ficar inutilizável.
 */
export function useAdminData() {
  const [fiscais, setFiscais] = useState<FiscalWithStatus[]>([]);
  const [stats, setStats] = useState<AdminStats>(STATS_VAZIO);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [pageError, setPageError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const [fiscaisResult, administradoresResult, locationsResult, bannedResult, occurrencesResult, resolvedResult] = await Promise.all([
        supabase.from('fiscais').select(FISCAL_COLUMNS),
        supabase.from('administradores').select('id'),
        supabase.from('fiscal_location').select(FISCAL_LOCATION_COLUMNS).order('last_seen', { ascending: false }),
        supabase.from('banned_users').select('id, ban_type, expires_at'),
        // `created_at` entra aqui para o painel saber quem nunca registrou nada:
        // o histórico completo já está na própria tabela que esta consulta lê.
        supabase.from('ocorrencias').select('fiscal_registrou, status, created_at'),
        supabase.from('auditoria').select('id', { count: 'exact', head: true })
          .eq('status_novo', 'Resolvida').gte('created_at', startOfDay.toISOString()),
      ]);

      // A localização é complementar: sem ela o painel continua útil.
      const failure = [fiscaisResult.error, administradoresResult.error, bannedResult.error, occurrencesResult.error, resolvedResult.error]
        .find((error) => error !== null);
      if (failure) throw failure;
      if (locationsResult.error) {
        console.error('Localização dos fiscais indisponível:', locationsResult.error);
      }

      const idsAdministradores = new Set((administradoresResult.data ?? []).map((admin) => admin.id));
      // A conta administrativa pode ter um perfil técnico em `fiscais`, mas
      // não pertence ao diretório nem às ações de gestão da equipe.
      const fiscaisData = (fiscaisResult.data ?? []).filter((fiscal) => !idsAdministradores.has(fiscal.id));
      const locations = (locationsResult.data ?? []) as LocationRow[];
      const banned = (bannedResult.data ?? []) as BanRow[];
      const occurrences = ((occurrencesResult.data ?? []) as OccurrenceStatsRow[]).filter((occurrence) =>
        !occurrence.fiscal_registrou || !idsAdministradores.has(occurrence.fiscal_registrou));
      const activeBanIds = new Set(banned
        .filter((ban) => ban.ban_type === 'permanent' || Boolean(ban.expires_at && new Date(ban.expires_at).getTime() > Date.now()))
        .map((ban) => ban.id));

      const locationMap = new Map<string, LocationRow>();
      locations.forEach((location) => {
        const previous = locationMap.get(location.fiscal_id);
        if (!previous || new Date(location.last_seen) > new Date(previous.last_seen)) {
          locationMap.set(location.fiscal_id, location);
        }
      });

      const occurrenceStats = new Map<string, { total: number; resolved: number }>();
      const ultimoRegistro = new Map<string, string>();
      occurrences.forEach((occurrence) => {
        if (!occurrence.fiscal_registrou) return;
        const current = occurrenceStats.get(occurrence.fiscal_registrou) ?? { total: 0, resolved: 0 };
        current.total += 1;
        if (occurrence.status === 'Resolvida') current.resolved += 1;
        occurrenceStats.set(occurrence.fiscal_registrou, current);
        const anterior = ultimoRegistro.get(occurrence.fiscal_registrou);
        if (!anterior || occurrence.created_at > anterior) {
          ultimoRegistro.set(occurrence.fiscal_registrou, occurrence.created_at);
        }
      });

      const processedFiscais: FiscalWithStatus[] = fiscaisData.map((fiscal) => {
        const location = locationMap.get(fiscal.id);
        const lastSeen = location?.last_seen ?? fiscal.created_at ?? '';
        const isOnline = Boolean(location?.is_online) && Date.now() - new Date(lastSeen).getTime() < 5 * 60 * 1000;
        const fiscalStats = occurrenceStats.get(fiscal.id) ?? { total: 0, resolved: 0 };
        const hasCoordinates = location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)
          && (location.latitude !== 0 || location.longitude !== 0);

        return {
          ...fiscal,
          is_online: isOnline,
          // `last_seen` é o "visto agora" (localização); `ultimo_registro` é
          // trabalho de fato — os dois respondem perguntas diferentes.
          ultimo_registro: ultimoRegistro.get(fiscal.id) ?? null,
          last_seen: lastSeen,
          current_location: hasCoordinates ? { lat: location.latitude, lng: location.longitude } : null,
          battery_level: location?.battery_level ?? null,
          occurrence_count: fiscalStats.total,
          resolved_count: fiscalStats.resolved,
          is_banned: activeBanIds.has(fiscal.id),
        };
      });

      setFiscais(processedFiscais);
      setStats({
        total: processedFiscais.length,
        online: processedFiscais.filter((fiscal) => fiscal.is_online).length,
        offline: processedFiscais.filter((fiscal) => !fiscal.is_online).length,
        banned: processedFiscais.filter((fiscal) => fiscal.is_banned).length,
        total_occurrences: occurrences.length,
        resolved_today: resolvedResult.count ?? 0,
      });
    } catch (error) {
      console.error('Erro ao carregar dados administrativos:', error);
      setPageError('Não foi possível carregar os dados. Confira as migrations e políticas do Supabase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const verifyAdmin = async () => {
      const { data: isAdmin, error } = await supabase.rpc('is_admin');
      if (!active) return;
      if (error || !isAdmin) {
        setPageError(error ? 'Não foi possível verificar sua permissão administrativa.' : 'Acesso restrito a administradores do SIFAU.');
        setLoading(false);
        return;
      }
      setAuthorized(true);
      await loadData();
    };
    void verifyAdmin();
    return () => { active = false; };
  }, [loadData]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  return {
    fiscais, stats, loading, refreshing, authorized, pageError,
    setPageError, loadData, refresh,
  };
}
