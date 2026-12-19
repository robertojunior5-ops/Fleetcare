import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileJson,
  Trash2,
  Upload,
  Users,
  X,
  Palette,
  CloudUpload,
  CloudDownload,
  RefreshCw,
} from 'lucide-react';
import {
  Driver,
  FleetBackupData,
  FleetBackupPayload,
  InventoryPart,
  MaintenanceRecord,
  PartCategory,
  SystemUser,
  TrafficFine,
  Vehicle,
} from '../types/fleet';
import { sanitizeSafeImageDataUrl } from '../utils/formatters';
import { UsersManagementTab } from './UsersManagementTab';
import { FLEET_THEMES, FleetThemeId } from '../theme';

interface SettingsViewProps {
  authToken: string;
  currentUser: SystemUser;
  vehicles: Vehicle[];
  drivers: Driver[];
  parts: InventoryPart[];
  partCategories: PartCategory[];
  records: MaintenanceRecord[];
  fines: TrafficFine[];
  lastBackupAt: string | null;
  onBackupExported: (isoTimestamp: string) => void;
  onImportBackup: (
    data: Partial<FleetBackupData>,
    mode: 'replace' | 'merge',
    importedAt: string
  ) => void;
  onClearAllData: () => void;
  onNotify: (msg: string) => void;
  onCurrentUserUpdated: (user: SystemUser) => void;
  themeId: FleetThemeId;
  onThemeChange: (id: FleetThemeId) => void;
  authTokenForBackup?: string;
}

type SettingsTab = 'usuarios' | 'backup' | 'aparencia';
type BackupModuleKey = keyof FleetBackupData;
type RestoreMode = 'replace' | 'merge';

interface ModuleMeta {
  key: BackupModuleKey;
  label: string;
  description: string;
}

const BACKUP_MODULES: ModuleMeta[] = [
  {
    key: 'vehicles',
    label: 'Frota de Veículos',
    description: 'Placas, odômetro, intervalos preventivos, seguro e subfrota',
  },
  {
    key: 'drivers',
    label: 'Motoristas',
    description: 'Cadastros, CNH, vencimentos e fotos anexadas',
  },
  {
    key: 'records',
    label: 'Ordens de Serviço',
    description: 'Histórico completo de manutenções, oficinas e custos',
  },
  {
    key: 'parts',
    label: 'Estoque de Peças',
    description: 'SKUs, saldos atuais, estoque mínimo e custos unitários',
  },
  {
    key: 'partCategories',
    label: 'Categorias de Peças',
    description: 'Lista personalizada de categorias do almoxarifado',
  },
  {
    key: 'fines',
    label: 'Multas de Trânsito',
    description: 'Autos de infração, pontuações, valores e situações',
  },
];

interface StagedBackup {
  fileName: string;
  fileSizeBytes: number;
  exportedAt: string | null;
  data: Partial<FleetBackupData>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestampBR(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function isRecordArray(val: unknown): val is Record<string, unknown>[] {
  return (
    Array.isArray(val) &&
    val.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item))
  );
}

function parseBackupContent(rawText: string):
  | {
      ok: true;
      exportedAt: string | null;
      data: Partial<FleetBackupData>;
    }
  | {
      ok: false;
      error: string;
    } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'O arquivo selecionado não contém um JSON válido.',
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Estrutura de backup inválida. Selecione um arquivo exportado pelo sistema.',
    };
  }

  const root = parsed as Record<string, unknown>;
  const exportedAt = typeof root.exportedAt === 'string' ? root.exportedAt : null;

  const candidateData: Record<string, unknown> =
    typeof root.data === 'object' && root.data !== null && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;

  const data: Partial<FleetBackupData> = {};
  let foundAnyModule = false;

  if ('vehicles' in candidateData && candidateData.vehicles !== undefined) {
    if (!isRecordArray(candidateData.vehicles)) {
      return { ok: false, error: 'Lista de veículos inválida no arquivo de backup.' };
    }
    data.vehicles = candidateData.vehicles as unknown as Vehicle[];
    foundAnyModule = true;
  }

  if ('drivers' in candidateData && candidateData.drivers !== undefined) {
    if (!isRecordArray(candidateData.drivers)) {
      return { ok: false, error: 'Lista de motoristas inválida no arquivo de backup.' };
    }
    data.drivers = candidateData.drivers.map((d) => ({
      ...(d as unknown as Driver),
      photoUrl: sanitizeSafeImageDataUrl(d.photoUrl),
      cnhPhotoUrl: sanitizeSafeImageDataUrl(d.cnhPhotoUrl),
    }));
    foundAnyModule = true;
  }

  if ('records' in candidateData && candidateData.records !== undefined) {
    if (!isRecordArray(candidateData.records)) {
      return { ok: false, error: 'Lista de manutenções inválida no arquivo de backup.' };
    }
    data.records = candidateData.records as unknown as MaintenanceRecord[];
    foundAnyModule = true;
  }

  if ('parts' in candidateData && candidateData.parts !== undefined) {
    if (!isRecordArray(candidateData.parts)) {
      return { ok: false, error: 'Lista de peças inválida no arquivo de backup.' };
    }
    data.parts = candidateData.parts as unknown as InventoryPart[];
    foundAnyModule = true;
  }

  if ('partCategories' in candidateData && candidateData.partCategories !== undefined) {
    if (
      !Array.isArray(candidateData.partCategories) ||
      !candidateData.partCategories.every((c) => typeof c === 'string')
    ) {
      return { ok: false, error: 'Lista de categorias de peças inválida no arquivo de backup.' };
    }
    const cleanCategories = candidateData.partCategories
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    data.partCategories = cleanCategories;
    foundAnyModule = true;
  }

  if ('fines' in candidateData && candidateData.fines !== undefined) {
    if (!isRecordArray(candidateData.fines)) {
      return { ok: false, error: 'Lista de multas inválida no arquivo de backup.' };
    }
    data.fines = candidateData.fines as unknown as TrafficFine[];
    foundAnyModule = true;
  }

  if (!foundAnyModule) {
    return {
      ok: false,
      error:
        'Nenhum módulo reconhecido encontrado neste arquivo. Verifique se o JSON pertence ao FleetCare.',
    };
  }

  return { ok: true, exportedAt, data };
}

export function SettingsView({
  authToken,
  currentUser,
  vehicles,
  drivers,
  parts,
  partCategories,
  records,
  fines,
  lastBackupAt,
  onBackupExported,
  onImportBackup,
  onClearAllData,
  onNotify,
  onCurrentUserUpdated,
  themeId,
  onThemeChange,
}: SettingsViewProps) {
  const canManageUsers = currentUser.permissions.actions.canManageUsers;
  const canManageBackup = currentUser.permissions.actions.canManageBackup;

  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    canManageUsers ? 'usuarios' : 'backup'
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedModules, setSelectedModules] = useState<Record<BackupModuleKey, boolean>>({
    vehicles: true,
    drivers: true,
    records: true,
    parts: true,
    partCategories: true,
    fines: true,
  });

  const [dragActive, setDragActive] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [stagedBackup, setStagedBackup] = useState<StagedBackup | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('replace');
  const [confirmAction, setConfirmAction] = useState<'clear' | null>(null);
  const [cloudBackups, setCloudBackups] = useState<any[]>([]);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudPreview, setCloudPreview] = useState<any | null>(null);
  const loadCloud = useCallback(async () => {
    try {
      const res = await fetch('/api/fleet/backups', { headers: { Authorization: `Bearer ${authToken}` } });
      const data = await res.json();
      if (!res.ok) { setCloudError(data.error || 'Backup em nuvem indisponível.'); return; }
      setCloudError(null); setCloudBackups(data.backups || []);
    } catch { setCloudError('Falha ao conectar para listar backups em nuvem.'); }
  }, [authToken]);
  useEffect(() => { if (canManageBackup) void loadCloud(); }, [canManageBackup, loadCloud]);
  const createCloud = async (kind: 'manual'|'safety' = 'manual') => {
    setCloudBusy(true);
    try {
      const res = await fetch('/api/fleet/backups', { method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${authToken}`}, body: JSON.stringify({ label: kind==='safety' ? 'Segurança automática antes de importar' : 'Backup manual em nuvem', kind }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao criar backup em nuvem.');
      onNotify('Backup salvo na nuvem.'); await loadCloud(); return true;
    } catch (e:any) { setCloudError(e.message); onNotify(e.message); return false; } finally { setCloudBusy(false); }
  };
  const restoreCloud = async (backup:any) => {
    if (!window.confirm(`Restaurar o backup de ${formatTimestampBR(backup.createdAt)}? Um backup de segurança do estado atual será criado antes.`)) return;
    setCloudBusy(true);
    try {
      const res = await fetch(`/api/fleet/backups/${encodeURIComponent(backup.id)}/restore`, { method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${authToken}`}, body: JSON.stringify({mode:restoreMode}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao restaurar backup.');
      onNotify('Backup em nuvem restaurado. Recarregue a página para ver os dados.'); await loadCloud();
    } catch(e:any){ onNotify(e.message); } finally { setCloudBusy(false); }
  };
  const downloadCloud = async (backup:any) => {
    const res = await fetch(`/api/fleet/backups/${encodeURIComponent(backup.id)}`, { headers:{Authorization:`Bearer ${authToken}`} });
    const payload = await res.json(); if(!res.ok){ onNotify(payload.error||'Erro ao baixar backup.'); return; }
    const blob = new Blob([JSON.stringify({schema:'fleetcare-backup',version:1,exportedAt:backup.createdAt,data:payload.data},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`fleetcare-backup-nuvem-${backup.id}.json`; a.click(); URL.revokeObjectURL(url);
  };
  const deleteCloud = async (backup:any) => {
    if(!window.confirm('Excluir este backup em nuvem?')) return;
    const res=await fetch(`/api/fleet/backups/${encodeURIComponent(backup.id)}`,{method:'DELETE',headers:{Authorization:`Bearer ${authToken}`}});
    if(!res.ok){ const d=await res.json().catch(()=>({})); onNotify(d.error||'Erro ao excluir backup.'); return; }
    onNotify('Backup em nuvem excluído.'); await loadCloud();
  };

  const currentCounts: Record<BackupModuleKey, number> = useMemo(
    () => ({
      vehicles: vehicles.length,
      drivers: drivers.length,
      records: records.length,
      parts: parts.length,
      partCategories: partCategories.length,
      fines: fines.length,
    }),
    [vehicles.length, drivers.length, records.length, parts.length, partCategories.length, fines.length]
  );

  const totalCurrentItems = useMemo(
    () => Object.values(currentCounts).reduce((acc, n) => acc + n, 0),
    [currentCounts]
  );

  const selectedModuleCount = useMemo(
    () => Object.values(selectedModules).filter(Boolean).length,
    [selectedModules]
  );

  const exportPreviewPayload = useMemo(() => {
    const data: Partial<FleetBackupData> = {};
    if (selectedModules.vehicles) data.vehicles = vehicles;
    if (selectedModules.drivers) data.drivers = drivers;
    if (selectedModules.records) data.records = records;
    if (selectedModules.parts) data.parts = parts;
    if (selectedModules.partCategories) data.partCategories = partCategories;
    if (selectedModules.fines) data.fines = fines;

    const payload = {
      schema: 'fleetcare-backup' as const,
      version: 1,
      exportedAt: new Date().toISOString(),
      data,
    };
    const jsonString = JSON.stringify(payload, null, 2);
    const byteLength = new Blob([jsonString]).size;
    return { payload, byteLength };
  }, [selectedModules, vehicles, drivers, records, parts, partCategories, fines]);

  const toggleModule = (key: BackupModuleKey) => {
    setSelectedModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectAllModules = () => {
    setSelectedModules({
      vehicles: true,
      drivers: true,
      records: true,
      parts: true,
      partCategories: true,
      fines: true,
    });
  };

  const handleExportBackup = () => {
    if (selectedModuleCount === 0) return;

    const now = new Date();
    const exportedAt = now.toISOString();
    const payload:
      | FleetBackupPayload
      | {
          schema: 'fleetcare-backup';
          version: number;
          exportedAt: string;
          data: Partial<FleetBackupData>;
        } = {
      schema: 'fleetcare-backup',
      version: 1,
      exportedAt,
      data: exportPreviewPayload.payload.data,
    };

    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const pad = (n: number) => String(n).padStart(2, '0');
    const fileName = `fleetcare-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
      now.getDate()
    )}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;

    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onBackupExported(exportedAt);
  };

  const processFile = async (file: File) => {
    setImportError(null);

    if (!file.name.toLowerCase().endsWith('.json') && file.type && file.type !== 'application/json') {
      setImportError('Formato inválido. Selecione um arquivo com extensão .json.');
      return;
    }

    try {
      const text = await file.text();
      const result = parseBackupContent(text);
      if (!result.ok) {
        setImportError(result.error);
        setStagedBackup(null);
        return;
      }

      setStagedBackup({
        fileName: file.name,
        fileSizeBytes: file.size,
        exportedAt: result.exportedAt,
        data: result.data,
      });
    } catch {
      setImportError('Não foi possível ler o arquivo selecionado.');
      setStagedBackup(null);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleConfirmImport = async () => {
    if (!stagedBackup) return;
    await createCloud('safety');
    onImportBackup(stagedBackup.data, restoreMode, new Date().toISOString());
    setStagedBackup(null);
    setImportError(null);
  };

  const stagedTotalItems = useMemo(() => {
    if (!stagedBackup) return 0;
    return BACKUP_MODULES.reduce((acc, mod) => {
      const arr = stagedBackup.data[mod.key];
      return acc + (Array.isArray(arr) ? arr.length : 0);
    }, 0);
  }, [stagedBackup]);

  const effectiveTab: SettingsTab =
    activeTab === 'aparencia'
      ? 'aparencia'
      : activeTab === 'usuarios' && !canManageUsers
        ? 'backup'
        : activeTab === 'backup' && !canManageBackup && canManageUsers
          ? 'usuarios'
          : activeTab;

  return (
    <div className="space-y-6">
      {/* Sub-navigation Menu inside Configurações */}
      {(
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap items-center gap-1.5 w-fit">
          {canManageUsers && (
            <button
              type="button"
              onClick={() => setActiveTab('usuarios')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                effectiveTab === 'usuarios'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>Usuários</span>
            </button>
          )}
          {canManageBackup && (
            <button
              type="button"
              onClick={() => setActiveTab('backup')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                effectiveTab === 'backup'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <DatabaseBackup className="w-4 h-4" aria-hidden="true" />
              <span>Backup e Dados</span>
            </button>
          )}
          <button type="button" onClick={() => setActiveTab('aparencia')} className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${effectiveTab==='aparencia'?'bg-slate-900 dark:bg-blue-600 text-white':'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
            <Palette className="w-4 h-4" aria-hidden="true" /><span>Aparência/Tema</span>
          </button>
        </div>
      )}

      {effectiveTab === 'aparencia' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Aparência / Tema</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Escolha um dos cinco temas. A escolha fica salva neste aparelho e o botão claro/escuro continua funcionando.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
            {FLEET_THEMES.map(t=>(
              <button key={t.id} type="button" onClick={()=>onThemeChange(t.id)} className={`text-left rounded-xl border-2 p-4 min-h-[112px] ${themeId===t.id?'border-blue-600':'border-slate-200 dark:border-slate-700'}`} style={{background:t.bg,color:t.text}}>
                <div className="flex gap-2 mb-3"><span className="w-8 h-8 rounded" style={{background:t.panel,border:`2px solid ${t.accent}`}} /><span className="w-8 h-8 rounded" style={{background:t.accent}} /></div>
                <div className="font-semibold text-sm">{t.name}{themeId===t.id?' · ativo':''}</div>
                <div className="text-xs opacity-80 mt-1">{t.description}</div>
              </button>
            ))}
          </div>
        </section>
      )}
      {!canManageUsers && !canManageBackup && effectiveTab !== 'aparencia' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Seu perfil possui acesso apenas de visualização às configurações do sistema.
        </section>
      )}

      {effectiveTab === 'usuarios' && canManageUsers && (
        <UsersManagementTab
          authToken={authToken}
          currentUser={currentUser}
          onNotify={onNotify}
          onCurrentUserUpdated={onCurrentUserUpdated}
        />
      )}

      {effectiveTab === 'backup' && canManageBackup && (
        <div className="space-y-6">
          {/* Header & Overview */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Backup e Restauração de Dados
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                  Exporte todas as informações cadastradas no sistema em um único arquivo JSON para
                  armazenamento seguro ou importe um backup anterior para restaurar e transferir
                  dados.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                <span>
                  Registros ativos:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {totalCurrentItems}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Base estimada:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatBytes(exportPreviewPayload.byteLength)}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Último backup:{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {lastBackupAt ? formatTimestampBR(lastBackupAt) : 'Nenhum'}
                  </strong>
                </span>
              </div>
            </div>
          </section>

          {/* Main Two-Column Grid: Export & Import */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Export Backup */}
            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Exportar Backup
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Gera um arquivo JSON com todos os módulos selecionados, incluindo fotos de
                      CNH e motoristas.
                    </p>
                  </div>
                  {selectedModuleCount < BACKUP_MODULES.length && (
                    <button
                      type="button"
                      onClick={selectAllModules}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 whitespace-nowrap shrink-0"
                    >
                      Selecionar todos
                    </button>
                  )}
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-2">
                  {BACKUP_MODULES.map((mod) => {
                    const checked = selectedModules[mod.key];
                    const count = currentCounts[mod.key];
                    return (
                      <label
                        key={mod.key}
                        className="flex items-center justify-between gap-4 py-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/50 -mx-2 px-2 rounded-lg transition-colors"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleModule(mod.key)}
                            className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {mod.label}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {mod.description}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                          {count} {count === 1 ? 'item' : 'itens'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-5 mt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {selectedModuleCount} de {BACKUP_MODULES.length} módulos
                  </span>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatBytes(exportPreviewPayload.byteLength)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  disabled={selectedModuleCount === 0}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Exportar Backup (.json)</span>
                </button>
              </div>
            </section>

            {/* Import / Restore Backup */}
            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Importar Backup
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Carregue um arquivo de backup para visualizar os dados antes de aplicar no
                      sistema.
                    </p>
                  </div>
                  {stagedBackup && (
                    <button
                      type="button"
                      onClick={() => {
                        setStagedBackup(null);
                        setImportError(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Limpar seleção</span>
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {!stagedBackup ? (
                  <div className="mt-5 space-y-4">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => fileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      className={`border border-dashed rounded-xl px-6 py-10 text-center cursor-pointer transition-colors ${
                        dragActive
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/50 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="mx-auto w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 mb-3">
                        <Upload className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Arraste o arquivo de backup aqui ou clique para selecionar
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Apenas arquivos <span className="font-mono">.json</span> exportados pelo
                        sistema
                      </p>
                    </div>

                    {importError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 text-xs text-red-800 dark:text-red-300"
                      >
                        <AlertCircle
                          className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{importError}</span>
                      </div>
                    )}

                    <div className="pt-2 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        Como funciona a restauração
                      </div>
                      <ul className="space-y-1.5 text-slate-500 dark:text-slate-400">
                        <li className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                          <span>
                            Validação automática da estrutura antes de alterar qualquer dado.
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                          <span>
                            Pré-visualização comparando os registros atuais com o conteúdo do
                            backup.
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                          <span>
                            Opção de substituir toda a base ou mesclar apenas novos registros.
                          </span>
                        </li>
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    {/* Loaded File Metadata */}
                    <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-3 min-w-0">
                        <FileJson
                          className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {stagedBackup.fileName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {formatBytes(stagedBackup.fileSizeBytes)}
                            {stagedBackup.exportedAt
                              ? ` · Gerado em ${formatTimestampBR(stagedBackup.exportedAt)}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Válido</span>
                      </span>
                    </div>

                    {/* Module Comparison Table */}
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="text-left font-semibold px-3 py-2">Módulo</th>
                            <th className="text-right font-semibold px-3 py-2">Atual</th>
                            <th className="text-right font-semibold px-3 py-2">No Backup</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {BACKUP_MODULES.map((mod) => {
                            const incoming = stagedBackup.data[mod.key];
                            const included = Array.isArray(incoming);
                            return (
                              <tr
                                key={mod.key}
                                className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                              >
                                <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                                  {mod.label}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {currentCounts[mod.key]}
                                </td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums">
                                  {included ? (
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                                      {incoming.length}
                                    </span>
                                  ) : (
                                    <span className="font-sans text-slate-400 dark:text-slate-500">
                                      Não incluído
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Restore Mode Selector */}
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Modo de importação
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setRestoreMode('replace')}
                          className={`text-left p-3 rounded-lg border transition-colors ${
                            restoreMode === 'replace'
                              ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Substituir dados atuais
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Restaura exatamente o estado salvo nos módulos presentes no arquivo.
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestoreMode('merge')}
                          className={`text-left p-3 rounded-lg border transition-colors ${
                            restoreMode === 'merge'
                              ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Mesclar registros
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Mantém os dados atuais e adiciona apenas itens que ainda não existem.
                          </div>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {stagedBackup && (
                <div className="pt-5 mt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {stagedTotalItems} registros prontos para importação
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      Trocar arquivo
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmImport()}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>Confirmar Restauração</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>


          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div><h3 className="text-base font-semibold text-slate-900 dark:text-white">Backup em Nuvem</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Histórico salvo no Supabase. Restaurar cria antes um backup de segurança do estado atual.</p></div>
              <div className="flex gap-2">
                <button type="button" onClick={()=>void loadCloud()} className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"><RefreshCw className="w-4 h-4"/>Atualizar</button>
                <button type="button" disabled={cloudBusy} onClick={()=>void createCloud('manual')} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg disabled:opacity-50"><CloudUpload className="w-4 h-4"/>Salvar backup em nuvem agora</button>
              </div>
            </div>
            {cloudError && <div className="mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">{cloudError}</div>}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {cloudBackups.length===0 && !cloudError && <p className="py-6 text-sm text-slate-500">Nenhum backup em nuvem ainda.</p>}
              {cloudBackups.map((b:any)=>(
                <div key={b.id} className="py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{String(b.label || 'Backup')} {b.kind==='safety'?'· segurança':''}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{formatTimestampBR(b.createdAt)} · por {String(b.createdBy || '—')} · {Object.entries(b.counts||{}).map(([k,v])=>`${k}: ${String(v)}`).join(' · ')}</div>
                    {cloudPreview?.id===b.id && <div className="text-xs mt-2 text-slate-600 dark:text-slate-300">Pré-visualização: {String(Object.values(b.counts||{}).reduce((a:number,n:any)=>a+Number(n||0),0))} registros. Use Restaurar para aplicar com backup de segurança prévio.</div>}
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button type="button" onClick={()=>setCloudPreview(cloudPreview?.id===b.id?null:b)} className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg">Pré-visualizar</button>
                    <button type="button" onClick={()=>void downloadCloud(b)} className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg"><CloudDownload className="w-4 h-4"/>Baixar</button>
                    <button type="button" disabled={cloudBusy} onClick={()=>void restoreCloud(b)} className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-lg disabled:opacity-50">Restaurar</button>
                    <button type="button" onClick={()=>void deleteCloud(b)} className="px-3 py-2 text-xs text-red-600 border border-red-200 dark:border-red-900 rounded-lg">Excluir</button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Local Data Maintenance */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Manutenção da Base Local
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Opção para iniciar o sistema sem registros. Recomendamos exportar um backup antes de prosseguir.
              </p>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-2">
              {/* Clear All Data */}
              <div className="pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Limpar todos os cadastros
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Remove veículos, motoristas, manutenções, peças e multas cadastrados neste
                    navegador.
                  </div>
                </div>
                {confirmAction === 'clear' ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClearAllData();
                        setConfirmAction(null);
                      }}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 whitespace-nowrap shrink-0"
                    >
                      Confirmar limpeza
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmAction('clear')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-red-700 dark:text-red-400 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/70 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Limpar base de dados</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
