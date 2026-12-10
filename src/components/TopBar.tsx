import { Menu } from 'lucide-react';
import { NavSection } from '../types/fleet';

interface TopBarProps {
  activeSection: NavSection;
  onOpenMobileMenu: () => void;
}

const SECTION_BREADCRUMBS: Record<NavSection, string> = {
  dashboard: 'Visão Geral',
  fleet: 'Frota de Veículos',
  drivers: 'Motoristas da Empresa',
  maintenance: 'Histórico de Manutenções',
  inventory: 'Estoque de Peças',
  fines: 'Multas de Trânsito',
  reports: 'Relatórios de Custos',
  settings: 'Configurações',
};

export function TopBar({
  activeSection,
  onOpenMobileMenu,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      {/* Left: Mobile trigger + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          aria-label="Abrir menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
            Operação de Frota
          </span>
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-slate-900 dark:text-white truncate">
            {SECTION_BREADCRUMBS[activeSection]}
          </h1>
        </div>
      </div>
    </header>
  );
}
