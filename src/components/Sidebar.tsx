import {
  BarChart3,
  FileWarning,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { NavSection, ROLE_LABELS, SystemUser } from '../types/fleet';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  allowedSections: Record<NavSection, boolean>;
  currentUser: SystemUser;
  alertCount: number;
  lowStockCount: number;
  pendingFinesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'fleet', label: 'Frota', icon: Truck },
  { id: 'drivers', label: 'Motoristas', icon: Users },
  { id: 'maintenance', label: 'Manutenções', icon: Wrench },
  { id: 'inventory', label: 'Estoque de Peças', icon: Package },
  { id: 'fines', label: 'Multas', icon: FileWarning },
  { id: 'reports', label: 'Relatórios', icon: BarChart3 },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  allowedSections,
  currentUser,
  alertCount,
  lowStockCount,
  pendingFinesCount,
  mobileOpen,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  const visibleItems = NAV_ITEMS.filter((item) => allowedSections[item.id]);

  const handleSelect = (id: NavSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-slate-900 dark:bg-slate-950 text-slate-100 select-none">
      {/* Brand Wordmark */}
      <div className="flex items-center justify-between h-16 px-6 border-b border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (visibleItems[0]) handleSelect(visibleItems[0].id);
          }}
          className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            FleetCare
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 -mr-2 text-slate-400 hover:text-white rounded-md"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Navegação principal">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const badge =
            item.id === 'dashboard' && alertCount > 0
              ? alertCount
              : item.id === 'inventory' && lowStockCount > 0
                ? lowStockCount
                : item.id === 'fines' && pendingFinesCount > 0
                  ? pendingFinesCount
                  : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isActive
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-400' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {badge !== null && (
                <span className="font-mono tabular-nums text-xs font-semibold text-amber-400">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer User & Logout */}
      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-200 truncate">
            {currentUser.name}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {ROLE_LABELS[currentUser.role]} ·{' '}
            <span className="font-mono">{currentUser.username}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Sair do sistema</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-slate-950">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10 shadow-xl">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
