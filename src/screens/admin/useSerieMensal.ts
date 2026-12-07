import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { SerieMensal } from '@/lib/graficos';

/**
 * Carrega `get_dashboard_monthly()` para o painel administrativo.
 *
 * A função não recebe filtro de conta: ela é `SECURITY INVOKER`, então a RLS
 * de cada tabela decide o que aparece. Quem chama só precisa ser admin — o
 * gate está no próprio banco (`is_admin()`), não na tela.
 *
 * Erro não vira série vazia: `erro` é devolvido para a tela poder dizer "não
 * deu para carregar" em vez de desenhar um gráfico zerado, que pareceria um
 * mês sem trabalho.
 */
export function useSerieMensal(meses: number) {
  const [dados, setDados] = useState<SerieMensal | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    const { data, error } = await supabase.rpc('get_dashboard_monthly', { p_meses: meses });
    if (error) {
      setErro(error.message);
      setDados(null);
    } else {
      setDados(normalizar(data));
    }
    setCarregando(false);
  }, [meses]);

  useEffect(() => { void carregar(); }, [carregar]);

  return { dados, carregando, erro, recarregar: carregar };
}

/**
 * O `jsonb` chega do PostgREST sem tipos. Normalizar aqui — e não espalhar
 * `as` pelos componentes — mantém a garantia de que a tela nunca recebe
 * `undefined` onde espera número: série incompleta é completada com zero.
 */
export function normalizar(bruto: unknown): SerieMensal {
  const valor = (bruto ?? {}) as Partial<SerieMensal>;
  const numero = (entrada: unknown) => (Number.isFinite(Number(entrada)) ? Number(entrada) : 0);
  return {
    meses: Math.max(1, numero(valor.meses)),
    inicio: typeof valor.inicio === 'string' ? valor.inicio : `${new Date().getFullYear()}-01-01`,
    volume: (valor.volume ?? []).map((mes) => ({
      mes: String(mes.mes),
      ocorrencias: numero(mes.ocorrencias),
      resolvidas: numero(mes.resolvidas),
      pendentes: numero(mes.pendentes),
      escalonadas: numero(mes.escalonadas),
      vistorias: numero(mes.vistorias),
      autos: numero(mes.autos),
      os: numero(mes.os),
    })),
    status: (valor.status ?? []).map((item) => ({
      mes: String(item.mes),
      resolvidas: numero(item.resolvidas),
      pendentes: numero(item.pendentes),
      escalonadas: numero(item.escalonadas),
    })),
    fiscais: (valor.fiscais ?? []).map((fiscal) => ({
      mes: String(fiscal.mes),
      nome: String(fiscal.nome ?? 'Sem nome'),
      registros: numero(fiscal.registros),
      resolvidas: numero(fiscal.resolvidas),
      vistorias: numero(fiscal.vistorias),
      autos: numero(fiscal.autos),
      valor: numero(fiscal.valor),
    })),
    fiscais_sem_registro: (valor.fiscais_sem_registro ?? []).map((fiscal) => ({
      nome: String(fiscal.nome ?? 'Sem nome'),
      criado_em: String(fiscal.criado_em ?? ''),
    })),
  };
}
