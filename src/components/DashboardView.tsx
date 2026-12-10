import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  Moon,
  Package,
  Receipt,
  ShieldAlert,
  Sun,
  TrendingDown,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import {
  Driver,
  InventoryPart,
  MaintenanceCategory,
  MaintenanceRecord,
  NavSection,
  PreventiveCheck,
  TrafficFine,
  Vehicle,
} from '../types/fleet';
import {
  formatBRL,
  formatDateBR,
  formatKm,
  getPartStockState,
  getVehiclePreventiveChecks,
  MONTHS_FULL_PT,
  MONTHS_PT,
} from '../utils/formatters';
import { PreventiveStatusLabel, StockStatusLabel } from './StatusIndicator';

interface DashboardViewProps {
  vehicles: Vehicle[];
  drivers: Driver[];
  records: MaintenanceRecord[];
  parts: InventoryPart[];
  fines: TrafficFine[];
  theme: 'light' | 'dark';
  allowedSections: Record<NavSection, boolean>;
  canEdit: boolean;
  onToggleTheme: (nextTheme: 'light' | 'dark') => void;
  onQuickMaintenance: (vehicleId: string, category: MaintenanceCategory) => void;
  onUpdateOdometer: (vehicle: Vehicle) => void;
  onNavigate: (section: NavSection) => void;
}

type MatrixFilter = 'todos' | 'alertas' | 'vencidos' | 'em_dia';
type AttentionTab = 'manutencoes' | 'estoque' | 'multas';

export function DashboardView({
  vehicles,
  drivers,
  records,
  parts,
  fines,
  theme,
  allowedSections,
  canEdit,
  onToggleTheme,
  onQuickMaintenance,
  onUpdateOdometer,
  onNavigate,
}: DashboardViewProps) {
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilter>('todos');
  const [attentionTab, setAttentionTab] = useState<AttentionTab>('manutencoes');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const currentYear = '2026';
  const currentMonth = '11';
  const currentYearMonth = `${currentYear}-${currentMonth}`;
  const prevYearMonth = `${currentYear}-10`;

  const stats = useMemo(() => {
    const activeVehicles = vehicles.filter((v) => v.status !== 'inativo');
    const checksPerVehicle = activeVehicles.map((v) => ({
      vehicle: v,
      checks: getVehiclePreventiveChecks(v),
    }));

    let overdueCount = 0;
    let warningCount = 0;
    let onTrackCount = 0;
    const urgentItems: {
      vehicle: Vehicle;
      check: PreventiveCheck;
    }[] = [];

    checksPerVehicle.forEach(({ vehicle, checks }) => {
      checks.forEach((c) => {
        if (c.state === 'vencido') {
          overdueCount += 1;
          urgentItems.push({ vehicle, check: c });
        } else if (c.state === 'atencao') {
          warningCount += 1;
          urgentItems.push({ vehicle, check: c });
        } else if (c.state === 'em_dia') {
          onTrackCount += 1;
        }
      });
    });

    urgentItems.sort((a, b) => a.check.remainingKm - b.check.remainingKm);

    const totalApplicableChecks = overdueCount + warningCount + onTrackCount;
    const compliancePct =
      totalApplicableChecks > 0 ? Math.round((onTrackCount / totalApplicableChecks) * 100) : 100;

    const monthSpend = records
      .filter((r) => r.date.startsWith(currentYearMonth))
      .reduce((acc, r) => acc + r.totalCost, 0);

    const prevMonthSpend = records
      .filter((r) => r.date.startsWith(prevYearMonth))
      .reduce((acc, r) => acc + r.totalCost, 0);

    const monthDeltaPct =
      prevMonthSpend > 0 ? Math.round(((monthSpend - prevMonthSpend) / prevMonthSpend) * 100) : 0;

    const yearRecords = records.filter((r) => r.date.startsWith(`${currentYear}-`));
    const yearSpend = yearRecords.reduce((acc, r) => acc + r.totalCost, 0);
    const preventiveSpend = yearRecords
      .filter((r) => r.type === 'Preventiva')
      .reduce((acc, r) => acc + r.totalCost, 0);
    const correctiveSpend = yearSpend - preventiveSpend;

    const inventoryValue = parts.reduce((acc, p) => acc + p.quantity * p.unitCost, 0);
    const lowStockParts = parts
      .filter((p) => getPartStockState(p) !== 'adequado')
      .sort((a, b) => a.quantity - a.minQuantity - (b.quantity - b.minQuantity));
    const outOfStockCount = parts.filter((p) => getPartStockState(p) === 'esgotado').length;

    const pendingFines = fines
      .filter((f) => f.status !== 'paga')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const pendingFinesAmount = pendingFines
      .filter((f) => f.status === 'pendente')
      .reduce((acc, f) => acc + f.amount, 0);
    const totalPendingCount = pendingFines.filter((f) => f.status === 'pendente').length;

    const activeDrivers = drivers.filter((d) => d.status === 'ativo').length;
    const docsCompleteDrivers = drivers.filter((d) => Boolean(d.cnhPhotoUrl && d.photoUrl)).length;

    const operationalCount = vehicles.filter((v) => v.status === 'operacional').length;
    const inMaintenanceCount = vehicles.filter((v) => v.status === 'manutencao').length;
    const availabilityPct =
      vehicles.length > 0 ? Math.round((operationalCount / vehicles.length) * 100) : 0;

    return {
      operationalCount,
      inMaintenanceCount,
      inactiveCount: vehicles.length - operationalCount - inMaintenanceCount,
      totalVehicles: vehicles.length,
      availabilityPct,
      overdueCount,
      warningCount,
      onTrackCount,
      compliancePct,
      urgentItems,
      monthSpend,
      prevMonthSpend,
      monthDeltaPct,
      yearSpend,
      preventiveSpend,
      correctiveSpend,
      inventoryValue,
      lowStockParts,
      outOfStockCount,
      pendingFines,
      pendingFinesAmount,
      totalPendingCount,
      activeDrivers,
      totalDrivers: drivers.length,
      docsCompleteDrivers,
    };
  }, [vehicles, drivers, records, parts, fines, currentYear, currentYearMonth, prevYearMonth]);

  // Last 6 months spend breakdown (Jun–Nov 2026)
  const sixMonthSeries = useMemo(() => {
    const targetMonths = [5, 6, 7, 8, 9, 10];
    const series = targetMonths.map((monthIdx) => {
      const ym = `${currentYear}-${String(monthIdx + 1).padStart(2, '0')}`;
      const monthRecs = records.filter((r) => r.date.startsWith(ym));
      const preventive = monthRecs
        .filter((r) => r.type === 'Preventiva')
        .reduce((acc, r) => acc + r.totalCost, 0);
      const corrective = monthRecs
        .filter((r) => r.type === 'Corretiva')
        .reduce((acc, r) => acc + r.totalCost, 0);
      return {
        monthIdx,
        label: MONTHS_PT[monthIdx],
        fullLabel: MONTHS_FULL_PT[monthIdx],
        preventive,
        corrective,
        total: preventive + corrective,
        count: monthRecs.length,
      };
    });
    const maxTotal = Math.max(500, ...series.map((s) => s.total));
    return { series, maxTotal };
  }, [records, currentYear]);

  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);
  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const driverFinePoints = useMemo(() => {
    const map = new Map<string, { count: number; points: number; pendingAmount: number }>();
    fines.forEach((f) => {
      const cur = map.get(f.driverId) ?? { count: 0, points: 0, pendingAmount: 0 };
      cur.count += 1;
      cur.points += f.points;
      if (f.status === 'pendente') cur.pendingAmount += f.amount;
      map.set(f.driverId, cur);
    });
    return drivers
      .map((d) => ({
        driver: d,
        ...(map.get(d.id) ?? { count: 0, points: 0, pendingAmount: 0 }),
      }))
      .sort((a, b) => b.points - a.points || b.count - a.count)
      .slice(0, 4);
  }, [drivers, fines]);

  const matrixRows = useMemo(() => {
    return vehicles
      .filter((v) => v.status !== 'inativo')
      .map((vehicle) => {
        const checks = getVehiclePreventiveChecks(vehicle);
        const hasOverdue = checks.some((c) => c.state === 'vencido');
        const hasWarning = checks.some((c) => c.state === 'atencao');
        return { vehicle, checks, hasOverdue, hasWarning };
      })
      .filter((row) => {
        if (matrixFilter === 'vencidos') return row.hasOverdue;
        if (matrixFilter === 'alertas') return row.hasOverdue || row.hasWarning;
        if (matrixFilter === 'em_dia') return !row.hasOverdue && !row.hasWarning;
        return true;
      });
  }, [vehicles, matrixFilter]);

  const recentRecords = useMemo(() => {
    return [...records]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5);
  }, [records]);

  const renderCheckCell = (vehicle: Vehicle, check: PreventiveCheck) => {
    if (check.state === 'na') {
      return (
        <div className="text-xs text-slate-400 dark:text-slate-500 py-1">
          Não aplicável ({vehicle.fuelType})
        </div>
      );
    }

    const barColor =
      check.state === 'vencido'
        ? 'bg-red-600 dark:bg-red-500'
        : check.state === 'atencao'
          ? 'bg-amber-500'
          : 'bg-emerald-600 dark:bg-emerald-500';

    return (
      <div className="space-y-1.5 min-w-[165px]">
        <div className="flex items-center justify-between gap-2">
          <PreventiveStatusLabel state={check.state} remainingKm={check.remainingKm} />
        </div>
        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden">
          <div
            className={`h-full ${barColor} transition-all duration-200`}
            style={{ width: `${Math.max(4, check.progressPct)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span>Próx: {formatKm(check.dueKm)}</span>
          {canEdit && (check.state === 'vencido' || check.state === 'atencao') && (
            <button
              type="button"
              onClick={() => onQuickMaintenance(vehicle.id, check.category)}
              className="font-sans font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline whitespace-nowrap"
            >
              Registrar
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Executive Welcome, Theme Switch & Quick Navigation Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Resumo Operacional da Frota
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Consolidado de disponibilidade, preventivas, estoque, multas e custos em Novembro de
            2026
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Light / Dark Mode Switch */}
          <div
            role="group"
            aria-label="Aparência do sistema"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onToggleTheme('light')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              <span>Modo Claro</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                theme === 'dark'
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
              <span>Modo Escuro</span>
            </button>
          </div>

          {allowedSections.fleet && (
            <button
              type="button"
              onClick={() => onNavigate('fleet')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Car className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Frota</span>
            </button>
          )}
          {allowedSections.drivers && (
            <button
              type="button"
              onClick={() => onNavigate('drivers')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Motoristas</span>
            </button>
          )}
          {allowedSections.inventory && (
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Package
                className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <span>Estoque</span>
            </button>
          )}
          {allowedSections.fines && (
            <button
              type="button"
              onClick={() => onNavigate('fines')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert
                className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <span>Multas</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <section
        aria-label="Indicadores principais"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {/* Card 1: Fleet Availability */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Disponibilidade da Frota
            </span>
            {allowedSections.fleet && (
              <button
                type="button"
                onClick={() => onNavigate('fleet')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Ver frota
              </button>
            )}
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {stats.operationalCount}/{stats.totalVehicles}
            </div>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
              {stats.availabilityPct}% operacionais
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden">
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500"
                style={{ width: `${stats.availabilityPct}%` }}
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {stats.inMaintenanceCount} em manutenção · {stats.inactiveCount} inativo
            </div>
          </div>
        </div>

        {/* Card 2: Preventive Health */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Conformidade Preventiva
            </span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 font-mono tabular-nums">
              {stats.compliancePct}% em dia
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {stats.overdueCount + stats.warningCount} alertas
            </div>
            <span className="text-xs font-semibold text-red-700 dark:text-red-400 font-mono tabular-nums">
              {stats.overdueCount} vencidos
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden flex">
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500"
                style={{ width: `${stats.compliancePct}%` }}
              />
              <div
                className="h-full bg-amber-500"
                style={{
                  width: `${
                    stats.onTrackCount + stats.warningCount + stats.overdueCount > 0
                      ? Math.round(
                          (stats.warningCount /
                            (stats.onTrackCount + stats.warningCount + stats.overdueCount)) *
                            100
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {stats.warningCount} próximos do limite · {stats.onTrackCount} ciclos regulares
            </div>
          </div>
        </div>

        {/* Card 3: Monthly Cost */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Custo em Novembro/2026
            </span>
            {allowedSections.reports && (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Relatórios
              </button>
            )}
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {formatBRL(stats.monthSpend)}
            </div>
            <span
              className={`inline-flex items-center gap-1 text-xs font-semibold font-mono tabular-nums ${
                stats.monthDeltaPct > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {stats.monthDeltaPct > 0 ? (
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {stats.monthDeltaPct > 0 ? '+' : ''}
                {stats.monthDeltaPct}% vs out
              </span>
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden flex">
              <div
                className="h-full bg-slate-900 dark:bg-blue-500"
                style={{
                  width: `${
                    stats.yearSpend > 0
                      ? Math.round((stats.preventiveSpend / stats.yearSpend) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Acumulado 2026: {formatBRL(stats.yearSpend)}
            </div>
          </div>
        </div>

        {/* Card 4: Stock & Pending Fines */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Estoque & Multas em Aberto
            </span>
            {allowedSections.inventory && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Almoxarifado
              </button>
            )}
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <div className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {formatBRL(stats.inventoryValue)}
            </div>
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
              {stats.lowStockParts.length} SKUs críticos
            </span>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Multas pendentes ({stats.totalPendingCount})
            </span>
            {allowedSections.fines ? (
              <button
                type="button"
                onClick={() => onNavigate('fines')}
                className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400"
              >
                {formatBRL(stats.pendingFinesAmount)}
              </button>
            ) : (
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatBRL(stats.pendingFinesAmount)}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Middle Analytics & Immediate Attention Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: 6-Month Cost Evolution Chart */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Tendência de Custos (Últimos 6 Meses)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Distribuição mensal entre manutenções preventivas e corretivas
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 dark:bg-slate-200" aria-hidden="true" />
                <span>Preventiva</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-500" aria-hidden="true" />
                <span>Corretiva</span>
              </span>
            </div>
          </div>

          <div className="relative pt-4">
            <div className="grid grid-cols-6 gap-3 sm:gap-5 items-end h-44 border-b border-slate-200 dark:border-slate-800">
              {sixMonthSeries.series.map((item, idx) => {
                const heightPct = Math.round((item.total / sixMonthSeries.maxTotal) * 100);
                const prevShare = item.total > 0 ? (item.preventive / item.total) * 100 : 0;
                const corrShare = item.total > 0 ? (item.corrective / item.total) * 100 : 0;
                return (
                  <div
                    key={item.label}
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="relative flex flex-col items-center justify-end h-full group cursor-pointer"
                  >
                    {hoveredMonthIdx === idx && (
                      <div className="absolute -top-2 -translate-y-full z-20 bg-slate-900 dark:bg-slate-800 text-white border border-slate-800 dark:border-slate-700 rounded-lg px-3 py-2 text-[11px] shadow-lg whitespace-nowrap pointer-events-none">
                        <div className="font-semibold mb-1">
                          {item.fullLabel} {currentYear} ({item.count} OS)
                        </div>
                        <div className="font-mono tabular-nums space-y-0.5">
                          <div>Preventiva: {formatBRL(item.preventive)}</div>
                          <div>Corretiva: {formatBRL(item.corrective)}</div>
                          <div className="border-t border-slate-700 pt-0.5 font-semibold">
                            Total: {formatBRL(item.total)}
                          </div>
                        </div>
                      </div>
                    )}
                    <div
                      className={`w-full max-w-[44px] flex flex-col justify-end rounded-t-sm overflow-hidden transition-opacity ${
                        hoveredMonthIdx !== null && hoveredMonthIdx !== idx
                          ? 'opacity-60'
                          : 'opacity-100'
                      }`}
                      style={{ height: `${Math.max(item.total > 0 ? 5 : 0, heightPct)}%` }}
                    >
                      <div className="w-full bg-blue-500" style={{ height: `${corrShare}%` }} />
                      <div
                        className="w-full bg-slate-900 dark:bg-slate-200"
                        style={{ height: `${prevShare}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-6 gap-3 sm:gap-5 pt-2.5 text-center">
              {sixMonthSeries.series.map((item) => (
                <div key={item.label} className="space-y-0.5">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {item.label}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {item.total > 0 ? formatBRL(item.total) : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-5 font-mono tabular-nums">
              <span className="text-slate-600 dark:text-slate-400">
                Preventivas 2026:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatBRL(stats.preventiveSpend)}
                </strong>
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                Corretivas 2026:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {formatBRL(stats.correctiveSpend)}
                </strong>
              </span>
            </div>
            {allowedSections.reports && (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                <span>Abrir análise completa</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>

        {/* Right: Tabbed Attention Hub */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Central de Prioridades
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {stats.urgentItems.length + stats.lowStockParts.length + stats.pendingFines.length}{' '}
                itens
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  {
                    id: 'manutencoes',
                    label: `Preventivas (${stats.urgentItems.length})`,
                  },
                  {
                    id: 'estoque',
                    label: `Estoque (${stats.lowStockParts.length})`,
                  },
                  {
                    id: 'multas',
                    label: `Multas (${stats.pendingFines.length})`,
                  },
                ] as { id: AttentionTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAttentionTab(tab.id)}
                  className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                    attentionTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
            {attentionTab === 'manutencoes' &&
              (stats.urgentItems.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Toda a frota está com as manutenções preventivas em dia.</span>
                </div>
              ) : (
                stats.urgentItems.slice(0, 5).map(({ vehicle, check }) => (
                  <div
                    key={`${vehicle.id}-${check.key}`}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <span className="font-mono">{vehicle.plate}</span>
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="truncate">{check.label}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                        <PreventiveStatusLabel
                          state={check.state}
                          remainingKm={check.remainingKm}
                        />
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatKm(vehicle.currentKm)}
                        </span>
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onQuickMaintenance(vehicle.id, check.category)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Executar</span>
                      </button>
                    )}
                  </div>
                ))
              ))}

            {attentionTab === 'estoque' &&
              (stats.lowStockParts.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Nenhum item abaixo do estoque mínimo.</span>
                </div>
              ) : (
                stats.lowStockParts.slice(0, 5).map((part) => (
                  <div
                    key={part.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {part.name}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <StockStatusLabel state={getPartStockState(part)} />
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          Saldo: {part.quantity}/{part.minQuantity} {part.unit}
                        </span>
                      </div>
                    </div>
                    {allowedSections.inventory && (
                      <button
                        type="button"
                        onClick={() => onNavigate('inventory')}
                        className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Repor
                      </button>
                    )}
                  </div>
                ))
              ))}

            {attentionTab === 'multas' &&
              (stats.pendingFines.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Nenhuma multa pendente ou em recurso.</span>
                </div>
              ) : (
                stats.pendingFines.slice(0, 5).map((fine) => {
                  const driver = driverMap.get(fine.driverId);
                  const vehicle = vehicleMap.get(fine.vehicleId);
                  return (
                    <div
                      key={fine.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          <span className="font-mono">{vehicle?.plate ?? fine.vehicleId}</span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="truncate">{driver?.name ?? 'Motorista'}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span
                            className={`font-semibold ${
                              fine.status === 'pendente'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {fine.status === 'pendente' ? 'Pendente' : 'Em recurso'}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            Venc: {formatDateBR(fine.dueDate)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatBRL(fine.amount)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {fine.points} pts
                        </div>
                      </div>
                    </div>
                  );
                })
              ))}
          </div>

          <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {attentionTab === 'manutencoes' && 'Ordenado pela menor km restante'}
              {attentionTab === 'estoque' && `${stats.outOfStockCount} esgotados no momento`}
              {attentionTab === 'multas' && 'Ordenado pelo próximo vencimento'}
            </span>
            {((attentionTab === 'manutencoes' && allowedSections.maintenance) ||
              (attentionTab === 'estoque' && allowedSections.inventory) ||
              (attentionTab === 'multas' && allowedSections.fines)) && (
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    attentionTab === 'manutencoes'
                      ? 'maintenance'
                      : attentionTab === 'estoque'
                        ? 'inventory'
                        : 'fines'
                  )
                }
                className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Ver todos
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Preventive Maintenance Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Monitoramento Preventivo por Quilometragem
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Controle de troca de óleo, velas de ignição, correia dentada e freios da frota ativa
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'alertas', label: 'Com Alertas' },
                { id: 'vencidos', label: 'Vencidos' },
                { id: 'em_dia', label: 'Em Dia' },
              ] as { id: MatrixFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMatrixFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  matrixFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-6">Veículo / Odômetro</th>
                <th className="py-3 px-4">Troca de Óleo</th>
                <th className="py-3 px-4">Velas de Ignição</th>
                <th className="py-3 px-4">Correia Dentada</th>
                <th className="py-3 px-6">Freios</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {matrixRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 px-6 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Nenhum veículo encontrado para o filtro selecionado.
                  </td>
                </tr>
              ) : (
                matrixRows.map(({ vehicle, checks }) => {
                  const oil = checks.find((c) => c.key === 'oil')!;
                  const spark = checks.find((c) => c.key === 'sparkPlug')!;
                  const belt = checks.find((c) => c.key === 'timingBelt')!;
                  const brake = checks.find((c) => c.key === 'brake')!;

                  return (
                    <tr
                      key={vehicle.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-4 px-6 align-top">
                        <div className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          <span className="font-mono">{vehicle.plate}</span>
                          <span className="text-slate-400 dark:text-slate-600 font-normal mx-1.5">
                            ·
                          </span>
                          <span>
                            {vehicle.brand} {vehicle.model}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                          {vehicle.driver || 'Sem motorista'}
                          {vehicle.subFleet ? ` · ${vehicle.subFleet}` : ''}
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                            {formatKm(vehicle.currentKm)}
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onUpdateOdometer(vehicle)}
                              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium whitespace-nowrap"
                            >
                              <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Atualizar km</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-4 align-top">{renderCheckCell(vehicle, oil)}</td>
                      <td className="py-4 px-4 align-top">{renderCheckCell(vehicle, spark)}</td>
                      <td className="py-4 px-4 align-top">{renderCheckCell(vehicle, belt)}</td>
                      <td className="py-4 px-6 align-top">{renderCheckCell(vehicle, brake)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Split: Recent Service Orders & Drivers Compliance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Maintenance Activity */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Últimas Ordens Executadas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Histórico recente de serviços e peças aplicadas
              </p>
            </div>
            {allowedSections.maintenance && (
              <button
                type="button"
                onClick={() => onNavigate('maintenance')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                <span>Ver todas</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
            {recentRecords.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma ordem de serviço registrada.
              </div>
            ) : (
              recentRecords.map((rec) => {
                const v = vehicleMap.get(rec.vehicleId);
                return (
                  <div
                    key={rec.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                        <span className="font-mono font-semibold">{v?.plate ?? rec.vehicleId}</span>
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="truncate">{rec.category}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        <span>{formatDateBR(rec.date)}</span>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">{formatKm(rec.odometerKm)}</span>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span>{rec.workshop}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
                        {formatBRL(rec.totalCost)}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          rec.type === 'Corretiva'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {rec.type}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Drivers & Fines Compliance Summary */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Motoristas & Pontuação CNH
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {stats.activeDrivers} de {stats.totalDrivers} ativos · {stats.docsCompleteDrivers}{' '}
                com CNH e foto anexadas
              </p>
            </div>
            {allowedSections.drivers && (
              <button
                type="button"
                onClick={() => onNavigate('drivers')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                <span>Motoristas</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
            {driverFinePoints.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhum motorista cadastrado.
              </div>
            ) : (
              driverFinePoints.map(({ driver, count, points, pendingAmount }) => (
                <div
                  key={driver.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {driver.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">CNH Cat. {driver.cnhCategory}</span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        {driver.cnhPhotoUrl && driver.photoUrl ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <ClipboardCheck className="w-3 h-3" aria-hidden="true" />
                            <span>Doc. completa</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            <span>Foto pendente</span>
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div
                      className={`text-xs font-bold ${
                        points >= 15
                          ? 'text-red-700 dark:text-red-400'
                          : points > 0
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {points} pts ({count} {count === 1 ? 'multa' : 'multas'})
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pendingAmount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                          <Receipt className="w-3 h-3" aria-hidden="true" />
                          <span>{formatBRL(pendingAmount)} aberto</span>
                        </span>
                      ) : (
                        'Sem débitos'
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
