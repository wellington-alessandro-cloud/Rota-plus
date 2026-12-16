export type Tab = 'inicio' | 'ler' | 'organizacao' | 'navegacao' | 'historico' | 'perfil';

export interface ScreenProps {
  go: (tab: Tab) => void;
}
