import { BarChart3, LayoutDashboard, Menu, Settings, Truck, Users } from 'lucide-react';
import { NavSection } from '../types/fleet';
interface Props { activeSection: NavSection; allowedSections: Record<NavSection, boolean>; onSelectSection: (s: NavSection) => void; onOpenMenu: () => void; alertCount: number; }
const ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id:'dashboard', label:'Início', icon:LayoutDashboard },
  { id:'fleet', label:'Frota', icon:Truck },
  { id:'drivers', label:'Motoristas', icon:Users },
  { id:'reports', label:'Relatórios', icon:BarChart3 },
  { id:'settings', label:'Ajustes', icon:Settings },
];
export function BottomNav({ activeSection, allowedSections, onSelectSection, onOpenMenu, alertCount }: Props) {
  const items = ITEMS.filter(i=>allowedSections[i.id]);
  return (
    <nav aria-label="Navegação móvel" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]">
      <div className="grid" style={{gridTemplateColumns:`repeat(${items.length+1},minmax(0,1fr))`}}>
        {items.map(item=>{ const Icon=item.icon; const active=activeSection===item.id; return (
          <button key={item.id} type="button" onClick={()=>onSelectSection(item.id)} className={`relative min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${active?'text-blue-600 dark:text-blue-400':'text-slate-500 dark:text-slate-400'}`}>
            <Icon className="w-5 h-5" aria-hidden="true" /><span className="truncate max-w-full px-1">{item.label}</span>
            {item.id==='dashboard'&&alertCount>0&&<span className="absolute top-1 right-2 text-[10px] font-bold text-amber-500">{alertCount}</span>}
          </button>);})}
        <button type="button" onClick={onOpenMenu} className="min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <Menu className="w-5 h-5" aria-hidden="true" /><span>Mais</span>
        </button>
      </div>
    </nav>
  );
}
