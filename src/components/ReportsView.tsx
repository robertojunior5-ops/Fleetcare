import { useMemo, useState } from 'react';
import { FileDown, FileText, X } from 'lucide-react';
import { MaintenanceRecord, Vehicle } from '../types/fleet';
import {
  exportMaintenancePDF,
  formatBRL,
  formatDateBR,
  MONTHS_FULL_PT,
  MONTHS_PT,
} from '../utils/formatters';

interface ReportsViewProps {
  records: MaintenanceRecord[];
  vehicles: Vehicle[];
}

export function ReportsView({ records, vehicles }: ReportsViewProps) {
  const [periodMode, setPeriodMode] = useState<'anual' | 'mensal'>('anual');
  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [selectedMonth, setSelectedMonth] = useState<string>('11');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('todos');
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const years = useMemo(() => {
    const s = new Set<string>(['2026']);
    records.forEach((r) => s.add(r.date.slice(0, 4)));
    return Array.from(s).sort((a, b) => b.localeCompare(a));
  }, [records]);

  const vehicleMap = useMemo(
    () => new Map(vehicles.map((v) => [v.id, v])),
    [vehicles]
  );

  const yearRecords = useMemo(() => {
    return records.filter((r) => {
      if (!r.date.startsWith(selectedYear)) return false;
      if (selectedVehicleId !== 'todos' && r.vehicleId !== selectedVehicleId) return false;
      return true;
    });
  }, [records, selectedYear, selectedVehicleId]);

  const filteredRecords = useMemo(() => {
    if (periodMode === 'anual') return yearRecords;
    const prefix = `${selectedYear}-${selectedMonth}`;
    return yearRecords.filter((r) => r.date.startsWith(prefix));
  }, [yearRecords, periodMode, selectedYear, selectedMonth]);

  const totals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => {
        acc.parts += r.partsCost;
        acc.labor += r.laborCost;
        acc.total += r.totalCost;
        return acc;
      },
      { parts: 0, labor: 0, total: 0 }
    );
  }, [filteredRecords]);

  // Monthly breakdown for the selected year (12 bars)
  const monthlySeries = useMemo(() => {
    const data = MONTHS_PT.map((label, idx) => ({
      monthIndex: idx,
      label,
      fullLabel: MONTHS_FULL_PT[idx],
      parts: 0,
      labor: 0,
      total: 0,
      count: 0,
    }));

    yearRecords.forEach((r) => {
      const m = Number(r.date.slice(5, 7)) - 1;
      if (m >= 0 && m < 12) {
        data[m].parts += r.partsCost;
        data[m].labor += r.laborCost;
        data[m].total += r.totalCost;
        data[m].count += 1;
      }
    });

    const maxVal = Math.max(500, ...data.map((d) => d.total));
    return { data, maxVal };
  }, [yearRecords]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    filteredRecords.forEach((r) => {
      const cur = map.get(r.category) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += r.totalCost;
      map.set(r.category, cur);
    });
    return Array.from(map.entries())
      .map(([category, stats]) => ({
        category,
        ...stats,
        share: totals.total > 0 ? (stats.total / totals.total) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [filteredRecords, totals.total]);

  const vehicleBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; parts: number; labor: number; total: number }>();
    filteredRecords.forEach((r) => {
      const cur = map.get(r.vehicleId) ?? { count: 0, parts: 0, labor: 0, total: 0 };
      cur.count += 1;
      cur.parts += r.partsCost;
      cur.labor += r.laborCost;
      cur.total += r.totalCost;
      map.set(r.vehicleId, cur);
    });
    return Array.from(map.entries())
      .map(([vehicleId, stats]) => ({
        vehicleId,
        vehicle: vehicleMap.get(vehicleId),
        ...stats,
        share: totals.total > 0 ? (stats.total / totals.total) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [filteredRecords, vehicleMap, totals.total]);

  const periodLabel =
    periodMode === 'anual'
      ? `Ano ${selectedYear}`
      : `${MONTHS_FULL_PT[Number(selectedMonth) - 1]} de ${selectedYear}`;

  const activeFilterSummary = useMemo(() => {
    const scopeLabel =
      selectedVehicleId === 'todos'
        ? 'Toda a Frota'
        : (() => {
            const v = vehicleMap.get(selectedVehicleId);
            return v ? `${v.plate} — ${v.brand} ${v.model}` : selectedVehicleId;
          })();
    const modeLabel = periodMode === 'anual' ? 'Visão Anual' : 'Visão Mensal';
    return `${modeLabel} · ${periodLabel} · ${scopeLabel}`;
  }, [periodMode, periodLabel, selectedVehicleId, vehicleMap]);

  const sortedFilteredRecords = useMemo(() => {
    return [...filteredRecords].sort((a, b) => b.date.localeCompare(a.date));
  }, [filteredRecords]);

  const reportSlug = `${periodMode}_${selectedYear}${periodMode === 'mensal' ? `-${selectedMonth}` : ''}_${
    selectedVehicleId === 'todos' ? 'frota' : vehicleMap.get(selectedVehicleId)?.plate ?? selectedVehicleId
  }`;

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setPeriodMode('anual')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                periodMode === 'anual'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Visão Anual
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('mensal')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                periodMode === 'mensal'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Visão Mensal
            </button>
          </div>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
            aria-label="Selecionar ano"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                Ano {y}
              </option>
            ))}
          </select>

          {periodMode === 'mensal' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              aria-label="Selecionar mês"
            >
              {MONTHS_FULL_PT.map((name, idx) => {
                const val = String(idx + 1).padStart(2, '0');
                return (
                  <option key={val} value={val}>
                    {name}
                  </option>
                );
              })}
            </select>
          )}

          <select
            value={selectedVehicleId}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
            aria-label="Filtrar por veículo"
          >
            <option value="todos">Toda a Frota</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plate} — {v.brand} {v.model}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Relatório ({filteredRecords.length})</span>
          </button>
          <button
            type="button"
            disabled={filteredRecords.length === 0}
            onClick={() =>
              exportMaintenancePDF(filteredRecords, vehicles, activeFilterSummary, reportSlug)
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </div>

      {/* Period KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Custo Total ({periodLabel})</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatBRL(totals.total)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {filteredRecords.length} ordens de serviço contabilizadas
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Gasto com Peças & Insumos</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatBRL(totals.parts)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {totals.total > 0 ? `${Math.round((totals.parts / totals.total) * 100)}%` : '0%'} do custo total
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Gasto com Mão de Obra</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatBRL(totals.labor)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {totals.total > 0 ? `${Math.round((totals.labor / totals.total) * 100)}%` : '0%'} do custo total
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Ticket Médio por OS</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatBRL(filteredRecords.length > 0 ? totals.total / filteredRecords.length : 0)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Média ponderada no período
          </div>
        </div>
      </div>

      {/* Annual Stacked Bar Chart */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Evolução Mensal de Custos — {selectedYear}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Comparativo mensal entre peças/insumos e mão de obra
            </p>
          </div>
          <div className="flex items-center gap-5 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-slate-900 dark:bg-slate-200" aria-hidden="true" />
              <span>Peças & Insumos</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-blue-500" aria-hidden="true" />
              <span>Mão de Obra</span>
            </span>
          </div>
        </div>

        <div className="relative">
          <div className="grid grid-cols-12 gap-2 sm:gap-3 items-end h-56 pt-6 border-b border-slate-200 dark:border-slate-800">
            {monthlySeries.data.map((m, idx) => {
              const totalHeightPct = Math.round((m.total / monthlySeries.maxVal) * 100);
              const partsSharePct = m.total > 0 ? (m.parts / m.total) * 100 : 0;
              const laborSharePct = m.total > 0 ? (m.labor / m.total) * 100 : 0;
              const isSelectedMonth =
                periodMode === 'mensal' && Number(selectedMonth) - 1 === idx;

              return (
                <div
                  key={m.label}
                  className="relative flex flex-col items-center justify-end h-full group cursor-pointer"
                  onMouseEnter={() => setHoveredMonthIdx(idx)}
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                  onClick={() => {
                    setPeriodMode('mensal');
                    setSelectedMonth(String(idx + 1).padStart(2, '0'));
                  }}
                >
                  {/* Tooltip */}
                  {hoveredMonthIdx === idx && (
                    <div className="absolute -top-2 -translate-y-full z-20 bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-slate-700 text-white rounded-lg px-3 py-2 text-[11px] shadow-lg whitespace-nowrap pointer-events-none">
                      <div className="font-semibold mb-1">
                        {m.fullLabel} {selectedYear} ({m.count} OS)
                      </div>
                      <div className="font-mono tabular-nums space-y-0.5">
                        <div>Peças: {formatBRL(m.parts)}</div>
                        <div>Mão de obra: {formatBRL(m.labor)}</div>
                        <div className="border-t border-slate-700 pt-0.5 font-semibold">
                          Total: {formatBRL(m.total)}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Bar */}
                  <div
                    className={`w-full max-w-[38px] flex flex-col justify-end rounded-t-sm overflow-hidden transition-opacity ${
                      isSelectedMonth
                        ? 'ring-2 ring-blue-600 dark:ring-blue-400 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                        : hoveredMonthIdx !== null && hoveredMonthIdx !== idx
                          ? 'opacity-65'
                          : 'opacity-100'
                    }`}
                    style={{ height: `${Math.max(m.total > 0 ? 4 : 0, totalHeightPct)}%` }}
                  >
                    <div
                      className="w-full bg-blue-500"
                      style={{ height: `${laborSharePct}%` }}
                    />
                    <div
                      className="w-full bg-slate-900 dark:bg-slate-200"
                      style={{ height: `${partsSharePct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* X-axis Labels */}
          <div className="grid grid-cols-12 gap-2 sm:gap-3 pt-2 text-center">
            {monthlySeries.data.map((m, idx) => {
              const isSelectedMonth =
                periodMode === 'mensal' && Number(selectedMonth) - 1 === idx;
              return (
                <div key={m.label} className="space-y-0.5">
                  <div
                    className={`text-xs font-medium ${
                      isSelectedMonth ? 'text-blue-600 dark:text-blue-400 font-bold' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {m.label}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 hidden md:block">
                    {m.total > 0 ? `${Math.round(m.total)}` : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Analytical Breakdown Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cost by Category */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Custos por Categoria de Serviço
            </h2>
          </div>
          <div className="p-6 space-y-4">
            {categoryBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                Sem movimentações no período selecionado.
              </p>
            ) : (
              categoryBreakdown.map((item) => (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {item.category}{' '}
                      <span className="text-slate-400 dark:text-slate-500 font-normal">({item.count} OS)</span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatBRL(item.total)}{' '}
                      <span className="text-slate-400 dark:text-slate-500 font-normal">
                        ({item.share.toFixed(1)}%)
                      </span>
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden">
                    <div
                      className="h-full bg-slate-900 dark:bg-blue-500"
                      style={{ width: `${Math.max(2, item.share)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Cost by Vehicle */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ranking de Custos por Veículo
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                  <th className="py-3 px-6">Veículo</th>
                  <th className="py-3 px-3 text-right">OS</th>
                  <th className="py-3 px-3 text-right">Peças</th>
                  <th className="py-3 px-3 text-right">Mão de Obra</th>
                  <th className="py-3 px-6 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {vehicleBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-6 text-center text-slate-500 dark:text-slate-400">
                      Sem movimentações no período selecionado.
                    </td>
                  </tr>
                ) : (
                  vehicleBreakdown.map((item) => (
                    <tr key={item.vehicleId} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-6">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {item.vehicle?.plate ?? item.vehicleId}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {item.vehicle ? `${item.vehicle.brand} ${item.vehicle.model}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {item.count}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatBRL(item.parts)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {formatBRL(item.labor)}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatBRL(item.total)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Filtered Cost Report Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Relatório Consolidado de Custos
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Filtro aplicado:{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">{activeFilterSummary}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={filteredRecords.length === 0}
                  onClick={() =>
                    exportMaintenancePDF(filteredRecords, vehicles, activeFilterSummary, reportSlug)
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileDown className="w-4 h-4" aria-hidden="true" />
                  <span>Exportar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                  aria-label="Fechar relatório"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Summary Strip for Active Filter */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Custo Total ({periodLabel})</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatBRL(totals.total)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {filteredRecords.length === 1
                      ? '1 ordem de serviço'
                      : `${filteredRecords.length} ordens de serviço`}
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Peças & Insumos</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatBRL(totals.parts)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {totals.total > 0 ? `${Math.round((totals.parts / totals.total) * 100)}%` : '0%'} do total
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Mão de Obra</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatBRL(totals.labor)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {totals.total > 0 ? `${Math.round((totals.labor / totals.total) * 100)}%` : '0%'} do total
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Ticket Médio por OS</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatBRL(filteredRecords.length > 0 ? totals.total / filteredRecords.length : 0)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {categoryBreakdown.length} categoria{categoryBreakdown.length !== 1 ? 's' : ''} envolvida{categoryBreakdown.length !== 1 ? 's' : ''}
                  </div>
                </div>
              </div>

              {/* Category Summary Strip */}
              {categoryBreakdown.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-3">
                    Resumo por Categoria no Filtro
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {categoryBreakdown.map((item) => (
                      <div
                        key={item.category}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">{item.category}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.count} OS</div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{formatBRL(item.total)}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.share.toFixed(1)}%</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Itemized Service Orders Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-3">Veículo</th>
                        <th className="py-3 px-3">Categoria / Tipo</th>
                        <th className="py-3 px-3">Oficina</th>
                        <th className="py-3 px-3 text-right">Peças</th>
                        <th className="py-3 px-3 text-right">Mão de Obra</th>
                        <th className="py-3 px-4 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {sortedFilteredRecords.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                            Nenhuma ordem de serviço encontrada para os filtros ativos.
                          </td>
                        </tr>
                      ) : (
                        sortedFilteredRecords.map((rec) => {
                          const v = vehicleMap.get(rec.vehicleId);
                          return (
                            <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatDateBR(rec.date)}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {v?.plate ?? rec.vehicleId}
                                </div>
                                <div className="text-slate-500 dark:text-slate-400">
                                  {v ? `${v.brand} ${v.model}` : ''}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-medium text-slate-900 dark:text-slate-100">{rec.category}</div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">{rec.type}</div>
                              </td>
                              <td className="py-3 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {rec.workshop || 'Oficina interna'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatBRL(rec.partsCost)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatBRL(rec.laborCost)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatBRL(rec.totalCost)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
