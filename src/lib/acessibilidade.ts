export type TamanhoTexto = 'normal' | 'grande';
export type PreferenciasAcessibilidade = {
  tamanhoTexto: TamanhoTexto;
  altoContraste: boolean;
};

export const CHAVE_ACESSIBILIDADE = 'sifau:acessibilidade';
const PADRAO: PreferenciasAcessibilidade = { tamanhoTexto: 'normal', altoContraste: false };
type StorageSeguro = Pick<Storage, 'getItem'>;

export function lerPreferenciasAcessibilidade(storage?: StorageSeguro): PreferenciasAcessibilidade {
  try {
    const valor: unknown = JSON.parse(storage?.getItem(CHAVE_ACESSIBILIDADE) ?? 'null');
    if (typeof valor !== 'object' || valor === null) return { ...PADRAO };
    const preferencia = valor as Partial<PreferenciasAcessibilidade>;
    return {
      tamanhoTexto: preferencia.tamanhoTexto === 'grande' ? 'grande' : 'normal',
      altoContraste: preferencia.altoContraste === true,
    };
  } catch {
    return { ...PADRAO };
  }
}

export function aplicarPreferenciasAcessibilidade(preferencias: PreferenciasAcessibilidade): void {
  document.documentElement.dataset.tamanhoTexto = preferencias.tamanhoTexto;
  document.documentElement.dataset.altoContraste = preferencias.altoContraste ? 'sim' : 'nao';
}

export function inicializarAcessibilidade(): PreferenciasAcessibilidade {
  let storage: StorageSeguro | undefined;
  try { storage = window.localStorage; } catch { /* Preferências ainda funcionam durante a sessão. */ }
  const preferencias = lerPreferenciasAcessibilidade(storage);
  aplicarPreferenciasAcessibilidade(preferencias);
  return preferencias;
}

export function salvarPreferenciasAcessibilidade(preferencias: PreferenciasAcessibilidade): void {
  aplicarPreferenciasAcessibilidade(preferencias);
  try { window.localStorage.setItem(CHAVE_ACESSIBILIDADE, JSON.stringify(preferencias)); }
  catch { /* A preferência segue aplicada até encerrar a sessão. */ }
  window.dispatchEvent(new Event('sifau:acessibilidade-alterada'));
}
