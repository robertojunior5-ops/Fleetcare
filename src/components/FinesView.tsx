import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Driver,
  FineGravity,
  FineStatus,
  TrafficFine,
  Vehicle,
} from '../types/fleet';
import { exportFinesPDF, formatBRL, formatDateBR } from '../utils/formatters';

interface FinesViewProps {
  fines: TrafficFine[];
  drivers: Driver[];
  vehicles: Vehicle[];
  canEdit?: boolean;
  canDelete?: boolean;
  onSaveFine: (fine: TrafficFine, isNew: boolean) => void;
  onDeleteFine: (fineId: string) => void;
  onUpdateFineStatus: (fineId: string, status: FineStatus) => void;
  onOpenNewDriver: () => void;
}

const GRAVITY_POINTS: Record<FineGravity, number> = {
  Leve: 3,
  Média: 4,
  Grave: 5,
  Gravíssima: 7,
};

const EMPTY_FINE = (drivers: Driver[], vehicles: Vehicle[]): Omit<TrafficFine, 'id'> => ({
  driverId: drivers[0]?.id ?? '',
  vehicleId: vehicles[0]?.id ?? '',
  date: new Date().toISOString().slice(0, 10),
  dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
  autoNumber: '',
  infraction: '',
  gravity: 'Média',
  points: 4,
  amount: 130.16,
  status: 'pendente',
  location: '',
  notes: '',
});

export function FinesView({
  fines,
  drivers,
  vehicles,
  canEdit = true,
  canDelete = true,
  onSaveFine,
  onDeleteFine,
  onUpdateFineStatus,
  onOpenNewDriver,
}: FinesViewProps) {
  const [search, setSearch] = useState('');
  const [driverFilter, setDriverFilter] = useState<string>('todos');
  const [statusFilter, setStatusFilter] = useState<'todas' | FineStatus>('todas');
  const [editingFine, setEditingFine] = useState<{
    data: Omit<TrafficFine, 'id'>;
    id?: string;
  } | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);
  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...fines]
      .filter((f) => {
        if (driverFilter !== 'todos' && f.driverId !== driverFilter) return false;
        if (statusFilter !== 'todas' && f.status !== statusFilter) return false;
        if (!q) return true;
        const driver = driverMap.get(f.driverId);
        const vehicle = vehicleMap.get(f.vehicleId);
        return (
          f.autoNumber.toLowerCase().includes(q) ||
          f.infraction.toLowerCase().includes(q) ||
          f.location.toLowerCase().includes(q) ||
          (driver && driver.name.toLowerCase().includes(q)) ||
          (vehicle && vehicle.plate.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [fines, search, driverFilter, statusFilter, driverMap, vehicleMap]);

  const summary = useMemo(() => {
    return fines.reduce(
      (acc, f) => {
        acc.totalCount += 1;
        acc.totalAmount += f.amount;
        acc.totalPoints += f.points;
        if (f.status === 'pendente') {
          acc.pendingCount += 1;
          acc.pendingAmount += f.amount;
        }
        return acc;
      },
      {
        totalCount: 0,
        totalAmount: 0,
        totalPoints: 0,
        pendingCount: 0,
        pendingAmount: 0,
      }
    );
  }, [fines]);

  const activeFilterSummary = useMemo(() => {
    const statusLabels: Record<'todas' | FineStatus, string> = {
      todas: 'Todas as situações',
      pendente: 'Pendentes',
      em_recurso: 'Em recurso',
      paga: 'Pagas',
    };
    const parts = [statusLabels[statusFilter]];
    if (driverFilter !== 'todos') {
      const driverName = driverMap.get(driverFilter)?.name ?? 'Motorista selecionado';
      parts.push(`Motorista: ${driverName}`);
    } else {
      parts.push('Todos os motoristas');
    }
    if (search.trim()) {
      parts.push(`Busca: "${search.trim()}"`);
    }
    return parts.join(' · ');
  }, [statusFilter, driverFilter, search, driverMap]);

  const finesReportStats = useMemo(() => {
    return filtered.reduce(
      (acc, f) => {
        acc.totalCount += 1;
        acc.totalAmount += f.amount;
        acc.totalPoints += f.points;
        if (f.status === 'pendente') {
          acc.pendingCount += 1;
          acc.pendingAmount += f.amount;
        } else if (f.status === 'paga') {
          acc.paidCount += 1;
          acc.paidAmount += f.amount;
        } else {
          acc.appealCount += 1;
        }
        return acc;
      },
      {
        totalCount: 0,
        totalAmount: 0,
        totalPoints: 0,
        pendingCount: 0,
        pendingAmount: 0,
        paidCount: 0,
        paidAmount: 0,
        appealCount: 0,
      }
    );
  }, [filtered]);

  const handleSubmitFine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFine || !canEdit || !editingFine.data.driverId || !editingFine.data.vehicleId) return;
    const isNew = !editingFine.id;
    onSaveFine(
      {
        ...editingFine.data,
        id: editingFine.id ?? `f-${Date.now()}`,
        autoNumber: editingFine.data.autoNumber.toUpperCase().trim(),
      },
      isNew
    );
    setEditingFine(null);
  };

  const renderStatus = (status: FineStatus) => {
    if (status === 'paga') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Paga</span>
        </span>
      );
    }
    if (status === 'em_recurso') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Em recurso</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Pendente</span>
      </span>
    );
  };

  const inputClass =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500';

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total de Multas</div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {summary.totalCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Valor global: {formatBRL(summary.totalAmount)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Valor em Aberto (Pendentes)</div>
          <div className="mt-1.5 text-xl font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
            {formatBRL(summary.pendingAmount)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.pendingCount} multa{summary.pendingCount !== 1 ? 's' : ''} aguardando quitação
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Pontuação Total Registrada</div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {summary.totalPoints} pts
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Somatório nas CNHs da equipe</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Motoristas Cadastrados</div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <div className="text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              {drivers.length}
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={onOpenNewDriver}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                + Novo motorista
              </button>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Aptos para vinculação de AIT</div>
        </div>
      </div>

      {/* Filter & Action Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar AIT, motorista, placa ou infração..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 dark:focus:border-blue-500"
            />
          </div>

          <select
            value={driverFilter}
            onChange={(e) => setDriverFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
            aria-label="Filtrar por motorista"
          >
            <option value="todos">Todos os motoristas</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'todas', label: 'Todas' },
                { id: 'pendente', label: 'Pendentes' },
                { id: 'em_recurso', label: 'Em recurso' },
                { id: 'paga', label: 'Pagas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Relatório ({filtered.length})</span>
          </button>
          {canEdit && (
            <button
              type="button"
              disabled={drivers.length === 0 || vehicles.length === 0}
              onClick={() => setEditingFine({ data: EMPTY_FINE(drivers, vehicles) })}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Cadastrar Multa</span>
            </button>
          )}
        </div>
      </div>

      {/* Fines Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-6">Data / AIT</th>
                <th className="py-3 px-4">Motorista</th>
                <th className="py-3 px-4">Veículo</th>
                <th className="py-3 px-4">Infração / Local</th>
                <th className="py-3 px-4 text-right">Gravidade / Pts</th>
                <th className="py-3 px-4 text-right">Valor / Venc.</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-6 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-6 text-center text-slate-500 dark:text-slate-400">
                    Nenhuma multa encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filtered.map((fine) => {
                  const driver = driverMap.get(fine.driverId);
                  const vehicle = vehicleMap.get(fine.vehicleId);
                  return (
                    <tr key={fine.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-6 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {fine.autoNumber || 'Sem AIT'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatDateBR(fine.date)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {driver?.name ?? 'Motorista removido'}
                        </div>
                        {driver && (
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            CNH {driver.cnhNumber} · Cat. {driver.cnhCategory}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {vehicle?.plate ?? fine.vehicleId}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {vehicle ? `${vehicle.brand} ${vehicle.model}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-[260px]">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                          {fine.infraction}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {fine.location || 'Local não informado'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap text-xs">
                        <div
                          className={`font-semibold ${
                            fine.gravity === 'Gravíssima'
                              ? 'text-red-700 dark:text-red-400'
                              : fine.gravity === 'Grave'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {fine.gravity}
                        </div>
                        <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {fine.points} pts
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 text-xs">
                          {formatBRL(fine.amount)}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          Venc: {formatDateBR(fine.dueDate)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {renderStatus(fine.status)}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {canEdit && (
                            <>
                              {fine.status !== 'paga' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateFineStatus(fine.id, 'paga')}
                                  className="px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded transition-colors mr-1"
                                >
                                  Quitar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const { id, ...rest } = fine;
                                  setEditingFine({ id, data: { ...rest } });
                                }}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                                aria-label={`Editar multa ${fine.autoNumber}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteFine(fine.id)}
                              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-md"
                              aria-label={`Excluir multa ${fine.autoNumber}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          {!canEdit && !canDelete && (
                            <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Fine Modal */}
      {editingFine && canEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingFine.id ? 'Editar Multa de Trânsito' : 'Cadastrar Multa de Motorista'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Vincule o auto de infração a um motorista cadastrado e ao veículo conduzido
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingFine(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Fechar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitFine} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Motorista Cadastrado *
                  </label>
                  <select
                    required
                    value={editingFine.data.driverId}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, driverId: e.target.value },
                      })
                    }
                    className={inputClass}
                  >
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} (CNH {d.cnhCategory})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Veículo *
                  </label>
                  <select
                    required
                    value={editingFine.data.vehicleId}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, vehicleId: e.target.value },
                      })
                    }
                    className={inputClass}
                  >
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} — {v.brand} {v.model}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nº Auto de Infração (AIT) *
                  </label>
                  <input
                    required
                    type="text"
                    value={editingFine.data.autoNumber}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, autoNumber: e.target.value.toUpperCase() },
                      })
                    }
                    placeholder="AIT-SP-930112"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Data da Infração *
                  </label>
                  <input
                    required
                    type="date"
                    value={editingFine.data.date}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, date: e.target.value },
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Vencimento *
                  </label>
                  <input
                    required
                    type="date"
                    value={editingFine.data.dueDate}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, dueDate: e.target.value },
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Descrição da Infração *
                </label>
                <input
                  required
                  type="text"
                  value={editingFine.data.infraction}
                  onChange={(e) =>
                    setEditingFine({
                      ...editingFine,
                      data: { ...editingFine.data, infraction: e.target.value },
                    })
                  }
                  placeholder="Ex: Transitar em velocidade superior à máxima permitida em até 20%"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Gravidade</label>
                  <select
                    value={editingFine.data.gravity}
                    onChange={(e) => {
                      const grav = e.target.value as FineGravity;
                      setEditingFine({
                        ...editingFine,
                        data: {
                          ...editingFine.data,
                          gravity: grav,
                          points: GRAVITY_POINTS[grav],
                        },
                      });
                    }}
                    className={inputClass}
                  >
                    <option value="Leve">Leve (3 pts)</option>
                    <option value="Média">Média (4 pts)</option>
                    <option value="Grave">Grave (5 pts)</option>
                    <option value="Gravíssima">Gravíssima (7 pts)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Pontos CNH</label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={21}
                    value={editingFine.data.points}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, points: Number(e.target.value) },
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Valor (R$) *</label>
                  <input
                    required
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingFine.data.amount}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, amount: Number(e.target.value) },
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Situação</label>
                  <select
                    value={editingFine.data.status}
                    onChange={(e) =>
                      setEditingFine({
                        ...editingFine,
                        data: { ...editingFine.data, status: e.target.value as FineStatus },
                      })
                    }
                    className={inputClass}
                  >
                    <option value="pendente">Pendente</option>
                    <option value="em_recurso">Em recurso</option>
                    <option value="paga">Paga</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Local / Rodovia
                </label>
                <input
                  type="text"
                  value={editingFine.data.location}
                  onChange={(e) =>
                    setEditingFine({
                      ...editingFine,
                      data: { ...editingFine.data, location: e.target.value },
                    })
                  }
                  placeholder="Ex: Rod. Anhanguera, km 42 - Jundiaí/SP"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={editingFine.data.notes ?? ''}
                  onChange={(e) =>
                    setEditingFine({
                      ...editingFine,
                      data: { ...editingFine.data, notes: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingFine(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Salvar Multa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Filtered Fines Report Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Relatório de Multas de Trânsito
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Filtro aplicado:{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">{activeFilterSummary}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={filtered.length === 0}
                  onClick={() =>
                    exportFinesPDF(filtered, drivers, vehicles, activeFilterSummary, statusFilter)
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
                  <div className="text-xs text-slate-500 dark:text-slate-400">Multas no Relatório</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {finesReportStats.totalCount}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {finesReportStats.pendingCount} pend. · {finesReportStats.appealCount} recurso ·{' '}
                    {finesReportStats.paidCount} pagas
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Valor Total Filtrado</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatBRL(finesReportStats.totalAmount)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Quitado: {formatBRL(finesReportStats.paidAmount)}
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Valor em Aberto (Pendente)</div>
                  <div className="mt-1 text-xl font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                    {formatBRL(finesReportStats.pendingAmount)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {finesReportStats.pendingCount} auto{finesReportStats.pendingCount !== 1 ? 's' : ''} a pagar
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Pontuação Filtrada</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {finesReportStats.totalPoints} pts
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Somatório de pontos no filtro
                  </div>
                </div>
              </div>

              {/* Detailed Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">AIT / Data</th>
                        <th className="py-3 px-3">Motorista</th>
                        <th className="py-3 px-3">Veículo</th>
                        <th className="py-3 px-3">Infração</th>
                        <th className="py-3 px-3 text-right">Gravidade / Pts</th>
                        <th className="py-3 px-3 text-right">Valor / Venc.</th>
                        <th className="py-3 px-4">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filtered.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                            Nenhuma multa corresponde ao filtro ativo.
                          </td>
                        </tr>
                      ) : (
                        filtered.map((fine) => {
                          const driver = driverMap.get(fine.driverId);
                          const vehicle = vehicleMap.get(fine.vehicleId);
                          return (
                            <tr key={fine.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {fine.autoNumber || 'Sem AIT'}
                                </div>
                                <div className="font-mono text-slate-500 dark:text-slate-400">
                                  {formatDateBR(fine.date)}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-medium text-slate-900 dark:text-slate-100">
                                  {driver?.name ?? 'Motorista removido'}
                                </div>
                                {driver && (
                                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    CNH {driver.cnhNumber}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {vehicle?.plate ?? fine.vehicleId}
                                </div>
                                <div className="text-slate-500 dark:text-slate-400">
                                  {vehicle ? `${vehicle.brand} ${vehicle.model}` : ''}
                                </div>
                              </td>
                              <td className="py-3 px-3 max-w-[260px]">
                                <div className="text-slate-900 dark:text-slate-100 line-clamp-2">{fine.infraction}</div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {fine.location || 'Local não informado'}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div
                                  className={`font-semibold ${
                                    fine.gravity === 'Gravíssima'
                                      ? 'text-red-700 dark:text-red-400'
                                      : fine.gravity === 'Grave'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  {fine.gravity}
                                </div>
                                <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {fine.points} pts
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                  {formatBRL(fine.amount)}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  Venc: {formatDateBR(fine.dueDate)}
                                </div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {renderStatus(fine.status)}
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
