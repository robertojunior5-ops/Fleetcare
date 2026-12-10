import { useMemo, useState } from 'react';
import {
  CreditCard,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { Driver, DriverStatus, TrafficFine } from '../types/fleet';
import { exportDriversPDF, formatDateBR, sanitizeSafeImageDataUrl } from '../utils/formatters';

interface DriversViewProps {
  drivers: Driver[];
  fines: TrafficFine[];
  canEdit?: boolean;
  canDelete?: boolean;
  onAddDriver: () => void;
  onEditDriver: (driver: Driver) => void;
  onDeleteDriver: (driverId: string) => void;
}

export function DriversView({
  drivers,
  fines,
  canEdit = true,
  canDelete = true,
  onAddDriver,
  onEditDriver,
  onDeleteDriver,
}: DriversViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | DriverStatus>('todos');
  const [previewDoc, setPreviewDoc] = useState<{ title: string; imageUrl: string } | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const fineStatsByDriver = useMemo(() => {
    const map = new Map<string, { count: number; points: number }>();
    fines.forEach((f) => {
      const cur = map.get(f.driverId) ?? { count: 0, points: 0 };
      cur.count += 1;
      cur.points += f.points;
      map.set(f.driverId, cur);
    });
    return map;
  }, [fines]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drivers.filter((d) => {
      if (statusFilter !== 'todos' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.cpf.toLowerCase().includes(q) ||
        d.cnhNumber.toLowerCase().includes(q)
      );
    });
  }, [drivers, search, statusFilter]);

  const activeFilterSummary = useMemo(() => {
    const statusLabels: Record<'todos' | DriverStatus, string> = {
      todos: 'Todos os status',
      ativo: 'Ativos',
      ferias: 'Em férias',
      inativo: 'Inativos',
    };
    const parts = [statusLabels[statusFilter]];
    if (search.trim()) {
      parts.push(`Busca: "${search.trim()}"`);
    }
    return parts.join(' · ');
  }, [statusFilter, search]);

  const driverReportStats = useMemo(() => {
    let activeCount = 0;
    let vacationCount = 0;
    let inactiveCount = 0;
    let withCnhPhoto = 0;
    let withFacePhoto = 0;
    let totalFines = 0;
    let totalPoints = 0;

    filtered.forEach((d) => {
      if (d.status === 'ativo') activeCount += 1;
      else if (d.status === 'ferias') vacationCount += 1;
      else inactiveCount += 1;

      if (d.cnhPhotoUrl) withCnhPhoto += 1;
      if (d.photoUrl) withFacePhoto += 1;

      const stat = fineStatsByDriver.get(d.id);
      if (stat) {
        totalFines += stat.count;
        totalPoints += stat.points;
      }
    });

    return {
      totalDrivers: filtered.length,
      activeCount,
      vacationCount,
      inactiveCount,
      withCnhPhoto,
      withFacePhoto,
      totalFines,
      totalPoints,
    };
  }, [filtered, fineStatsByDriver]);

  const getInitials = (name: string) =>
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0]?.toUpperCase() ?? '')
      .join('');

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar motorista por nome, CPF ou CNH..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'ativo', label: 'Ativos' },
                { id: 'ferias', label: 'Férias' },
                { id: 'inativo', label: 'Inativos' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
              onClick={onAddDriver}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Cadastrar Motorista</span>
            </button>
          )}
        </div>
      </div>

      {/* Drivers Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-6">Motorista</th>
                <th className="py-3 px-4">CPF / Contato</th>
                <th className="py-3 px-4">Habilitação (CNH)</th>
                <th className="py-3 px-4">Foto CNH</th>
                <th className="py-3 px-4 text-right">Multas / Pontos</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-6 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-12 px-6 text-center text-slate-500 dark:text-slate-400"
                  >
                    Nenhum motorista encontrado.
                  </td>
                </tr>
              ) : (
                filtered.map((driver) => {
                  const fineStat = fineStatsByDriver.get(driver.id) ?? { count: 0, points: 0 };
                  const safePhotoUrl = sanitizeSafeImageDataUrl(driver.photoUrl);
                  const safeCnhPhotoUrl = sanitizeSafeImageDataUrl(driver.cnhPhotoUrl);
                  return (
                    <tr
                      key={driver.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3">
                          {safePhotoUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  title: `Foto do Motorista — ${driver.name}`,
                                  imageUrl: safePhotoUrl,
                                })
                              }
                              className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                              title="Ampliar foto de rosto"
                            >
                              <img
                                src={safePhotoUrl}
                                alt={driver.name}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
                              {getInitials(driver.name)}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {driver.name}
                            </div>
                            {driver.notes && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                                {driver.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-mono text-slate-800 dark:text-slate-200">
                          {driver.cpf}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          {driver.phone}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                          {driver.cnhNumber} · Cat. {driver.cnhCategory}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                          Validade: {formatDateBR(driver.cnhExpiry)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {safeCnhPhotoUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                title: `CNH — ${driver.name}`,
                                imageUrl: safeCnhPhotoUrl,
                              })
                            }
                            className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 font-medium"
                          >
                            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Visualizar CNH</span>
                          </button>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">Não anexada</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {fineStat.count} multa{fineStat.count !== 1 ? 's' : ''}
                        </div>
                        <div
                          className={
                            fineStat.points >= 15
                              ? 'text-red-700 dark:text-red-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {fineStat.points} pts
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        {driver.status === 'ativo' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Ativo</span>
                          </span>
                        ) : driver.status === 'ferias' ? (
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            Em férias
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">Inativo</span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onEditDriver(driver)}
                              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                              aria-label={`Editar ${driver.name}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteDriver(driver.id)}
                              className="p-2 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md transition-colors"
                              aria-label={`Remover ${driver.name}`}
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

      {/* Document / Face Photo Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {previewDoc.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Fechar visualização"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
              {sanitizeSafeImageDataUrl(previewDoc.imageUrl) ? (
                <img
                  src={sanitizeSafeImageDataUrl(previewDoc.imageUrl)}
                  alt={previewDoc.title}
                  className="max-h-[70vh] w-auto rounded-lg border border-slate-200 dark:border-slate-800 object-contain"
                />
              ) : (
                <div className="py-8 text-xs text-slate-500 dark:text-slate-400">
                  Imagem em formato não suportado.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Filtered Drivers Report Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Relatório de Motoristas da Empresa
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Filtro aplicado:{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {activeFilterSummary}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={filtered.length === 0}
                  onClick={() =>
                    exportDriversPDF(filtered, fines, activeFilterSummary, statusFilter)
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
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-950/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Motoristas no Relatório
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {driverReportStats.totalDrivers}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {driverReportStats.activeCount} ativos · {driverReportStats.vacationCount}{' '}
                    férias · {driverReportStats.inactiveCount} inativos
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-950/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Documentação Digital
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {driverReportStats.withCnhPhoto}/{driverReportStats.totalDrivers} CNHs
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {driverReportStats.withFacePhoto} com foto de rosto anexada
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-950/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Multas Vinculadas
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {driverReportStats.totalFines}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Autos associados ao filtro ativo
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-950/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Pontuação Acumulada
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {driverReportStats.totalPoints} pts
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Somatório de pontos em CNH
                  </div>
                </div>
              </div>

              {/* Detailed Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">Motorista</th>
                        <th className="py-3 px-3">CPF / Telefone</th>
                        <th className="py-3 px-3">CNH / Validade</th>
                        <th className="py-3 px-3">Foto Rosto</th>
                        <th className="py-3 px-3">Foto CNH</th>
                        <th className="py-3 px-3 text-right">Multas</th>
                        <th className="py-3 px-3 text-right">Pontos</th>
                        <th className="py-3 px-4">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filtered.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-8 px-4 text-center text-slate-500 dark:text-slate-400"
                          >
                            Nenhum motorista corresponde ao filtro ativo.
                          </td>
                        </tr>
                      ) : (
                        filtered.map((driver) => {
                          const fineStat = fineStatsByDriver.get(driver.id) ?? {
                            count: 0,
                            points: 0,
                          };
                          return (
                            <tr
                              key={driver.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                {driver.name}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-mono text-slate-800 dark:text-slate-200">
                                  {driver.cpf}
                                </div>
                                <div className="font-mono text-slate-500 dark:text-slate-400">
                                  {driver.phone}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                                  {driver.cnhNumber} · Cat. {driver.cnhCategory}
                                </div>
                                <div className="font-mono text-slate-500 dark:text-slate-400">
                                  Val: {formatDateBR(driver.cnhExpiry)}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={
                                    driver.photoUrl
                                      ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }
                                >
                                  {driver.photoUrl ? 'Anexada' : 'Pendente'}
                                </span>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={
                                    driver.cnhPhotoUrl
                                      ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }
                                >
                                  {driver.cnhPhotoUrl ? 'Anexada' : 'Pendente'}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                                {fineStat.count}
                              </td>
                              <td
                                className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${
                                  fineStat.points >= 15
                                    ? 'text-red-700 dark:text-red-400'
                                    : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {fineStat.points} pts
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                {driver.status === 'ativo' ? (
                                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                    Ativo
                                  </span>
                                ) : driver.status === 'ferias' ? (
                                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                                    Em férias
                                  </span>
                                ) : (
                                  <span className="text-slate-500 dark:text-slate-400">Inativo</span>
                                )}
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
