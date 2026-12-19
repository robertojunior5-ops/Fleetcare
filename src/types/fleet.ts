export type VehicleStatus = 'operacional' | 'manutencao' | 'inativo';

export type FuelType = 'Flex' | 'Diesel' | 'Gasolina' | 'Elétrico';

export interface Vehicle {
  id: string;
  plate: string;
  brand: string;
  model: string;
  year: number;
  engine: string;
  fuelType: FuelType;
  renavam: string;
  color: string;
  ownerDocument: string; // CNPJ/CPF
  insurance: string; // Seguro
  subFleet: string; // SubFrota
  tag: string; // TAG
  driver: string;
  currentKm: number;
  status: VehicleStatus;
  // Intervalos e últimas realizações de preventiva
  oilIntervalKm: number;
  lastOilKm: number;
  lastOilDate: string;
  sparkPlugIntervalKm: number;
  lastSparkPlugKm: number;
  lastSparkPlugDate: string;
  timingBeltIntervalKm: number;
  lastTimingBeltKm: number;
  lastTimingBeltDate: string;
  brakeIntervalKm: number;
  lastBrakeKm: number;
  lastBrakeDate: string;
  notes?: string;
}

export type DriverStatus = 'ativo' | 'ferias' | 'inativo';

export interface Driver {
  id: string;
  name: string;
  cpf: string;
  phone: string;
  cnhNumber: string;
  cnhCategory: string;
  cnhExpiry: string;
  status: DriverStatus;
  photoUrl?: string;
  cnhPhotoUrl?: string;
  notes?: string;
}

export type FineGravity = 'Leve' | 'Média' | 'Grave' | 'Gravíssima';
export type FineStatus = 'pendente' | 'paga' | 'em_recurso';

export interface TrafficFine {
  id: string;
  driverId: string;
  vehicleId: string;
  date: string;
  dueDate: string;
  autoNumber: string;
  infraction: string;
  gravity: FineGravity;
  points: number;
  amount: number;
  status: FineStatus;
  location: string;
  notes?: string;
}

export type MaintenanceCategory =
  | 'Troca de Óleo'
  | 'Velas de Ignição'
  | 'Correia Dentada'
  | 'Freios'
  | 'Filtros'
  | 'Pneus'
  | 'Elétrica'
  | 'Revisão Geral'
  | 'Corretiva';

export type MaintenanceType = 'Preventiva' | 'Corretiva';

export interface PartUsage {
  partId: string;
  partName: string;
  quantity: number;
  unitCost: number;
  unit: string;
  isCustom?: boolean;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  category: MaintenanceCategory;
  type: MaintenanceType;
  date: string; // YYYY-MM-DD
  odometerKm: number;
  workshop: string;
  technician: string;
  laborCost: number;
  partsCost: number;
  totalCost: number;
  partsUsed: PartUsage[];
  description: string;
}

export type PartCategory = string;

export const DEFAULT_PART_CATEGORIES: PartCategory[] = [
  'Lubrificantes',
  'Filtros',
  'Ignição',
  'Correias',
  'Freios',
  'Outros',
];

export type PartUnit = 'L' | 'un' | 'kit' | 'jogo';

export interface InventoryPart {
  id: string;
  sku: string;
  name: string;
  category: PartCategory;
  quantity: number;
  minQuantity: number;
  unit: PartUnit;
  unitCost: number;
  supplier?: string;
  lastRestockDate: string;
}

export type HealthState = 'em_dia' | 'atencao' | 'vencido' | 'na';

export interface PreventiveCheck {
  key: 'oil' | 'sparkPlug' | 'timingBelt' | 'brake';
  label: string;
  category: MaintenanceCategory;
  intervalKm: number;
  lastKm: number;
  lastDate: string;
  dueKm: number;
  remainingKm: number;
  progressPct: number;
  state: HealthState;
}

export type NavSection =
  | 'dashboard'
  | 'fleet'
  | 'drivers'
  | 'maintenance'
  | 'inventory'
  | 'fines'
  | 'reports'
  | 'settings';

export interface FleetBackupData {
  vehicles: Vehicle[];
  drivers: Driver[];
  parts: InventoryPart[];
  partCategories: PartCategory[];
  records: MaintenanceRecord[];
  fines: TrafficFine[];
}

export interface FleetBackupPayload {
  schema: 'fleetcare-backup';
  version: number;
  exportedAt: string;
  data: FleetBackupData;
}

export type UserRole = 'admin' | 'gestor' | 'operador' | 'visualizador';

export interface UserPermissions {
  sections: Record<NavSection, boolean>;
  actions: {
    canEdit: boolean;
    canDelete: boolean;
    canManageUsers: boolean;
    canManageBackup: boolean;
  };
}

export interface SystemUser {
  id: string;
  name: string;
  username: string;
  email?: string;
  authUserId?: string;
  role: UserRole;
  active: boolean;
  permissions: UserPermissions;
  createdAt: string;
  lastLoginAt?: string | null;
  isEnvAdmin?: boolean;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  gestor: 'Gestor de Frota',
  operador: 'Operador',
  visualizador: 'Visualizador',
};

export function createRolePresetPermissions(role: UserRole): UserPermissions {
  if (role === 'admin') {
    return {
      sections: {
        dashboard: true,
        fleet: true,
        drivers: true,
        maintenance: true,
        inventory: true,
        fines: true,
        reports: true,
        settings: true,
      },
      actions: {
        canEdit: true,
        canDelete: true,
        canManageUsers: true,
        canManageBackup: true,
      },
    };
  }
  if (role === 'gestor') {
    return {
      sections: {
        dashboard: true,
        fleet: true,
        drivers: true,
        maintenance: true,
        inventory: true,
        fines: true,
        reports: true,
        settings: false,
      },
      actions: {
        canEdit: true,
        canDelete: true,
        canManageUsers: false,
        canManageBackup: false,
      },
    };
  }
  if (role === 'operador') {
    return {
      sections: {
        dashboard: true,
        fleet: true,
        drivers: true,
        maintenance: true,
        inventory: true,
        fines: true,
        reports: false,
        settings: false,
      },
      actions: {
        canEdit: true,
        canDelete: false,
        canManageUsers: false,
        canManageBackup: false,
      },
    };
  }
  return {
    sections: {
      dashboard: true,
      fleet: true,
      drivers: true,
      maintenance: true,
      inventory: true,
      fines: true,
      reports: true,
      settings: false,
    },
    actions: {
      canEdit: false,
      canDelete: false,
      canManageUsers: false,
      canManageBackup: false,
    },
  };
}

