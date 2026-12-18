import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  INITIAL_DRIVERS,
  INITIAL_FINES,
  INITIAL_MAINTENANCE,
  INITIAL_PARTS,
  INITIAL_VEHICLES,
} from './data/seedData';
import {
  DEFAULT_PART_CATEGORIES,
  Driver,
  FineStatus,
  FleetBackupData,
  InventoryPart,
  MaintenanceCategory,
  MaintenanceRecord,
  NavSection,
  PartCategory,
  SystemUser,
  TrafficFine,
  Vehicle,
} from './types/fleet';
import {
  getPartStockState,
  getVehiclePreventiveChecks,
} from './utils/formatters';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { FleetView } from './components/FleetView';
import { DriversView } from './components/DriversView';
import { MaintenanceView } from './components/MaintenanceView';
import { InventoryView } from './components/InventoryView';
import { FinesView } from './components/FinesView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { MaintenanceModal } from './components/MaintenanceModal';
import { OdometerModal } from './components/OdometerModal';
import { DriverModal } from './components/DriverModal';

const STORAGE_KEYS = {
  vehicles: 'fleetcare_vehicles_v2',
  drivers: 'fleetcare_drivers_v1',
  parts: 'fleetcare_parts_v1',
  partCategories: 'fleetcare_part_categories_v1',
  records: 'fleetcare_records_v1',
  fines: 'fleetcare_fines_v1',
  lastBackup: 'fleetcare_last_backup_v1',
  theme: 'fleetcare_theme_v1',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const SECTION_ORDER: NavSection[] = [
  'dashboard',
  'fleet',
  'drivers',
  'maintenance',
  'inventory',
  'fines',
  'reports',
  'settings',
];

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = loadFromStorage<'light' | 'dark'>(STORAGE_KEYS.theme, 'light');
    return saved === 'dark' ? 'dark' : 'light';
  });

  // Auth session held strictly in React memory
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<SystemUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [supabaseSynced, setSupabaseSynced] = useState<boolean>(false);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [vehicles, setVehicles] = useState<Vehicle[]>(() =>
    loadFromStorage(STORAGE_KEYS.vehicles, INITIAL_VEHICLES)
  );
  const [drivers, setDrivers] = useState<Driver[]>(() =>
    loadFromStorage(STORAGE_KEYS.drivers, INITIAL_DRIVERS)
  );
  const [parts, setParts] = useState<InventoryPart[]>(() =>
    loadFromStorage(STORAGE_KEYS.parts, INITIAL_PARTS)
  );
  const [partCategories, setPartCategories] = useState<PartCategory[]>(() =>
    loadFromStorage(STORAGE_KEYS.partCategories, DEFAULT_PART_CATEGORIES)
  );
  const [records, setRecords] = useState<MaintenanceRecord[]>(() =>
    loadFromStorage(STORAGE_KEYS.records, INITIAL_MAINTENANCE)
  );
  const [fines, setFines] = useState<TrafficFine[]>(() =>
    loadFromStorage(STORAGE_KEYS.fines, INITIAL_FINES)
  );
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() =>
    loadFromStorage<string | null>(STORAGE_KEYS.lastBackup, null)
  );

  const [maintenanceModalState, setMaintenanceModalState] = useState<{
    open: boolean;
    vehicleId?: string;
    category?: MaintenanceCategory;
  }>({ open: false });

  const [driverModalState, setDriverModalState] = useState<{
    open: boolean;
    driver?: Driver;
  }>({ open: false });

  const [odometerVehicle, setOdometerVehicle] = useState<Vehicle | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const loggingOutRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme));
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    // Default to the normal login screen. Only show the first-admin setup
    // screen when the server confirms it (needsSetup === true); retry a few
    // times so a transient failure never sends an existing admin to setup.
    const checkStatus = async (attempt: number): Promise<void> => {
      try {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = (await res.json()) as { needsSetup?: boolean; hasAdmin?: boolean };
        if (!active) return;
        setNeedsSetup(data.needsSetup === true && data.hasAdmin !== true);
        setAuthReady(true);
      } catch {
        if (!active) return;
        if (attempt < 3) {
          window.setTimeout(() => void checkStatus(attempt + 1), 1200 * attempt);
          return;
        }
        setNeedsSetup(false);
        setAuthReady(true);
      }
    };
    void checkStatus(1);
    return () => {
      active = false;
    };
  }, []);

  // Hydrate fleet data from Supabase backend after login when configured
  const currentUserId = currentUser?.id ?? null;
  useEffect(() => {
    if (!authToken || !currentUserId) {
      setSupabaseSynced(false);
      return;
    }

    let active = true;
    fetch('/api/fleet/bootstrap', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => res.json())
      .then(
        (res: {
          configured?: boolean;
          schemaReady?: boolean;
          data?: FleetBackupData;
          error?: string;
        }) => {
          if (!active) return;
          if (res.configured && res.schemaReady && res.data) {
            setVehicles(res.data.vehicles);
            setDrivers(res.data.drivers);
            setParts(res.data.parts);
            setPartCategories(
              res.data.partCategories.length > 0
                ? res.data.partCategories
                : DEFAULT_PART_CATEGORIES
            );
            setRecords(res.data.records);
            setFines(res.data.fines);
            setSupabaseSynced(true);
          } else {
            setSupabaseSynced(false);
            if (res.configured && !res.schemaReady && res.error) {
              showToast(res.error);
            }
          }
        }
      )
      .catch(() => {
        if (active) setSupabaseSynced(false);
      });

    return () => {
      active = false;
    };
  }, [authToken, currentUserId, showToast]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.vehicles, JSON.stringify(vehicles));
    } catch {
      // Ignore storage quota errors
    }
  }, [vehicles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.drivers, JSON.stringify(drivers));
    } catch {
      // Ignore storage quota errors
    }
  }, [drivers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.parts, JSON.stringify(parts));
    } catch {
      // Ignore storage quota errors
    }
  }, [parts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.partCategories, JSON.stringify(partCategories));
    } catch {
      // Ignore storage quota errors
    }
  }, [partCategories]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(records));
    } catch {
      // Ignore storage quota errors
    }
  }, [records]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.fines, JSON.stringify(fines));
    } catch {
      // Ignore storage quota errors
    }
  }, [fines]);

  useEffect(() => {
    try {
      if (lastBackupAt) {
        localStorage.setItem(STORAGE_KEYS.lastBackup, JSON.stringify(lastBackupAt));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [lastBackupAt]);

  // Keep activeSection within the authenticated user's permitted tabs
  useEffect(() => {
    if (!currentUser) return;
    if (!currentUser.permissions.sections[activeSection]) {
      const firstPermitted = SECTION_ORDER.find(
        (sec) => currentUser.permissions.sections[sec]
      );
      if (firstPermitted) {
        setActiveSection(firstPermitted);
      }
    }
  }, [currentUser, activeSection]);

  const persistToSupabase = useCallback(
    async (
      endpoint: string,
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      body?: unknown
    ) => {
      if (!supabaseSynced || !authToken) return;
      try {
        const res = await fetch(endpoint, {
          method,
          headers: {
            Authorization: `Bearer ${authToken}`,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          showToast(payload.error || 'Falha ao sincronizar alteração no Supabase.');
        }
      } catch {
        showToast('Erro de conexão ao sincronizar alteração com o Supabase.');
      }
    },
    [supabaseSynced, authToken, showToast]
  );

  const handleAuthenticated = (token: string, user: SystemUser, warning?: string) => {
    setAuthToken(token);
    setCurrentUser(user);
    setNeedsSetup(false);
    const firstPermitted = SECTION_ORDER.find((sec) => user.permissions.sections[sec]);
    setActiveSection(firstPermitted ?? 'dashboard');
    showToast(warning ? warning : `Bem-vindo, ${user.name}.`);
  };

  const handleLogout = async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    const tokenToRevoke = authToken;

    setAuthToken(null);
    setCurrentUser(null);
    setSupabaseSynced(false);
    setMaintenanceModalState({ open: false });
    setDriverModalState({ open: false });
    setOdometerVehicle(null);
    setMobileMenuOpen(false);

    try {
      if (tokenToRevoke) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenToRevoke}` },
        }).catch(() => {});
      }
      const res = await fetch('/api/auth/status');
      const data = (await res.json()) as { needsSetup?: boolean };
      setNeedsSetup(Boolean(data.needsSetup));
    } catch {
      setNeedsSetup(false);
    } finally {
      loggingOutRef.current = false;
    }
  };

  const alertCount = useMemo(() => {
    let count = 0;
    vehicles
      .filter((v) => v.status !== 'inativo')
      .forEach((v) => {
        getVehiclePreventiveChecks(v).forEach((chk) => {
          if (chk.state === 'vencido' || chk.state === 'atencao') count += 1;
        });
      });
    return count;
  }, [vehicles]);

  const lowStockCount = useMemo(
    () => parts.filter((p) => getPartStockState(p) !== 'adequado').length,
    [parts]
  );

  const pendingFinesCount = useMemo(
    () => fines.filter((f) => f.status === 'pendente').length,
    [fines]
  );

  const canEdit = Boolean(currentUser?.permissions.actions.canEdit);
  const canDelete = Boolean(currentUser?.permissions.actions.canDelete);

  const handleSaveMaintenance = (
    newRecord: MaintenanceRecord,
    deductions: { partId: string; quantity: number }[]
  ) => {
    if (!canEdit) return;
    setRecords((prev) => [newRecord, ...prev]);

    if (deductions.length > 0) {
      setParts((prev) =>
        prev.map((part) => {
          const ded = deductions.find((d) => d.partId === part.id);
          if (!ded) return part;
          return {
            ...part,
            quantity: Math.max(0, part.quantity - ded.quantity),
          };
        })
      );
    }

    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id !== newRecord.vehicleId) return v;
        const updated: Vehicle = {
          ...v,
          currentKm: Math.max(v.currentKm, newRecord.odometerKm),
        };

        if (newRecord.category === 'Troca de Óleo') {
          updated.lastOilKm = newRecord.odometerKm;
          updated.lastOilDate = newRecord.date;
        } else if (newRecord.category === 'Velas de Ignição') {
          updated.lastSparkPlugKm = newRecord.odometerKm;
          updated.lastSparkPlugDate = newRecord.date;
        } else if (newRecord.category === 'Correia Dentada') {
          updated.lastTimingBeltKm = newRecord.odometerKm;
          updated.lastTimingBeltDate = newRecord.date;
        } else if (newRecord.category === 'Freios') {
          updated.lastBrakeKm = newRecord.odometerKm;
          updated.lastBrakeDate = newRecord.date;
        } else if (newRecord.category === 'Revisão Geral') {
          updated.lastOilKm = newRecord.odometerKm;
          updated.lastOilDate = newRecord.date;
          updated.lastBrakeKm = newRecord.odometerKm;
          updated.lastBrakeDate = newRecord.date;
        }

        return updated;
      })
    );

    setMaintenanceModalState({ open: false });
    void persistToSupabase('/api/fleet/maintenance', 'POST', {
      record: newRecord,
      deductions,
    });
    showToast('Ordem de serviço registrada e estoque atualizado.');
  };

  const handleDeleteRecord = (recordId: string) => {
    if (!canDelete) return;
    setRecords((prev) => prev.filter((r) => r.id !== recordId));
    void persistToSupabase(`/api/fleet/maintenance/${encodeURIComponent(recordId)}`, 'DELETE');
    showToast('Ordem de serviço removida do histórico.');
  };

  const handleSaveVehicle = (vehicle: Vehicle, isNew: boolean) => {
    if (!canEdit) return;
    setVehicles((prev) =>
      isNew ? [vehicle, ...prev] : prev.map((v) => (v.id === vehicle.id ? vehicle : v))
    );
    void persistToSupabase(`/api/fleet/vehicles/${encodeURIComponent(vehicle.id)}`, 'PUT', vehicle);
    showToast(isNew ? `Veículo ${vehicle.plate} cadastrado.` : `Veículo ${vehicle.plate} atualizado.`);
  };

  const handleDeleteVehicle = (vehicleId: string) => {
    if (!canDelete) return;
    const target = vehicles.find((v) => v.id === vehicleId);
    setVehicles((prev) => prev.filter((v) => v.id !== vehicleId));
    void persistToSupabase(`/api/fleet/vehicles/${encodeURIComponent(vehicleId)}`, 'DELETE');
    showToast(`Veículo ${target?.plate ?? ''} removido.`);
  };

  const handleSaveDriver = (driver: Driver, isNew: boolean) => {
    if (!canEdit) return;
    setDrivers((prev) =>
      isNew ? [driver, ...prev] : prev.map((d) => (d.id === driver.id ? driver : d))
    );
    setDriverModalState({ open: false });
    void persistToSupabase(`/api/fleet/drivers/${encodeURIComponent(driver.id)}`, 'PUT', driver);
    showToast(isNew ? `Motorista ${driver.name} cadastrado.` : `Motorista ${driver.name} atualizado.`);
  };

  const handleDeleteDriver = (driverId: string) => {
    if (!canDelete) return;
    const target = drivers.find((d) => d.id === driverId);
    setDrivers((prev) => prev.filter((d) => d.id !== driverId));
    void persistToSupabase(`/api/fleet/drivers/${encodeURIComponent(driverId)}`, 'DELETE');
    showToast(`Motorista ${target?.name ?? ''} removido.`);
  };

  const handleUpdateOdometer = (vehicleId: string, newKm: number) => {
    if (!canEdit) return;
    setVehicles((prev) =>
      prev.map((v) => (v.id === vehicleId ? { ...v, currentKm: newKm } : v))
    );
    setOdometerVehicle(null);
    void persistToSupabase(
      `/api/fleet/vehicles/${encodeURIComponent(vehicleId)}/odometer`,
      'PATCH',
      { currentKm: newKm }
    );
    showToast('Odômetro atualizado com sucesso.');
  };

  const handleSavePart = (part: InventoryPart, isNew: boolean) => {
    if (!canEdit) return;
    setParts((prev) =>
      isNew ? [part, ...prev] : prev.map((p) => (p.id === part.id ? part : p))
    );
    void persistToSupabase(`/api/fleet/parts/${encodeURIComponent(part.id)}`, 'PUT', part);
    showToast(isNew ? 'Peça adicionada ao estoque.' : 'Cadastro de peça atualizado.');
  };

  const handleRestockPart = (partId: string, addQty: number, newUnitCost: number) => {
    if (!canEdit) return;
    const today = new Date().toISOString().slice(0, 10);
    setParts((prev) =>
      prev.map((p) =>
        p.id === partId
          ? {
              ...p,
              quantity: p.quantity + addQty,
              unitCost: newUnitCost,
              lastRestockDate: today,
            }
          : p
      )
    );
    void persistToSupabase(`/api/fleet/parts/${encodeURIComponent(partId)}/restock`, 'PATCH', {
      addQty,
      unitCost: newUnitCost,
      lastRestockDate: today,
    });
    showToast('Entrada de estoque confirmada.');
  };

  const handleDeletePart = (partId: string) => {
    if (!canDelete) return;
    setParts((prev) => prev.filter((p) => p.id !== partId));
    void persistToSupabase(`/api/fleet/parts/${encodeURIComponent(partId)}`, 'DELETE');
    showToast('Peça removida do catálogo.');
  };

  const handleAddPartCategory = (categoryName: string) => {
    if (!canEdit) return;
    const trimmed = categoryName.trim();
    if (!trimmed) return;
    setPartCategories((prev) => {
      if (prev.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return prev;
      return [...prev, trimmed];
    });
    void persistToSupabase('/api/fleet/part-categories', 'POST', { name: trimmed });
    showToast(`Categoria "${trimmed}" adicionada.`);
  };

  const handleDeletePartCategory = (categoryName: string) => {
    if (!canEdit && !canDelete) return;
    if (partCategories.length <= 1) return;
    const remaining = partCategories.filter((c) => c !== categoryName);
    const fallbackCategory = remaining.includes('Outros') ? 'Outros' : remaining[0];
    setPartCategories(remaining);
    setParts((prev) =>
      prev.map((p) => (p.category === categoryName ? { ...p, category: fallbackCategory } : p))
    );
    void persistToSupabase(
      `/api/fleet/part-categories/${encodeURIComponent(categoryName)}`,
      'DELETE',
      { fallbackCategory }
    );
    showToast(`Categoria "${categoryName}" removida.`);
  };

  const handleSaveFine = (fine: TrafficFine, isNew: boolean) => {
    if (!canEdit) return;
    setFines((prev) =>
      isNew ? [fine, ...prev] : prev.map((f) => (f.id === fine.id ? fine : f))
    );
    void persistToSupabase(`/api/fleet/fines/${encodeURIComponent(fine.id)}`, 'PUT', fine);
    showToast(isNew ? `Multa ${fine.autoNumber} cadastrada.` : `Multa ${fine.autoNumber} atualizada.`);
  };

  const handleDeleteFine = (fineId: string) => {
    if (!canDelete) return;
    setFines((prev) => prev.filter((f) => f.id !== fineId));
    void persistToSupabase(`/api/fleet/fines/${encodeURIComponent(fineId)}`, 'DELETE');
    showToast('Multa removida do sistema.');
  };

  const handleUpdateFineStatus = (fineId: string, status: FineStatus) => {
    if (!canEdit) return;
    setFines((prev) =>
      prev.map((f) => (f.id === fineId ? { ...f, status } : f))
    );
    void persistToSupabase(`/api/fleet/fines/${encodeURIComponent(fineId)}/status`, 'PATCH', {
      status,
    });
    showToast('Situação da multa atualizada.');
  };

  const handleResetDemo = () => {
    if (!currentUser?.permissions.actions.canManageBackup) return;
    const demoData: FleetBackupData = {
      vehicles: INITIAL_VEHICLES,
      drivers: INITIAL_DRIVERS,
      parts: INITIAL_PARTS,
      partCategories: DEFAULT_PART_CATEGORIES,
      records: INITIAL_MAINTENANCE,
      fines: INITIAL_FINES,
    };
    setVehicles(demoData.vehicles);
    setDrivers(demoData.drivers);
    setParts(demoData.parts);
    setPartCategories(demoData.partCategories);
    setRecords(demoData.records);
    setFines(demoData.fines);
    void persistToSupabase('/api/fleet/sync', 'PUT', { mode: 'replace', data: demoData });
    showToast('Dados iniciais da frota restaurados.');
  };

  const handleClearAllData = () => {
    if (!currentUser?.permissions.actions.canManageBackup) return;
    const emptyData: FleetBackupData = {
      vehicles: [],
      drivers: [],
      parts: [],
      partCategories: DEFAULT_PART_CATEGORIES,
      records: [],
      fines: [],
    };
    setVehicles([]);
    setDrivers([]);
    setParts([]);
    setPartCategories(DEFAULT_PART_CATEGORIES);
    setRecords([]);
    setFines([]);
    void persistToSupabase('/api/fleet/sync', 'PUT', { mode: 'replace', data: emptyData });
    showToast('Todos os cadastros foram limpos.');
  };

  const handleBackupExported = (isoTimestamp: string) => {
    setLastBackupAt(isoTimestamp);
    showToast('Backup completo exportado em JSON.');
  };

  const handleImportBackup = (
    incoming: Partial<FleetBackupData>,
    mode: 'replace' | 'merge',
    importedAt: string
  ) => {
    if (!currentUser?.permissions.actions.canManageBackup) return;
    const mergeById = <T extends { id: string }>(current: T[], next: T[]): T[] => {
      const existingIds = new Set(current.map((item) => item.id));
      const newItems = next.filter((item) => item.id && !existingIds.has(item.id));
      return [...current, ...newItems];
    };

    if (incoming.vehicles) {
      setVehicles((prev) =>
        mode === 'replace' ? incoming.vehicles! : mergeById(prev, incoming.vehicles!)
      );
    }
    if (incoming.drivers) {
      setDrivers((prev) =>
        mode === 'replace' ? incoming.drivers! : mergeById(prev, incoming.drivers!)
      );
    }
    if (incoming.parts) {
      setParts((prev) =>
        mode === 'replace' ? incoming.parts! : mergeById(prev, incoming.parts!)
      );
    }
    if (incoming.partCategories && incoming.partCategories.length > 0) {
      setPartCategories((prev) => {
        if (mode === 'replace') return incoming.partCategories!;
        const seen = new Set(prev.map((c) => c.toLowerCase()));
        const additions = incoming.partCategories!.filter((c) => !seen.has(c.toLowerCase()));
        return [...prev, ...additions];
      });
    }
    if (incoming.records) {
      setRecords((prev) =>
        mode === 'replace' ? incoming.records! : mergeById(prev, incoming.records!)
      );
    }
    if (incoming.fines) {
      setFines((prev) =>
        mode === 'replace' ? incoming.fines! : mergeById(prev, incoming.fines!)
      );
    }

    setLastBackupAt(importedAt);
    void persistToSupabase('/api/fleet/sync', 'PUT', { mode, data: incoming });
    showToast(
      mode === 'replace'
        ? 'Backup restaurado com sucesso.'
        : 'Registros do backup mesclados com sucesso.'
    );
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500 dark:text-slate-400">
        Verificando acesso ao sistema...
      </div>
    );
  }

  if (!currentUser || !authToken) {
    return (
      <LoginView
        needsSetup={needsSetup}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        allowedSections={currentUser.permissions.sections}
        currentUser={currentUser}
        alertCount={alertCount}
        lowStockCount={lowStockCount}
        pendingFinesCount={pendingFinesCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={() => void handleLogout()}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && currentUser.permissions.sections.dashboard && (
            <DashboardView
              vehicles={vehicles}
              drivers={drivers}
              records={records}
              parts={parts}
              fines={fines}
              theme={theme}
              allowedSections={currentUser.permissions.sections}
              canEdit={canEdit}
              onToggleTheme={setTheme}
              onQuickMaintenance={(vehicleId, category) =>
                setMaintenanceModalState({ open: true, vehicleId, category })
              }
              onUpdateOdometer={(v) => setOdometerVehicle(v)}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'fleet' && currentUser.permissions.sections.fleet && (
            <FleetView
              vehicles={vehicles}
              drivers={drivers}
              records={records}
              canEdit={canEdit}
              canDelete={canDelete}
              onSaveVehicle={handleSaveVehicle}
              onDeleteVehicle={handleDeleteVehicle}
              onUpdateOdometer={(v) => setOdometerVehicle(v)}
              onQuickMaintenance={(vehicleId, category) =>
                setMaintenanceModalState({ open: true, vehicleId, category })
              }
              onOpenNewDriver={() => setDriverModalState({ open: true })}
            />
          )}

          {activeSection === 'drivers' && currentUser.permissions.sections.drivers && (
            <DriversView
              drivers={drivers}
              fines={fines}
              canEdit={canEdit}
              canDelete={canDelete}
              onAddDriver={() => setDriverModalState({ open: true })}
              onEditDriver={(driver) => setDriverModalState({ open: true, driver })}
              onDeleteDriver={handleDeleteDriver}
            />
          )}

          {activeSection === 'maintenance' && currentUser.permissions.sections.maintenance && (
            <MaintenanceView
              records={records}
              vehicles={vehicles}
              canEdit={canEdit}
              canDelete={canDelete}
              onNewMaintenance={() => setMaintenanceModalState({ open: true })}
              onDeleteRecord={handleDeleteRecord}
            />
          )}

          {activeSection === 'inventory' && currentUser.permissions.sections.inventory && (
            <InventoryView
              parts={parts}
              categories={partCategories}
              canEdit={canEdit}
              canDelete={canDelete}
              onSavePart={handleSavePart}
              onRestockPart={handleRestockPart}
              onDeletePart={handleDeletePart}
              onAddCategory={handleAddPartCategory}
              onDeleteCategory={handleDeletePartCategory}
            />
          )}

          {activeSection === 'fines' && currentUser.permissions.sections.fines && (
            <FinesView
              fines={fines}
              drivers={drivers}
              vehicles={vehicles}
              canEdit={canEdit}
              canDelete={canDelete}
              onSaveFine={handleSaveFine}
              onDeleteFine={handleDeleteFine}
              onUpdateFineStatus={handleUpdateFineStatus}
              onOpenNewDriver={() => setDriverModalState({ open: true })}
            />
          )}

          {activeSection === 'reports' && currentUser.permissions.sections.reports && (
            <ReportsView records={records} vehicles={vehicles} />
          )}

          {activeSection === 'settings' && currentUser.permissions.sections.settings && (
            <SettingsView
              authToken={authToken}
              currentUser={currentUser}
              vehicles={vehicles}
              drivers={drivers}
              parts={parts}
              partCategories={partCategories}
              records={records}
              fines={fines}
              lastBackupAt={lastBackupAt}
              onBackupExported={handleBackupExported}
              onImportBackup={handleImportBackup}
              onResetDemo={handleResetDemo}
              onClearAllData={handleClearAllData}
              onNotify={showToast}
              onCurrentUserUpdated={setCurrentUser}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {maintenanceModalState.open && canEdit && (
        <MaintenanceModal
          vehicles={vehicles}
          parts={parts}
          initialVehicleId={maintenanceModalState.vehicleId}
          initialCategory={maintenanceModalState.category}
          onClose={() => setMaintenanceModalState({ open: false })}
          onSave={handleSaveMaintenance}
        />
      )}

      {driverModalState.open && canEdit && (
        <DriverModal
          initialDriver={driverModalState.driver}
          onClose={() => setDriverModalState({ open: false })}
          onSave={handleSaveDriver}
        />
      )}

      {odometerVehicle && canEdit && (
        <OdometerModal
          vehicle={odometerVehicle}
          onClose={() => setOdometerVehicle(null)}
          onSave={handleUpdateOdometer}
        />
      )}

      {/* Non-blocking Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium rounded-lg shadow-lg border border-slate-800 dark:border-slate-700"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
