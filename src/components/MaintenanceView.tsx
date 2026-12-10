import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, Trash2 } from 'lucide-react';
import {
  MaintenanceCategory,
  MaintenanceRecord,
  MaintenanceType,
  Vehicle,
} from '../types/fleet';
import { formatBRL, formatDateBR, formatKm, MONTHS_FULL_PT } from '../utils/formatters';

interface MaintenanceViewProps {
  records: MaintenanceRecord[];
  vehicles: Vehicle[];
  canEdit?: boolean;
  canDelete?: boolean;
  onNewMaintenance: () => void;
  onDeleteRecord: (recordId: string) => void;
}

const CATEGORIES: MaintenanceCategory[] = [
  'Troca de Óleo',
  'Velas de Ignição',
  'Correia Dentada',
  'Freios',
  'Filtros',
  'Pneus',
  'Elétrica',
  'Revisão Geral',
  'Corretiva',
];

export function MaintenanceView({
  records,
  vehicles,
  canEdit = true,
  canDelete = true,
  onNewMaintenance,
  onDeleteRecord,
}: MaintenanceViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('todas');
  const [typeFilter, setTypeFilter] = useState<'todos' | MaintenanceType>('todos');
  const [monthFilter, setMonthFilter] = useState<string>('todos');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const vehicleMap = useMemo(
    () => new Map(vehicles.map((v) => [v.id, v])),
    [vehicles]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => set.add(r.date.slice(0, 7)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...records]
      .filter((r) => {
        if (categoryFilter !== 'todas' && r.category !== categoryFilter) return false;
        if (typeFilter !== 'todos' && r.type !== typeFilter) return false;
        if (monthFilter !== 'todos' && !r.date.startsWith(monthFilter)) return false;
        if (!q) return true;
        const v = vehicleMap.get(r.vehicleId);
        return (
          (v && v.plate.toLowerCase().includes(q)) ||
          (v && `${v.brand} ${v.model}`.toLowerCase().includes(q)) ||
          r.workshop.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [records, search, categoryFilter, typeFilter, monthFilter, vehicleMap]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => {
        acc.parts += r.partsCost;
        acc.labor += r.laborCost;
        acc.total += r.totalCost;
        return acc;
      },
      { parts: 0, labor: 0, total: 0 }
    );
  }, [filtered]);

  const formatYearMonth = (ym: string) => {
    const [y, m] = ym.split('-');
    const monthName = MONTHS_FULL_PT[Number(m) - 1] ?? m;
    return `${monthName} ${y}`;
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 flex-wrap">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar placa, oficina ou serviço..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 dark:focus:border-blue-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              aria-label="Filtrar por categoria"
            >
              <option value="todas">Todas as categorias</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              aria-label="Filtrar por mês"
            >
              <option value="todos">Todos os meses</option>
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatYearMonth(ym)}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
              {(['todos', 'Preventiva', 'Corretiva'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === t
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {t === 'todos' ? 'Todos os tipos' : t}
                </button>
              ))}
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={onNewMaintenance}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Nova Ordem de Serviço</span>
            </button>
          )}
        </div>

        {/* Filter summary */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          <div>
            Exibindo <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{filtered.length}</span>{' '}
            ordens de serviço
          </div>
          <div className="flex flex-wrap items-center gap-5 font-mono tabular-nums">
            <span>
              Peças: <strong className="text-slate-800 dark:text-slate-200">{formatBRL(totals.parts)}</strong>
            </span>
            <span>
              Mão de obra: <strong className="text-slate-800 dark:text-slate-200">{formatBRL(totals.labor)}</strong>
            </span>
            <span>
              Total filtrado: <strong className="text-slate-950 dark:text-white">{formatBRL(totals.total)}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Maintenance Ledger Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-6">Data</th>
                <th className="py-3 px-4">Veículo</th>
                <th className="py-3 px-4">Serviço / Tipo</th>
                <th className="py-3 px-4 text-right">Odômetro</th>
                <th className="py-3 px-4">Oficina</th>
                <th className="py-3 px-4 text-right">Peças</th>
                <th className="py-3 px-4 text-right">Mão de Obra</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-6 text-right">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 px-6 text-center text-slate-500 dark:text-slate-400">
                    Nenhuma ordem de serviço encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => {
                  const v = vehicleMap.get(rec.vehicleId);
                  const isExpanded = expandedId === rec.id;
                  return (
                    <Fragment key={rec.id}>
                      <tr
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                        onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                      >
                        <td className="py-3.5 px-6 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatDateBR(rec.date)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            <span className="font-mono">{v?.plate ?? rec.vehicleId}</span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                            {v ? `${v.brand} ${v.model}` : 'Veículo removido'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {rec.category}
                          </div>
                          <div
                            className={`text-xs ${
                              rec.type === 'Corretiva' ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {rec.type}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatKm(rec.odometerKm)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                          <div className="font-medium text-slate-800 dark:text-slate-200">{rec.workshop}</div>
                          <div>{rec.technician}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatBRL(rec.partsCost)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatBRL(rec.laborCost)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatBRL(rec.totalCost)}
                        </td>
                        <td
                          className="py-3.5 px-6 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : rec.id)}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                              aria-label="Expandir detalhes da ordem"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => onDeleteRecord(rec.id)}
                                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-md"
                                aria-label="Excluir ordem de serviço"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${rec.id}-detail`} className="bg-slate-50/90 dark:bg-slate-800/40">
                          <td colSpan={9} className="px-6 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                                  Descrição do Serviço
                                </div>
                                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                                  {rec.description || 'Sem observações adicionais.'}
                                </p>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                                  Peças & Insumos Utilizados
                                </div>
                                {rec.partsUsed.length === 0 ? (
                                  <p className="text-slate-500 dark:text-slate-400">Nenhuma peça discriminada.</p>
                                ) : (
                                  <ul className="space-y-1">
                                    {rec.partsUsed.map((pu, idx) => (
                                      <li
                                        key={idx}
                                        className="flex items-center justify-between text-slate-700 dark:text-slate-300 border-b border-slate-200/70 dark:border-slate-700 pb-1 last:border-0"
                                      >
                                        <span>
                                          {pu.partName}{' '}
                                          <span className="text-slate-500 dark:text-slate-400 font-mono">
                                            ({pu.quantity} {pu.unit})
                                          </span>
                                          {pu.isCustom && (
                                            <span className="text-slate-400 dark:text-slate-500 ml-1">· compra avulsa</span>
                                          )}
                                        </span>
                                        <span className="font-mono tabular-nums font-medium">
                                          {formatBRL(pu.quantity * pu.unitCost)}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
