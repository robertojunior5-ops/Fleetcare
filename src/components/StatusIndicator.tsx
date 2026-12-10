import { AlertTriangle, Check, Minus, XCircle } from 'lucide-react';
import { HealthState, VehicleStatus } from '../types/fleet';

export function PreventiveStatusLabel({
  state,
  remainingKm,
}: {
  state: HealthState;
  remainingKm: number;
}) {
  if (state === 'na') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Não aplicável</span>
      </span>
    );
  }

  if (state === 'vencido') {
    const overdue = Math.abs(remainingKm);
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Vencido ({new Intl.NumberFormat('pt-BR').format(overdue)} km)</span>
      </span>
    );
  }

  if (state === 'atencao') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Atenção ({new Intl.NumberFormat('pt-BR').format(remainingKm)} km)</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Em dia ({new Intl.NumberFormat('pt-BR').format(remainingKm)} km)</span>
    </span>
  );
}

export function VehicleStatusLabel({ status }: { status: VehicleStatus }) {
  if (status === 'operacional') {
    return (
      <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <span className="w-2 h-2 rounded-xs bg-emerald-600 dark:bg-emerald-500 shrink-0" aria-hidden="true" />
        <span>Operacional</span>
      </span>
    );
  }
  if (status === 'manutencao') {
    return (
      <span className="inline-flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
        <span className="w-2 h-2 rounded-xs bg-amber-500 shrink-0" aria-hidden="true" />
        <span>Em manutenção</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
      <span className="w-2 h-2 rounded-xs bg-slate-400 dark:bg-slate-500 shrink-0" aria-hidden="true" />
      <span>Inativo</span>
    </span>
  );
}

export function StockStatusLabel({ state }: { state: 'adequado' | 'baixo' | 'esgotado' }) {
  if (state === 'esgotado') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Esgotado</span>
      </span>
    );
  }
  if (state === 'baixo') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Estoque baixo</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Adequado</span>
    </span>
  );
}
