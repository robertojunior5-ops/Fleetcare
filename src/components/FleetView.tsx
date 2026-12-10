import { useMemo, useState } from 'react';
import {
  Eye,
  FileDown,
  FileText,
  Gauge,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import {
  Driver,
  FuelType,
  MaintenanceCategory,
  MaintenanceRecord,
  Vehicle,
  VehicleStatus,
} from '../types/fleet';
import {
  exportFleetPDF,
  formatBRL,
  formatDateBR,
  formatKm,
  getVehiclePreventiveChecks,
} from '../utils/formatters';
import { PreventiveStatusLabel, VehicleStatusLabel } from './StatusIndicator';

interface FleetViewProps {
  vehicles: Vehicle[];
  drivers: Driver[];
  records: MaintenanceRecord[];
  canEdit?: boolean;
  canDelete?: boolean;
  onSaveVehicle: (vehicle: Vehicle, isNew: boolean) => void;
  onDeleteVehicle: (vehicleId: string) => void;
  onUpdateOdometer: (vehicle: Vehicle) => void;
  onQuickMaintenance: (vehicleId: string, category?: MaintenanceCategory) => void;
  onOpenNewDriver: () => void;
}

const EMPTY_VEHICLE_FORM = (): Omit<Vehicle, 'id'> => ({
  plate: '',
  brand: '',
  model: '',
  year: 2024,
  engine: '',
  fuelType: 'Flex',
  renavam: '',
  color: '',
  ownerDocument: '',
  insurance: '',
  subFleet: '',
  tag: '',
  driver: '',
  currentKm: 0,
  status: 'operacional',
  oilIntervalKm: 10000,
  lastOilKm: 0,
  lastOilDate: new Date().toISOString().slice(0, 10),
  sparkPlugIntervalKm: 30000,
  lastSparkPlugKm: 0,
  lastSparkPlugDate: new Date().toISOString().slice(0, 10),
  timingBeltIntervalKm: 50000,
  lastTimingBeltKm: 0,
  lastTimingBeltDate: new Date().toISOString().slice(0, 10),
  brakeIntervalKm: 25000,
  lastBrakeKm: 0,
  lastBrakeDate: new Date().toISOString().slice(0, 10),
  notes: '',
});

export function FleetView({
  vehicles,
  drivers,
  records,
  canEdit = true,
  canDelete = true,
  onSaveVehicle,
  onDeleteVehicle,
  onUpdateOdometer,
  onQuickMaintenance,
  onOpenNewDriver,
}: FleetViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | VehicleStatus>('todos');
  const [editingVehicle, setEditingVehicle] = useState<{ data: Omit<Vehicle, 'id'>; id?: string } | null>(null);
  const [detailVehicleId, setDetailVehicleId] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== 'todos' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.plate.toLowerCase().includes(q) ||
        v.brand.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.driver.toLowerCase().includes(q) ||
        v.subFleet.toLowerCase().includes(q) ||
        v.renavam.toLowerCase().includes(q) ||
        v.tag.toLowerCase().includes(q)
      );
    });
  }, [vehicles, search, statusFilter]);

  const detailVehicle = useMemo(
    () => vehicles.find((v) => v.id === detailVehicleId) ?? null,
    [vehicles, detailVehicleId]
  );

  const detailRecords = useMemo(() => {
    if (!detailVehicle) return [];
    return records
      .filter((r) => r.vehicleId === detailVehicle.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [records, detailVehicle]);

  const activeFilterSummary = useMemo(() => {
    const statusLabels: Record<'todos' | VehicleStatus, string> = {
      todos: 'Todos os status',
      operacional: 'Operacionais',
      manutencao: 'Em manutenção',
      inativo: 'Inativos',
    };
    const parts = [statusLabels[statusFilter]];
    if (search.trim()) {
      parts.push(`Busca: "${search.trim()}"`);
    }
    return parts.join(' · ');
  }, [statusFilter, search]);

  const fleetReportStats = useMemo(() => {
    const vehicleIds = new Set(filteredVehicles.map((v) => v.id));
    const filteredRecords = records.filter((r) => vehicleIds.has(r.vehicleId));

    const costByVehicle = new Map<string, { count: number; total: number }>();
    filteredRecords.forEach((r) => {
      const cur = costByVehicle.get(r.vehicleId) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += r.totalCost;
      costByVehicle.set(r.vehicleId, cur);
    });

    let totalKm = 0;
    let overdueAlerts = 0;
    let warningAlerts = 0;

    filteredVehicles.forEach((v) => {
      totalKm += v.currentKm;
      getVehiclePreventiveChecks(v).forEach((c) => {
        if (c.state === 'vencido') overdueAlerts += 1;
        else if (c.state === 'atencao') warningAlerts += 1;
      });
    });

    const totalCost = filteredRecords.reduce((acc, r) => acc + r.totalCost, 0);

    return {
      totalVehicles: filteredVehicles.length,
      totalKm,
      overdueAlerts,
      warningAlerts,
      totalRecords: filteredRecords.length,
      totalCost,
      costByVehicle,
    };
  }, [filteredVehicles, records]);

  const handleOpenNew = () => {
    if (!canEdit) return;
    setEditingVehicle({ data: EMPTY_VEHICLE_FORM() });
  };

  const handleOpenEdit = (v: Vehicle) => {
    if (!canEdit) return;
    const { id, ...rest } = v;
    setEditingVehicle({ id, data: { ...rest } });
  };

  const handleSubmitVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicle || !canEdit) return;
    const isNew = !editingVehicle.id;
    const payload: Vehicle = {
      ...editingVehicle.data,
      id: editingVehicle.id ?? `v-${Date.now()}`,
      plate: editingVehicle.data.plate.toUpperCase().trim(),
    };
    onSaveVehicle(payload, isNew);
    setEditingVehicle(null);
  };

  const inputClass =
    'w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500';
  const compactInputClass =
    'w-full px-2.5 py-1.5 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500';

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por placa, modelo ou motorista..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'operacional', label: 'Operacionais' },
                { id: 'manutencao', label: 'Em manutenção' },
                { id: 'inativo', label: 'Inativos' },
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
            <span>Relatório ({filteredVehicles.length})</span>
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={onOpenNewDriver}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>Cadastrar Motorista</span>
              </button>
              <button
                type="button"
                onClick={handleOpenNew}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Cadastrar Veículo</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Vehicles Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-6">Placa / Veículo</th>
                <th className="py-3 px-4">Motorista</th>
                <th className="py-3 px-4 text-right">Odômetro Atual</th>
                <th className="py-3 px-4">Preventivas Críticas</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-6 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredVehicles.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-6 text-center text-slate-500 dark:text-slate-400">
                    Nenhum veículo encontrado com os critérios atuais.
                  </td>
                </tr>
              ) : (
                filteredVehicles.map((v) => {
                  const checks = getVehiclePreventiveChecks(v);
                  const overdueCount = checks.filter((c) => c.state === 'vencido').length;
                  const warnCount = checks.filter((c) => c.state === 'atencao').length;

                  return (
                    <tr key={v.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          <span className="font-mono">{v.plate}</span>
                          <span className="text-slate-300 dark:text-slate-600 mx-1.5" aria-hidden="true">·</span>
                          <span>{v.brand} {v.model}</span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {v.year} · {v.color || 'Cor n/d'} · {v.subFleet || 'Sem subfrota'} · TAG: {v.tag || '—'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {v.driver}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatKm(v.currentKm)}
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onUpdateOdometer(v)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 mt-0.5"
                          >
                            <Gauge className="w-3 h-3" aria-hidden="true" />
                            <span>Atualizar</span>
                          </button>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {overdueCount > 0 ? (
                          <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                            {overdueCount} vencida{overdueCount > 1 ? 's' : ''}
                            {warnCount > 0 ? ` · ${warnCount} em atenção` : ''}
                          </span>
                        ) : warnCount > 0 ? (
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                            {warnCount} em atenção
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            Todas em dia
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <VehicleStatusLabel status={v.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailVehicleId(v.id)}
                            title="Ver detalhes e histórico"
                            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                            aria-label={`Ver detalhes de ${v.plate}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => onQuickMaintenance(v.id)}
                                title="Registrar manutenção"
                                className="p-2 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors"
                                aria-label={`Registrar manutenção para ${v.plate}`}
                              >
                                <Wrench className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(v)}
                                title="Editar veículo"
                                className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                                aria-label={`Editar ${v.plate}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteVehicle(v.id)}
                              title="Remover veículo"
                              className="p-2 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-md transition-colors"
                              aria-label={`Remover ${v.plate}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

      {/* Vehicle Detail Modal */}
      {detailVehicle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  <span className="font-mono">{detailVehicle.plate}</span> — {detailVehicle.brand}{' '}
                  {detailVehicle.model}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {detailVehicle.year} · {detailVehicle.engine} · Motorista: {detailVehicle.driver} · Odômetro:{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {formatKm(detailVehicle.currentKm)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailVehicleId(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Fechar detalhes"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Vehicle Documentation & Fleet Classification */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-lg p-4 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">RENAVAM</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailVehicle.renavam || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Cor do Veículo</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailVehicle.color || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">CNPJ / CPF</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailVehicle.ownerDocument || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Seguro</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailVehicle.insurance || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">SubFrota</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailVehicle.subFleet || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">TAG</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {detailVehicle.tag || '—'}
                  </div>
                </div>
              </div>

              {/* Preventive Intervals Breakdown */}
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Plano de Manutenção Preventiva
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {getVehiclePreventiveChecks(detailVehicle).map((chk) => (
                    <div
                      key={chk.key}
                      className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-950/50"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{chk.label}</div>
                        {chk.state === 'na' ? (
                          <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">Não aplicável neste motor</div>
                        ) : (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 space-y-0.5 font-mono tabular-nums">
                            <div>
                              Última: {formatKm(chk.lastKm)} ({formatDateBR(chk.lastDate)})
                            </div>
                            <div>
                              Próxima: {formatKm(chk.dueKm)} (a cada {formatKm(chk.intervalKm)})
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <PreventiveStatusLabel state={chk.state} remainingKm={chk.remainingKm} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {detailVehicle.notes && (
                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Observações: </span>
                  {detailVehicle.notes}
                </div>
              )}

              {/* Vehicle Maintenance History */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Histórico de Serviços ({detailRecords.length})
                  </h3>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        const vid = detailVehicle.id;
                        setDetailVehicleId(null);
                        onQuickMaintenance(vid);
                      }}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                    >
                      + Nova OS para este veículo
                    </button>
                  )}
                </div>
                {detailRecords.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center border border-slate-200 dark:border-slate-800 rounded-lg">
                    Nenhuma ordem de serviço registrada para este veículo.
                  </p>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase">
                          <th className="py-2.5 px-3">Data</th>
                          <th className="py-2.5 px-3">Categoria</th>
                          <th className="py-2.5 px-3 text-right">Odômetro</th>
                          <th className="py-2.5 px-3">Oficina</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {detailRecords.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatDateBR(r.date)}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{r.category}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {formatKm(r.odometerKm)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{r.workshop}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatBRL(r.totalCost)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Vehicle Modal */}
      {editingVehicle && canEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingVehicle.id ? 'Editar Veículo' : 'Cadastrar Novo Veículo'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingVehicle(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Fechar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitVehicle} className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Placa *</label>
                  <input
                    required
                    type="text"
                    value={editingVehicle.data.plate}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, plate: e.target.value.toUpperCase() },
                      })
                    }
                    placeholder="ABC-1D23"
                    className={`${inputClass} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Marca *</label>
                  <input
                    required
                    type="text"
                    value={editingVehicle.data.brand}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, brand: e.target.value },
                      })
                    }
                    placeholder="Fiat"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Modelo *</label>
                  <input
                    required
                    type="text"
                    value={editingVehicle.data.model}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, model: e.target.value },
                      })
                    }
                    placeholder="Strada Endurance 1.4"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ano *</label>
                  <input
                    required
                    type="number"
                    value={editingVehicle.data.year}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, year: Number(e.target.value) },
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Combustível</label>
                  <select
                    value={editingVehicle.data.fuelType}
                    onChange={(e) => {
                      const fuel = e.target.value as FuelType;
                      setEditingVehicle({
                        ...editingVehicle,
                        data: {
                          ...editingVehicle.data,
                          fuelType: fuel,
                          sparkPlugIntervalKm:
                            fuel === 'Diesel' || fuel === 'Elétrico' ? 0 : 30000,
                        },
                      });
                    }}
                    className={inputClass}
                  >
                    <option value="Flex">Flex</option>
                    <option value="Diesel">Diesel</option>
                    <option value="Gasolina">Gasolina</option>
                    <option value="Elétrico">Elétrico</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Motorização</label>
                  <input
                    type="text"
                    value={editingVehicle.data.engine}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, engine: e.target.value },
                      })
                    }
                    placeholder="1.4 Fire"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Situação</label>
                  <select
                    value={editingVehicle.data.status}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: {
                          ...editingVehicle.data,
                          status: e.target.value as VehicleStatus,
                        },
                      })
                    }
                    className={inputClass}
                  >
                    <option value="operacional">Operacional</option>
                    <option value="manutencao">Em manutenção</option>
                    <option value="inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">RENAVAM *</label>
                  <input
                    required
                    type="text"
                    value={editingVehicle.data.renavam}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, renavam: e.target.value },
                      })
                    }
                    placeholder="01348920451"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cor do Veículo *
                  </label>
                  <input
                    required
                    type="text"
                    value={editingVehicle.data.color}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, color: e.target.value },
                      })
                    }
                    placeholder="Branco"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">CNPJ / CPF *</label>
                  <input
                    required
                    type="text"
                    value={editingVehicle.data.ownerDocument}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, ownerDocument: e.target.value },
                      })
                    }
                    placeholder="00.000.000/0001-00"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Seguro</label>
                  <input
                    type="text"
                    value={editingVehicle.data.insurance}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, insurance: e.target.value },
                      })
                    }
                    placeholder="Seguradora / Apólice"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">SubFrota</label>
                  <input
                    type="text"
                    value={editingVehicle.data.subFleet}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, subFleet: e.target.value },
                      })
                    }
                    placeholder="Ex: Entregas Urbanas"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">TAG</label>
                  <input
                    type="text"
                    value={editingVehicle.data.tag}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, tag: e.target.value },
                      })
                    }
                    placeholder="Sem Parar / ConectCar"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Motorista Responsável *
                    </label>
                    <button
                      type="button"
                      onClick={onOpenNewDriver}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                    >
                      + Novo motorista
                    </button>
                  </div>
                  <select
                    required
                    value={editingVehicle.data.driver}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, driver: e.target.value },
                      })
                    }
                    className={inputClass}
                  >
                    <option value="">Selecione um motorista...</option>
                    {editingVehicle.data.driver &&
                      !drivers.some((d) => d.name === editingVehicle.data.driver) && (
                        <option value={editingVehicle.data.driver}>
                          {editingVehicle.data.driver}
                        </option>
                      )}
                    {drivers.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name} (CNH {d.cnhCategory})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Odômetro Atual (km) *
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={editingVehicle.data.currentKm}
                    onChange={(e) =>
                      setEditingVehicle({
                        ...editingVehicle,
                        data: { ...editingVehicle.data, currentKm: Number(e.target.value) },
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                  Intervalos & Últimas Trocas Preventivas (km)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Intervalo Óleo</label>
                      <input
                        type="number"
                        min={1000}
                        step={1000}
                        value={editingVehicle.data.oilIntervalKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: { ...editingVehicle.data, oilIntervalKm: Number(e.target.value) },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Última Troca Óleo</label>
                      <input
                        type="number"
                        min={0}
                        value={editingVehicle.data.lastOilKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: { ...editingVehicle.data, lastOilKm: Number(e.target.value) },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Intervalo Velas (0=N/A)</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={editingVehicle.data.sparkPlugIntervalKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: {
                              ...editingVehicle.data,
                              sparkPlugIntervalKm: Number(e.target.value),
                            },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Última Troca Velas</label>
                      <input
                        type="number"
                        min={0}
                        value={editingVehicle.data.lastSparkPlugKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: {
                              ...editingVehicle.data,
                              lastSparkPlugKm: Number(e.target.value),
                            },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Intervalo Correia</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={editingVehicle.data.timingBeltIntervalKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: {
                              ...editingVehicle.data,
                              timingBeltIntervalKm: Number(e.target.value),
                            },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Última Correia</label>
                      <input
                        type="number"
                        min={0}
                        value={editingVehicle.data.lastTimingBeltKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: {
                              ...editingVehicle.data,
                              lastTimingBeltKm: Number(e.target.value),
                            },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Intervalo Freios</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={editingVehicle.data.brakeIntervalKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: {
                              ...editingVehicle.data,
                              brakeIntervalKm: Number(e.target.value),
                            },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Última Freios</label>
                      <input
                        type="number"
                        min={0}
                        value={editingVehicle.data.lastBrakeKm}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            data: {
                              ...editingVehicle.data,
                              lastBrakeKm: Number(e.target.value),
                            },
                          })
                        }
                        className={compactInputClass}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={editingVehicle.data.notes ?? ''}
                  onChange={(e) =>
                    setEditingVehicle({
                      ...editingVehicle,
                      data: { ...editingVehicle.data, notes: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingVehicle(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Salvar Veículo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Filtered Fleet Report Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Relatório da Frota de Veículos
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Filtro aplicado: <span className="font-medium text-slate-700 dark:text-slate-200">{activeFilterSummary}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={filteredVehicles.length === 0}
                  onClick={() =>
                    exportFleetPDF(filteredVehicles, records, activeFilterSummary, statusFilter)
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
                  <div className="text-xs text-slate-500 dark:text-slate-400">Veículos no Relatório</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {fleetReportStats.totalVehicles}
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Odômetro Acumulado</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatKm(fleetReportStats.totalKm)}
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Alertas Preventivos</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {fleetReportStats.overdueAlerts + fleetReportStats.warningAlerts}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {fleetReportStats.overdueAlerts} vencidos · {fleetReportStats.warningAlerts} atenção
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Custo em Manutenções</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatBRL(fleetReportStats.totalCost)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {fleetReportStats.totalRecords} ordens de serviço
                  </div>
                </div>
              </div>

              {/* Detailed Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Veículo</th>
                        <th className="py-3 px-3">Motorista</th>
                        <th className="py-3 px-3 text-right">Odômetro</th>
                        <th className="py-3 px-3">Troca de Óleo</th>
                        <th className="py-3 px-3">Velas</th>
                        <th className="py-3 px-3">Correia</th>
                        <th className="py-3 px-3">Situação</th>
                        <th className="py-3 px-4 text-right">Gasto Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredVehicles.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                            Nenhum veículo corresponde ao filtro ativo.
                          </td>
                        </tr>
                      ) : (
                        filteredVehicles.map((v) => {
                          const checks = getVehiclePreventiveChecks(v);
                          const oil = checks.find((c) => c.key === 'oil')!;
                          const spark = checks.find((c) => c.key === 'sparkPlug')!;
                          const belt = checks.find((c) => c.key === 'timingBelt')!;
                          const agg = fleetReportStats.costByVehicle.get(v.id) ?? {
                            count: 0,
                            total: 0,
                          };

                          return (
                            <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="py-3 px-4">
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  {v.plate}
                                </div>
                                <div className="text-slate-500 dark:text-slate-400">
                                  {v.brand} {v.model} ({v.year})
                                </div>
                              </td>
                              <td className="py-3 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {v.driver}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatKm(v.currentKm)}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <PreventiveStatusLabel state={oil.state} remainingKm={oil.remainingKm} />
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <PreventiveStatusLabel state={spark.state} remainingKm={spark.remainingKm} />
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <PreventiveStatusLabel state={belt.state} remainingKm={belt.remainingKm} />
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <VehicleStatusLabel status={v.status} />
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                <div className="font-semibold text-slate-900 dark:text-slate-100">
                                  {formatBRL(agg.total)}
                                </div>
                                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                  {agg.count} OS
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
