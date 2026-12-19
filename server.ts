import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  Driver,
  FineStatus,
  FleetBackupData,
  InventoryPart,
  MaintenanceRecord,
  NavSection,
  SystemUser,
  TrafficFine,
  UserPermissions,
  UserRole,
  Vehicle,
} from './src/types/fleet.ts';
import {
  addPartCategoryInSupabase,
  completeSupabasePasswordRecovery,
  createMaintenanceInSupabase,
  createOfficialSupabaseAuthUser,
  deleteDriverInSupabase,
  deleteFineInSupabase,
  deleteMaintenanceInSupabase,
  deleteOfficialSupabaseAuthUser,
  deletePartCategoryInSupabase,
  deletePartInSupabase,
  deleteVehicleInSupabase,
  fetchFleetBootstrap,
  getSupabaseConfig,
  hasAnyOfficialSupabaseAuthUser,
  isNetworkFetchError,
  restockPartInSupabase,
  sendSupabasePasswordRecoveryEmail,
  syncFleetDataInSupabase,
  tryDeleteSupabaseUser,
  tryInsertSupabaseUser,
  tryLoadSupabaseUsers,
  tryUpdateSupabaseUser,
  updateFineStatusInSupabase,
  updateOfficialSupabaseAuthUser,
  updateVehicleOdometerInSupabase,
  upsertDriverInSupabase,
  upsertFineInSupabase,
  upsertPartInSupabase,
  upsertVehicleInSupabase,
  verifyPasswordViaSupabaseAuth,
  verifySupabaseConnection,
  createCloudBackup,
  listCloudBackups,
  getCloudBackup,
  deleteCloudBackup,
  type StoredUserRecord,
} from './server/supabase.ts';

interface TokenPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: SystemUser;
  authTokenId?: string;
  authTokenExp?: number;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(process.cwd(), '.data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_SECONDS = 60 * 60 * 8; // 8 hours
const revokedTokens = new Map<string, number>(); // jti -> expSec
const userMinTokenIat = new Map<string, number>(); // userId -> epochSec

const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_MAX_FAILURES = 10;
const loginFailures = new Map<string, { count: number; resetAt: number }>();

const NAV_SECTIONS: NavSection[] = [
  'dashboard',
  'fleet',
  'drivers',
  'maintenance',
  'inventory',
  'fines',
  'reports',
  'settings',
];

const VALID_ROLES: UserRole[] = ['admin', 'gestor', 'operador', 'visualizador'];
const VALID_FINE_STATUSES: FineStatus[] = ['pendente', 'paga', 'em_recurso'];
const VALID_FINE_GRAVITIES: TrafficFine['gravity'][] = ['Leve', 'Média', 'Grave', 'Gravíssima'];
const VALID_VEHICLE_STATUSES: Vehicle['status'][] = ['operacional', 'manutencao', 'inativo'];
const VALID_FUEL_TYPES: Vehicle['fuelType'][] = ['Flex', 'Diesel', 'Gasolina', 'Elétrico'];
const VALID_DRIVER_STATUSES: Driver['status'][] = ['ativo', 'ferias', 'inativo'];
const VALID_PART_UNITS: InventoryPart['unit'][] = ['L', 'un', 'kit', 'jogo'];
const VALID_MAINT_TYPES: MaintenanceRecord['type'][] = ['Preventiva', 'Corretiva'];

const FULL_PERMISSIONS: UserPermissions = {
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

function getEnvAdminPasscode(): string {
  return (process.env.FLEETCARE_ADMIN_PASSCODE ?? '').trim();
}

function timingSafeEqualText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const usedSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { hash: derived, salt: usedSalt };
}

function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function loadLocalUsers(): StoredUserRecord[] {
  try {
    if (!fs.existsSync(USERS_FILE)) return [];
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as StoredUserRecord[];
  } catch {
    return [];
  }
}

function saveLocalUsers(users: StoredUserRecord[]): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const tempPath = `${USERS_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(users, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, USERS_FILE);
}

async function getAllUsers(): Promise<{ users: StoredUserRecord[]; storage: 'supabase' | 'local' }> {
  try {
    const res = await tryLoadSupabaseUsers();
    if (res.mode === 'supabase') {
      return { users: res.data, storage: 'supabase' };
    }
  } catch (err) {
    console.warn('Falha ao consultar fleet_users no Supabase, usando fallback local:', err);
  }
  return { users: loadLocalUsers(), storage: 'local' };
}

async function persistCreatedUser(user: StoredUserRecord, localUsers: StoredUserRecord[]): Promise<void> {
  const savedInSupabase = await tryInsertSupabaseUser(user).catch(() => false);
  if (!savedInSupabase) {
    saveLocalUsers([...localUsers, user]);
  }
}

async function persistUpdatedUser(
  user: StoredUserRecord,
  allUsers: StoredUserRecord[],
  storage: 'supabase' | 'local'
): Promise<void> {
  if (storage === 'supabase') {
    const ok = await tryUpdateSupabaseUser(user).catch(() => false);
    if (ok) return;
  }
  const next = allUsers.map((u) => (u.id === user.id ? user : u));
  saveLocalUsers(next);
}

async function persistDeletedUser(
  userId: string,
  allUsers: StoredUserRecord[],
  storage: 'supabase' | 'local'
): Promise<void> {
  if (storage === 'supabase') {
    const ok = await tryDeleteSupabaseUser(userId).catch(() => false);
    if (ok) return;
  }
  saveLocalUsers(allUsers.filter((u) => u.id !== userId));
}

function sanitizeUser(record: StoredUserRecord): SystemUser {
  const { passwordHash: _h, passwordSalt: _s, ...publicUser } = record;
  return publicUser;
}

function sanitizePermissions(input: unknown): UserPermissions | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const obj = input as Record<string, unknown>;
  const rawSections =
    typeof obj.sections === 'object' && obj.sections !== null && !Array.isArray(obj.sections)
      ? (obj.sections as Record<string, unknown>)
      : null;
  const rawActions =
    typeof obj.actions === 'object' && obj.actions !== null && !Array.isArray(obj.actions)
      ? (obj.actions as Record<string, unknown>)
      : null;

  if (!rawSections || !rawActions) return null;

  const sections = {} as Record<NavSection, boolean>;
  for (const sec of NAV_SECTIONS) {
    sections[sec] = Boolean(rawSections[sec]);
  }

  const canManageUsers = Boolean(rawActions.canManageUsers);
  const canManageBackup = Boolean(rawActions.canManageBackup);
  if (canManageUsers || canManageBackup) {
    sections.settings = true;
  }

  const hasAnySection = NAV_SECTIONS.some((sec) => sections[sec]);
  if (!hasAnySection) {
    sections.dashboard = true;
  }

  return {
    sections,
    actions: {
      canEdit: Boolean(rawActions.canEdit),
      canDelete: Boolean(rawActions.canDelete),
      canManageUsers,
      canManageBackup,
    },
  };
}

function signToken(userId: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: userId,
    jti: crypto.randomBytes(16).toString('hex'),
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${signature}`;
}

function revokeToken(jti: string, expSec: number): void {
  const nowSec = Math.floor(Date.now() / 1000);
  if (revokedTokens.size > 500) {
    for (const [k, exp] of revokedTokens.entries()) {
      if (exp <= nowSec) revokedTokens.delete(k);
    }
  }
  revokedTokens.set(jti, expSec);
}

function getLoginAttemptKey(req: Request, identifier: string): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return `${ip}|${identifier}`;
}

function isLoginRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (now > entry.resetAt) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  if (loginFailures.size > 1000) {
    for (const [k, v] of loginFailures.entries()) {
      if (now > v.resetAt) loginFailures.delete(k);
    }
  }
  const existing = loginFailures.get(key);
  if (!existing || now > existing.resetAt) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function clearLoginFailures(key: string): void {
  loginFailures.delete(key);
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.iat !== 'number' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (revokedTokens.has(payload.jti)) return null;
    const minIat = userMinTokenIat.get(payload.sub);
    if (minIat && payload.iat < minIat) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function buildEnvAdminUser(): SystemUser {
  return {
    id: 'env-admin',
    name: 'Administrador do Sistema',
    username: 'admin',
    role: 'admin',
    active: true,
    permissions: FULL_PERMISSIONS,
    createdAt: new Date().toISOString(),
    isEnvAdmin: true,
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
      return;
    }

    if (payload.sub === 'env-admin') {
      if (!getEnvAdminPasscode()) {
        res.status(401).json({ error: 'Sessão administrativa expirada.' });
        return;
      }
      req.authUser = buildEnvAdminUser();
      req.authTokenId = payload.jti;
      req.authTokenExp = payload.exp;
      next();
      return;
    }

    const { users } = await getAllUsers();
    const found = users.find((u) => u.id === payload.sub);
    if (!found || !found.active) {
      res.status(401).json({ error: 'Usuário inativo ou não encontrado.' });
      return;
    }

    req.authUser = sanitizeUser(found);
    req.authTokenId = payload.jti;
    req.authTokenExp = payload.exp;
    next();
  } catch {
    res.status(500).json({ error: 'Erro interno ao validar autenticação.' });
  }
}

function requireUserAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser?.permissions.actions.canManageUsers) {
    res.status(403).json({ error: 'Sem permissão para gerenciar usuários.' });
    return;
  }
  next();
}

function requireEdit(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser?.permissions.actions.canEdit) {
    res.status(403).json({ error: 'Sem permissão para cadastrar ou editar registros.' });
    return;
  }
  next();
}

function requireDelete(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser?.permissions.actions.canDelete) {
    res.status(403).json({ error: 'Sem permissão para excluir registros.' });
    return;
  }
  next();
}

function requireEditOrDelete(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser?.permissions.actions.canEdit && !req.authUser?.permissions.actions.canDelete) {
    res.status(403).json({ error: 'Sem permissão para esta operação.' });
    return;
  }
  next();
}

function requireBackup(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser?.permissions.actions.canManageBackup) {
    res.status(403).json({ error: 'Sem permissão para gerenciar backup ou restaurar a base.' });
    return;
  }
  next();
}

function requireSection(section: NavSection) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser?.permissions.sections[section]) {
      res.status(403).json({ error: 'Seu perfil não possui acesso a este módulo.' });
      return;
    }
    next();
  };
}

function normalizeUsername(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isValidUsername(username: string): boolean {
  return username.length >= 3 && username.length <= 80 && /^[a-z0-9._@-]+$/.test(username);
}

function isValidEmail(email: string): boolean {
  return email.length >= 5 && email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidEntityId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 120 &&
    !trimmed.includes('..') &&
    !trimmed.includes('/') &&
    !trimmed.includes('\\')
  );
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function sanitizeText(val: unknown, maxLen = 200): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeOptionalText(val: unknown, maxLen = 1000): string | undefined {
  const s = sanitizeText(val, maxLen);
  return s ? s : undefined;
}

function sanitizeNonNegativeNumber(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

function sanitizeSafeImageDataUrl(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 2_500_000) return undefined;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function sanitizeVehiclePayload(id: string, raw: Record<string, unknown>): Vehicle | null {
  const plate = sanitizeText(raw.plate, 20);
  const brand = sanitizeText(raw.brand, 60);
  const model = sanitizeText(raw.model, 80);
  if (!plate || !brand || !model) return null;

  const year = Math.round(sanitizeNonNegativeNumber(raw.year, 2024));
  const fuelType = VALID_FUEL_TYPES.includes(raw.fuelType as Vehicle['fuelType'])
    ? (raw.fuelType as Vehicle['fuelType'])
    : 'Flex';
  const status = VALID_VEHICLE_STATUSES.includes(raw.status as Vehicle['status'])
    ? (raw.status as Vehicle['status'])
    : 'operacional';

  return {
    id,
    plate,
    brand,
    model,
    year: year >= 1950 && year <= 2100 ? year : 2024,
    engine: sanitizeText(raw.engine, 60),
    fuelType,
    renavam: sanitizeText(raw.renavam, 30),
    color: sanitizeText(raw.color, 40),
    ownerDocument: sanitizeText(raw.ownerDocument, 30),
    insurance: sanitizeText(raw.insurance, 120),
    subFleet: sanitizeText(raw.subFleet, 80),
    tag: sanitizeText(raw.tag, 40),
    driver: sanitizeText(raw.driver, 100),
    currentKm: Math.round(sanitizeNonNegativeNumber(raw.currentKm, 0)),
    status,
    oilIntervalKm: Math.round(sanitizeNonNegativeNumber(raw.oilIntervalKm, 10000)),
    lastOilKm: Math.round(sanitizeNonNegativeNumber(raw.lastOilKm, 0)),
    lastOilDate: sanitizeText(raw.lastOilDate, 20),
    sparkPlugIntervalKm: Math.round(sanitizeNonNegativeNumber(raw.sparkPlugIntervalKm, 30000)),
    lastSparkPlugKm: Math.round(sanitizeNonNegativeNumber(raw.lastSparkPlugKm, 0)),
    lastSparkPlugDate: sanitizeText(raw.lastSparkPlugDate, 20),
    timingBeltIntervalKm: Math.round(sanitizeNonNegativeNumber(raw.timingBeltIntervalKm, 50000)),
    lastTimingBeltKm: Math.round(sanitizeNonNegativeNumber(raw.lastTimingBeltKm, 0)),
    lastTimingBeltDate: sanitizeText(raw.lastTimingBeltDate, 20),
    brakeIntervalKm: Math.round(sanitizeNonNegativeNumber(raw.brakeIntervalKm, 25000)),
    lastBrakeKm: Math.round(sanitizeNonNegativeNumber(raw.lastBrakeKm, 0)),
    lastBrakeDate: sanitizeText(raw.lastBrakeDate, 20),
    notes: sanitizeOptionalText(raw.notes, 1000),
  };
}

function sanitizeDriverPayload(id: string, raw: Record<string, unknown>): Driver | null {
  const name = sanitizeText(raw.name, 100);
  if (!name) return null;

  const status = VALID_DRIVER_STATUSES.includes(raw.status as Driver['status'])
    ? (raw.status as Driver['status'])
    : 'ativo';

  return {
    id,
    name,
    cpf: sanitizeText(raw.cpf, 24),
    phone: sanitizeText(raw.phone, 30),
    cnhNumber: sanitizeText(raw.cnhNumber, 30),
    cnhCategory: sanitizeText(raw.cnhCategory, 10),
    cnhExpiry: sanitizeText(raw.cnhExpiry, 20),
    status,
    photoUrl: sanitizeSafeImageDataUrl(raw.photoUrl),
    cnhPhotoUrl: sanitizeSafeImageDataUrl(raw.cnhPhotoUrl),
    notes: sanitizeOptionalText(raw.notes, 1000),
  };
}

function sanitizePartPayload(id: string, raw: Record<string, unknown>): InventoryPart | null {
  const sku = sanitizeText(raw.sku, 60);
  const name = sanitizeText(raw.name, 120);
  const category = sanitizeText(raw.category, 80) || 'Outros';
  if (!sku || !name) return null;

  const unit = VALID_PART_UNITS.includes(raw.unit as InventoryPart['unit'])
    ? (raw.unit as InventoryPart['unit'])
    : 'un';

  return {
    id,
    sku,
    name,
    category,
    quantity: Math.round(sanitizeNonNegativeNumber(raw.quantity, 0)),
    minQuantity: Math.round(sanitizeNonNegativeNumber(raw.minQuantity, 0)),
    unit,
    unitCost: Number(sanitizeNonNegativeNumber(raw.unitCost, 0).toFixed(2)),
    supplier: sanitizeOptionalText(raw.supplier, 120),
    lastRestockDate: sanitizeText(raw.lastRestockDate, 20),
  };
}

function sanitizeMaintenancePayload(
  id: string,
  raw: Record<string, unknown>
): MaintenanceRecord | null {
  const vehicleId = sanitizeText(raw.vehicleId, 120);
  if (!isValidEntityId(vehicleId)) return null;

  const type = VALID_MAINT_TYPES.includes(raw.type as MaintenanceRecord['type'])
    ? (raw.type as MaintenanceRecord['type'])
    : 'Preventiva';

  const partsUsed = Array.isArray(raw.partsUsed)
    ? raw.partsUsed
        .filter((item): item is Record<string, unknown> => isPlainObject(item))
        .slice(0, 100)
        .map((item) => ({
          partId: sanitizeText(item.partId, 120),
          partName: sanitizeText(item.partName, 120),
          quantity: sanitizeNonNegativeNumber(item.quantity, 0),
          unitCost: Number(sanitizeNonNegativeNumber(item.unitCost, 0).toFixed(2)),
          unit: sanitizeText(item.unit, 20) || 'un',
          isCustom: Boolean(item.isCustom),
        }))
    : [];

  const laborCost = Number(sanitizeNonNegativeNumber(raw.laborCost, 0).toFixed(2));
  const partsCost = Number(sanitizeNonNegativeNumber(raw.partsCost, 0).toFixed(2));
  const totalCost = Number(
    sanitizeNonNegativeNumber(raw.totalCost, laborCost + partsCost).toFixed(2)
  );

  return {
    id,
    vehicleId,
    category: (sanitizeText(raw.category, 60) || 'Corretiva') as MaintenanceRecord['category'],
    type,
    date: sanitizeText(raw.date, 20),
    odometerKm: Math.round(sanitizeNonNegativeNumber(raw.odometerKm, 0)),
    workshop: sanitizeText(raw.workshop, 120),
    technician: sanitizeText(raw.technician, 120),
    laborCost,
    partsCost,
    totalCost,
    partsUsed,
    description: sanitizeText(raw.description, 1500),
  };
}

function sanitizeFinePayload(id: string, raw: Record<string, unknown>): TrafficFine | null {
  const driverId = sanitizeText(raw.driverId, 120);
  const vehicleId = sanitizeText(raw.vehicleId, 120);
  const autoNumber = sanitizeText(raw.autoNumber, 60);
  const infraction = sanitizeText(raw.infraction, 250);
  if (!isValidEntityId(driverId) || !isValidEntityId(vehicleId) || !infraction) return null;

  const gravity = VALID_FINE_GRAVITIES.includes(raw.gravity as TrafficFine['gravity'])
    ? (raw.gravity as TrafficFine['gravity'])
    : 'Média';
  const status = VALID_FINE_STATUSES.includes(raw.status as TrafficFine['status'])
    ? (raw.status as TrafficFine['status'])
    : 'pendente';

  return {
    id,
    driverId,
    vehicleId,
    date: sanitizeText(raw.date, 20),
    dueDate: sanitizeText(raw.dueDate, 20),
    autoNumber,
    infraction,
    gravity,
    points: Math.round(sanitizeNonNegativeNumber(raw.points, 0)),
    amount: Number(sanitizeNonNegativeNumber(raw.amount, 0).toFixed(2)),
    status,
    location: sanitizeText(raw.location, 180),
    notes: sanitizeOptionalText(raw.notes, 1000),
  };
}

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const { users } = await getAllUsers();
      const hasEnvAdmin = Boolean(getEnvAdminPasscode());
      const hasRegisteredAdmin = users.some(
        (u) => u.active && (u.role === 'admin' || u.permissions?.actions?.canManageUsers)
      );
      const hasAnyUser = users.length > 0;
      const hasSupabaseAuthUser =
        !hasRegisteredAdmin && !hasAnyUser && !hasEnvAdmin
          ? await hasAnyOfficialSupabaseAuthUser()
          : false;
      const hasAdmin = hasRegisteredAdmin || hasAnyUser || hasEnvAdmin || hasSupabaseAuthUser;
      res.json({
        hasAdmin,
        needsSetup: !hasAdmin,
        hasEnvAdmin,
        supabaseConfigured: Boolean(getSupabaseConfig()),
      });
    } catch {
      res.status(500).json({ error: 'Erro ao consultar status de autenticação.' });
    }
  });

  let bootstrapQueue: Promise<void> = Promise.resolve();
  const inFlightLogins = new Map<
    string,
    Promise<{ status: number; body: Record<string, unknown> }>
  >();

  app.post('/api/auth/bootstrap', async (req, res) => {
    const runBootstrap = async () => {
      try {
        const { users } = await getAllUsers();
        const hasEnvAdmin = Boolean(getEnvAdminPasscode());
        const hasSupabaseAuthUser =
          users.length === 0 && !hasEnvAdmin ? await hasAnyOfficialSupabaseAuthUser() : false;
        if (users.length > 0 || hasEnvAdmin || hasSupabaseAuthUser) {
          res.status(409).json({
            alreadyRegistered: true,
            error: 'Já existe um administrador cadastrado no sistema. Utilize o login normal.',
          });
          return;
        }

        const body = req.body as Record<string, unknown>;
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const username = normalizeUsername(body?.username);
        const rawEmail = normalizeEmail(body?.email);
        const email = rawEmail || (isValidEmail(username) ? username : '');
        const password = typeof body?.password === 'string' ? body.password : '';

        if (name.length < 2 || name.length > 80) {
          res.status(400).json({ error: 'Informe um nome completo válido (mínimo 2 caracteres).' });
          return;
        }
        if (!isValidEmail(email)) {
          res.status(400).json({
            error: 'Informe um e-mail válido para registrar o administrador no Supabase Authentication.',
          });
          return;
        }
        if (!isValidUsername(username)) {
          res.status(400).json({
            error:
              'O login deve ter entre 3 e 80 caracteres usando letras, números, ponto, traço, @ ou sublinhado.',
          });
          return;
        }
        if (password.length < 6 || password.length > 128) {
          res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
          return;
        }

        const adminId = `u-${crypto.randomUUID()}`;
        const supabaseAuthResult = await createOfficialSupabaseAuthUser({
          email,
          password,
          name,
          username,
          role: 'admin',
          fleetUserId: adminId,
        });

        let resolvedAuthUserId = supabaseAuthResult.authUserId;
        let resolvedEmailConfirmed = supabaseAuthResult.emailConfirmed;
        let syncedWithSupabaseAuth = supabaseAuthResult.created;

        if (supabaseAuthResult.configured && !supabaseAuthResult.created && !supabaseAuthResult.networkError) {
          if (supabaseAuthResult.conflict) {
            const existingAuth = await verifyPasswordViaSupabaseAuth(email, password);
            if (existingAuth.valid) {
              resolvedAuthUserId = existingAuth.authUserId;
              resolvedEmailConfirmed = true;
              syncedWithSupabaseAuth = true;
            } else {
              res.status(409).json({
                alreadyRegistered: true,
                error:
                  'Este e-mail já está cadastrado no Supabase Authentication. Utilize o login normal com a senha dessa conta.',
              });
              return;
            }
          } else {
            res.status(400).json({
              error:
                supabaseAuthResult.error ||
                'Não foi possível criar o administrador no Supabase Authentication.',
            });
            return;
          }
        }

        if (supabaseAuthResult.networkError) {
          console.warn(
            'Supabase Authentication inacessível no bootstrap inicial; criando administrador localmente:',
            supabaseAuthResult.error
          );
        }

        const { hash, salt } = hashPassword(password);
        const adminUser: StoredUserRecord = {
          id: adminId,
          name,
          username,
          email,
          authUserId: resolvedAuthUserId,
          role: 'admin',
          active: true,
          permissions: FULL_PERMISSIONS,
          createdAt: new Date().toISOString(),
          passwordHash: hash,
          passwordSalt: salt,
        };

        await persistCreatedUser(adminUser, users);
        const token = signToken(adminUser.id);
        res.status(201).json({
          token,
          user: sanitizeUser(adminUser),
          supabaseAuthSynced: syncedWithSupabaseAuth,
          emailConfirmationPending: Boolean(syncedWithSupabaseAuth && !resolvedEmailConfirmed),
          warning: supabaseAuthResult.networkError
            ? 'Administrador criado localmente. O Supabase Authentication estava inacessível no momento.'
            : undefined,
        });
      } catch {
        res.status(500).json({ error: 'Erro ao registrar administrador inicial.' });
      }
    };

    const next = bootstrapQueue.then(runBootstrap, runBootstrap);
    bootstrapQueue = next.catch(() => {});
    await next;
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const identifier = normalizeUsername(body?.username);
      const password = typeof body?.password === 'string' ? body.password : '';

      if (!identifier || !password) {
        res.status(400).json({ error: 'Informe o login (ou e-mail) e a senha.' });
        return;
      }

      const attemptKey = getLoginAttemptKey(req, identifier);
      if (isLoginRateLimited(attemptKey)) {
        res.status(429).json({
          error: 'Muitas tentativas de login. Aguarde alguns minutos antes de tentar novamente.',
        });
        return;
      }

      const passDigest = crypto.createHash('sha256').update(password, 'utf8').digest('hex');
      const dedupeKey = `${attemptKey}|${passDigest}`;
      const existingInFlight = inFlightLogins.get(dedupeKey);
      if (existingInFlight) {
        const result = await existingInFlight;
        res.status(result.status).json(result.body);
        return;
      }

      const loginTask = (async (): Promise<{ status: number; body: Record<string, unknown> }> => {
        const envPass = getEnvAdminPasscode();
        if (envPass && identifier === 'admin' && timingSafeEqualText(password, envPass)) {
          clearLoginFailures(attemptKey);
          const envAdmin = buildEnvAdminUser();
          const token = signToken(envAdmin.id);
          return { status: 200, body: { token, user: envAdmin } };
        }

        const { users, storage } = await getAllUsers();
        const user = users.find(
          (u) => u.username === identifier || (u.email && u.email.toLowerCase() === identifier)
        );

        // If no app user record exists yet, allow an existing Supabase Auth admin to log in directly
        if (!user && users.length === 0 && isValidEmail(identifier) && getSupabaseConfig()) {
          const supaCheck = await verifyPasswordViaSupabaseAuth(identifier, password);
          if (supaCheck.valid) {
            const emailAddress = normalizeEmail(supaCheck.email || identifier);
            const derivedLocalPart = emailAddress
              .split('@')[0]
              .replace(/[^a-z0-9._-]/g, '');
            const candidateUsername = normalizeUsername(supaCheck.username) || derivedLocalPart;
            const safeUsername = isValidUsername(candidateUsername)
              ? candidateUsername
              : emailAddress;
            const { hash, salt } = hashPassword(password);
            const restoredAdmin: StoredUserRecord = {
              id: `u-${crypto.randomUUID()}`,
              name: supaCheck.name?.trim() || 'Administrador do Sistema',
              username: safeUsername,
              email: emailAddress,
              authUserId: supaCheck.authUserId,
              role: 'admin',
              active: true,
              permissions: FULL_PERMISSIONS,
              createdAt: new Date().toISOString(),
              passwordHash: hash,
              passwordSalt: salt,
            };
            await persistCreatedUser(restoredAdmin, users);
            clearLoginFailures(attemptKey);
            const token = signToken(restoredAdmin.id);
            return { status: 200, body: { token, user: sanitizeUser(restoredAdmin) } };
          }
        }

        if (!user) {
          recordLoginFailure(attemptKey);
          return { status: 401, body: { error: 'Login ou senha inválidos.' } };
        }

        let passwordValid = verifyPassword(password, user.passwordHash, user.passwordSalt);
        if (!passwordValid && user.email && getSupabaseConfig()) {
          const supaCheck = await verifyPasswordViaSupabaseAuth(user.email, password);
          if (supaCheck.valid) {
            passwordValid = true;
            const syncedCreds = hashPassword(password);
            const updatedUser: StoredUserRecord = {
              ...user,
              authUserId: user.authUserId || supaCheck.authUserId,
              passwordHash: syncedCreds.hash,
              passwordSalt: syncedCreds.salt,
            };
            await persistUpdatedUser(updatedUser, users, storage);
          }
        }

        if (!passwordValid) {
          recordLoginFailure(attemptKey);
          return { status: 401, body: { error: 'Login ou senha inválidos.' } };
        }

        if (!user.active) {
          return {
            status: 403,
            body: {
              error: 'Este usuário está bloqueado. Solicite liberação a um administrador.',
            },
          };
        }

        clearLoginFailures(attemptKey);
        const stampedUser: StoredUserRecord = { ...user, lastLoginAt: new Date().toISOString() };
        await persistUpdatedUser(stampedUser, users, storage).catch(() => {});
        const token = signToken(user.id);
        return {
          status: 200,
          body: {
            token,
            user: sanitizeUser(stampedUser),
          },
        };
      })();

      inFlightLogins.set(dedupeKey, loginTask);
      try {
        const result = await loginTask;
        res.status(result.status).json(result.body);
      } finally {
        inFlightLogins.delete(dedupeKey);
      }
    } catch {
      res.status(500).json({ error: 'Erro ao autenticar usuário.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authTokenId) {
      revokeToken(
        req.authTokenId,
        req.authTokenExp ?? Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS
      );
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      if (!getSupabaseConfig()) {
        res.status(503).json({
          supabaseConfigured: false,
          error:
            'A recuperação por e-mail requer integração ativa com o Supabase. Configure SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente ou solicite ao administrador a redefinição em Configurações → Usuários.',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const identifier = normalizeUsername(body?.identifier ?? body?.email);
      if (!identifier) {
        res.status(400).json({ error: 'Informe o e-mail ou login cadastrado.' });
        return;
      }

      const attemptKey = getLoginAttemptKey(req, `forgot:${identifier}`);
      if (isLoginRateLimited(attemptKey)) {
        res.status(429).json({
          error:
            'Muitas solicitações de recuperação. Aguarde alguns minutos antes de tentar novamente.',
        });
        return;
      }
      recordLoginFailure(attemptKey);

      let targetEmail = isValidEmail(identifier) ? identifier : '';
      if (!targetEmail) {
        const { users } = await getAllUsers();
        const found = users.find((u) => u.username === identifier);
        if (found?.email && isValidEmail(found.email)) {
          targetEmail = found.email.toLowerCase();
        }
      }

      if (!targetEmail) {
        res.json({
          ok: true,
          message:
            'Se houver um e-mail vinculado a este cadastro, enviaremos o link de recuperação de senha.',
        });
        return;
      }

      // Build safe redirect URL strictly from APP_URL or a same-host request Origin
      let baseOrigin = '';
      const configuredAppUrl = (process.env.APP_URL ?? '').trim();
      if (configuredAppUrl) {
        try {
          const parsed = new URL(configuredAppUrl);
          if (
            parsed.protocol === 'https:' ||
            (parsed.protocol === 'http:' &&
              (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
          ) {
            baseOrigin = parsed.origin;
          }
        } catch {
          baseOrigin = '';
        }
      }
      if (!baseOrigin) {
        const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
        const forwardedHost =
          typeof req.headers['x-forwarded-host'] === 'string'
            ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
            : '';
        const requestHost = (forwardedHost || req.headers.host || '').trim().toLowerCase();
        if (reqOrigin && requestHost) {
          try {
            const parsed = new URL(reqOrigin);
            const matchesHost = parsed.host.toLowerCase() === requestHost;
            if (
              matchesHost &&
              (parsed.protocol === 'https:' ||
                (parsed.protocol === 'http:' &&
                  (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')))
            ) {
              baseOrigin = parsed.origin;
            }
          } catch {
            baseOrigin = '';
          }
        }
      }
      if (!baseOrigin) {
        baseOrigin = `http://localhost:${PORT}`;
      }

      const result = await sendSupabasePasswordRecoveryEmail(
        targetEmail,
        `${baseOrigin}/redefinir-senha`
      );
      if (!result.ok) {
        res
          .status(
            result.rateLimited
              ? 429
              : result.notConfigured || result.networkError
                ? 503
                : 400
          )
          .json({
            error:
              result.error ||
              'Não foi possível enviar o e-mail de recuperação de senha no momento.',
          });
        return;
      }

      res.json({
        ok: true,
        message:
          'Se o e-mail estiver cadastrado, enviamos um link para redefinir sua senha. Verifique sua caixa de entrada e a pasta de spam.',
      });
    } catch {
      res.status(500).json({ error: 'Erro ao solicitar recuperação de senha.' });
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const attemptKey = getLoginAttemptKey(req, 'reset-password');
      if (isLoginRateLimited(attemptKey)) {
        res.status(429).json({
          error: 'Muitas tentativas de redefinição. Aguarde alguns minutos antes de tentar novamente.',
        });
        return;
      }

      if (!getSupabaseConfig()) {
        res.status(503).json({
          supabaseConfigured: false,
          error: 'Integração com o Supabase não configurada neste servidor.',
        });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const accessToken = typeof body?.accessToken === 'string' ? body.accessToken.trim() : '';
      const tokenHash = typeof body?.tokenHash === 'string' ? body.tokenHash.trim() : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

      if (!accessToken && !tokenHash) {
        recordLoginFailure(attemptKey);
        res.status(400).json({
          error: 'Link de recuperação inválido ou expirado. Solicite um novo link.',
        });
        return;
      }
      if (newPassword.length < 6 || newPassword.length > 128) {
        res.status(400).json({ error: 'A nova senha deve ter entre 6 e 128 caracteres.' });
        return;
      }

      const recovery = await completeSupabasePasswordRecovery({
        accessToken,
        tokenHash,
        newPassword,
      });

      if (!recovery.ok) {
        recordLoginFailure(attemptKey);
        res.status(400).json({
          error: recovery.error || 'Não foi possível atualizar a senha.',
        });
        return;
      }

      clearLoginFailures(attemptKey);

      const { users, storage } = await getAllUsers();
      const normalizedEmail = recovery.email ? recovery.email.toLowerCase() : '';
      const matched = users.find(
        (u) =>
          (recovery.authUserId && u.authUserId === recovery.authUserId) ||
          (normalizedEmail && u.email?.toLowerCase() === normalizedEmail)
      );

      if (matched) {
        const updatedCreds = hashPassword(newPassword);
        const updated: StoredUserRecord = {
          ...matched,
          authUserId: matched.authUserId || recovery.authUserId,
          passwordHash: updatedCreds.hash,
          passwordSalt: updatedCreds.salt,
        };
        await persistUpdatedUser(updated, users, storage);
        userMinTokenIat.set(matched.id, Math.floor(Date.now() / 1000));
      }

      res.json({
        ok: true,
        message: 'Senha redefinida com sucesso! Você já pode entrar com a nova senha.',
      });
    } catch {
      res.status(500).json({ error: 'Erro ao redefinir senha.' });
    }
  });

  app.get('/api/users', requireAuth, requireUserAdmin, async (_req, res) => {
    try {
      const { users } = await getAllUsers();
      res.json({ users: users.map(sanitizeUser) });
    } catch {
      res.status(500).json({ error: 'Erro ao listar usuários.' });
    }
  });

  app.post('/api/users', requireAuth, requireUserAdmin, async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      const username = normalizeUsername(body?.username);
      const rawEmail = normalizeEmail(body?.email);
      const email = rawEmail || (isValidEmail(username) ? username : '');
      const password = typeof body?.password === 'string' ? body.password : '';
      const role = body?.role as UserRole;
      const active = body?.active === undefined ? true : Boolean(body.active);
      const permissions = sanitizePermissions(body?.permissions);

      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Informe o nome completo (mínimo 2 caracteres).' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({
          error: 'Informe um e-mail válido para criar a conta no Supabase Authentication.',
        });
        return;
      }
      if (!isValidUsername(username)) {
        res.status(400).json({
          error:
            'O login deve ter entre 3 e 80 caracteres (letras, números, ponto, traço, @ ou sublinhado).',
        });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'A senha deve conter entre 6 e 128 caracteres.' });
        return;
      }
      if (!VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'Perfil de usuário inválido.' });
        return;
      }
      if (!permissions) {
        res.status(400).json({ error: 'Permissões inválidas.' });
        return;
      }

      const { users } = await getAllUsers();
      if (users.some((u) => u.username === username)) {
        res.status(409).json({ error: `O login "${username}" já está em uso.` });
        return;
      }
      if (users.some((u) => u.email && u.email.toLowerCase() === email)) {
        res.status(409).json({ error: `O e-mail "${email}" já está cadastrado.` });
        return;
      }
      if (getEnvAdminPasscode() && username === 'admin') {
        res.status(409).json({ error: 'O login "admin" é reservado pela configuração do servidor.' });
        return;
      }

      const createdId = `u-${crypto.randomUUID()}`;
      const supabaseAuthResult = await createOfficialSupabaseAuthUser({
        email,
        password,
        name,
        username,
        role,
        fleetUserId: createdId,
      });

      if (supabaseAuthResult.configured && !supabaseAuthResult.created && !supabaseAuthResult.networkError) {
        res.status(supabaseAuthResult.conflict ? 409 : 400).json({
          error:
            supabaseAuthResult.error ||
            'Não foi possível criar o usuário no Supabase Authentication.',
        });
        return;
      }

      if (supabaseAuthResult.networkError) {
        console.warn(
          'Supabase Authentication inacessível ao criar usuário; salvando localmente:',
          supabaseAuthResult.error
        );
      }

      const { hash, salt } = hashPassword(password);
      const created: StoredUserRecord = {
        id: createdId,
        name,
        username,
        email,
        authUserId: supabaseAuthResult.authUserId,
        role,
        active,
        permissions,
        createdAt: new Date().toISOString(),
        passwordHash: hash,
        passwordSalt: salt,
      };

      await persistCreatedUser(created, users);
      res.status(201).json({
        user: sanitizeUser(created),
        supabaseAuthSynced: supabaseAuthResult.created,
        emailConfirmationPending: Boolean(
          supabaseAuthResult.created && !supabaseAuthResult.emailConfirmed
        ),
        warning: supabaseAuthResult.networkError
          ? 'Usuário salvo localmente. O Supabase Authentication estava inacessível no momento.'
          : undefined,
      });
    } catch {
      res.status(500).json({ error: 'Erro ao criar usuário.' });
    }
  });

  app.put('/api/users/:id', requireAuth, requireUserAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const targetId = req.params.id;
      const { users, storage } = await getAllUsers();
      const index = users.findIndex((u) => u.id === targetId);
      if (index < 0) {
        res.status(404).json({ error: 'Usuário não encontrado.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      const username = normalizeUsername(body?.username);
      const rawEmail = normalizeEmail(body?.email);
      const email = rawEmail || users[index].email || (isValidEmail(username) ? username : '');
      const password = typeof body?.password === 'string' ? body.password : '';
      const role = body?.role as UserRole;
      const active = body?.active === undefined ? users[index].active : Boolean(body.active);
      const permissions = sanitizePermissions(body?.permissions);

      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Informe o nome completo (mínimo 2 caracteres).' });
        return;
      }
      if (email && !isValidEmail(email)) {
        res.status(400).json({ error: 'Informe um e-mail válido.' });
        return;
      }
      if (!isValidUsername(username)) {
        res.status(400).json({
          error:
            'O login deve ter entre 3 e 80 caracteres (letras, números, ponto, traço, @ ou sublinhado).',
        });
        return;
      }
      if (password.length > 0 && (password.length < 6 || password.length > 128)) {
        res.status(400).json({ error: 'A nova senha deve conter entre 6 e 128 caracteres.' });
        return;
      }
      if (!VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'Perfil de usuário inválido.' });
        return;
      }
      if (!permissions) {
        res.status(400).json({ error: 'Permissões inválidas.' });
        return;
      }

      if (users.some((u) => u.id !== targetId && u.username === username)) {
        res.status(409).json({ error: `O login "${username}" já está em uso.` });
        return;
      }
      if (email && users.some((u) => u.id !== targetId && u.email?.toLowerCase() === email)) {
        res.status(409).json({ error: `O e-mail "${email}" já está cadastrado.` });
        return;
      }

      const remainingActiveAdmins = users.filter(
        (u) => u.id !== targetId && u.active && u.permissions.actions.canManageUsers
      );
      const willBeActiveAdmin = active && permissions.actions.canManageUsers;
      if (remainingActiveAdmins.length === 0 && !willBeActiveAdmin && !getEnvAdminPasscode()) {
        res.status(400).json({
          error: 'Mantenha pelo menos um usuário administrador ativo com acesso a Usuários.',
        });
        return;
      }

      let authUserId = users[index].authUserId;
      let authSyncWarning: string | undefined;
      if (authUserId) {
        try {
          await updateOfficialSupabaseAuthUser(authUserId, {
            email: email || undefined,
            password: password || undefined,
            name,
            username,
            role,
            active,
          });
        } catch (authErr) {
          if (!isNetworkFetchError(authErr)) {
            throw authErr;
          }
          authSyncWarning =
            'Usuário atualizado localmente; o Supabase Authentication estava inacessível.';
        }
      } else if (email && password && getSupabaseConfig()) {
        const authRes = await createOfficialSupabaseAuthUser({
          email,
          password,
          name,
          username,
          role,
          fleetUserId: users[index].id,
        });
        if (!authRes.created && !authRes.conflict && !authRes.networkError) {
          res.status(400).json({
            error: authRes.error || 'Falha ao vincular usuário ao Supabase Authentication.',
          });
          return;
        }
        if (authRes.networkError) {
          authSyncWarning =
            'Usuário atualizado localmente; o Supabase Authentication estava inacessível.';
        }
        if (authRes.authUserId) {
          authUserId = authRes.authUserId;
        }
      }

      let passwordHash = users[index].passwordHash;
      let passwordSalt = users[index].passwordSalt;
      if (password.length > 0) {
        const updatedCreds = hashPassword(password);
        passwordHash = updatedCreds.hash;
        passwordSalt = updatedCreds.salt;
        userMinTokenIat.set(targetId, Math.floor(Date.now() / 1000));
      }
      if (!active) {
        userMinTokenIat.set(targetId, Math.floor(Date.now() / 1000) + 1);
      }

      const updated: StoredUserRecord = {
        ...users[index],
        name,
        username,
        email: email || undefined,
        authUserId,
        role,
        active,
        permissions,
        passwordHash,
        passwordSalt,
      };

      await persistUpdatedUser(updated, users, storage);
      res.json({ user: sanitizeUser(updated), warning: authSyncWarning });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao atualizar usuário.',
      });
    }
  });

  app.delete(
    '/api/users/:id',
    requireAuth,
    requireUserAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const targetId = req.params.id;
        if (req.authUser?.id === targetId) {
          res.status(400).json({ error: 'Você não pode excluir o próprio usuário conectado.' });
          return;
        }

        const { users, storage } = await getAllUsers();
        const target = users.find((u) => u.id === targetId);
        if (!target) {
          res.status(404).json({ error: 'Usuário não encontrado.' });
          return;
        }

        const remainingActiveAdmins = users.filter(
          (u) => u.id !== targetId && u.active && u.permissions.actions.canManageUsers
        );
        if (remainingActiveAdmins.length === 0 && !getEnvAdminPasscode()) {
          res.status(400).json({
            error: 'Não é possível excluir o único administrador ativo do sistema.',
          });
          return;
        }

        await deleteOfficialSupabaseAuthUser(target.authUserId).catch((err) => {
          console.warn('Falha ao remover usuário no Supabase Auth:', err);
        });
        userMinTokenIat.set(targetId, Math.floor(Date.now() / 1000) + 1);
        await persistDeletedUser(targetId, users, storage);
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'Erro ao excluir usuário.' });
      }
    }
  );

  // --- FleetCare Supabase API Routes ---

  app.get('/api/fleet/connection-status', requireAuth, requireUserAdmin, async (_req, res) => {
    try {
      const report = await verifySupabaseConnection();
      res.json(report);
    } catch (err) {
      res.status(500).json({
        configured: Boolean(getSupabaseConfig()),
        hasServiceRole: Boolean(getSupabaseConfig()?.hasServiceRole),
        allTablesExist: false,
        allOperationalTablesReadable: false,
        authReachable: false,
        tables: [],
        error: err instanceof Error ? err.message : 'Erro ao verificar conexão com o Supabase.',
      });
    }
  });

  app.get('/api/fleet/bootstrap', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const result = await fetchFleetBootstrap();
      if (result.configured && result.schemaReady && result.data && req.authUser) {
        const sec = req.authUser.permissions.sections;
        const canBackup = Boolean(sec.settings && req.authUser.permissions.actions.canManageBackup);
        result.data = {
          vehicles:
            sec.fleet || sec.maintenance || sec.fines || sec.reports || sec.dashboard || canBackup
              ? result.data.vehicles
              : [],
          drivers:
            sec.drivers || sec.fines || sec.dashboard || canBackup
              ? result.data.drivers
              : [],
          parts:
            sec.inventory || sec.maintenance || sec.dashboard || canBackup
              ? result.data.parts
              : [],
          partCategories:
            sec.inventory || sec.maintenance || sec.dashboard || canBackup
              ? result.data.partCategories
              : [],
          records:
            sec.maintenance || sec.reports || sec.fleet || sec.dashboard || canBackup
              ? result.data.records
              : [],
          fines:
            sec.fines || sec.drivers || sec.dashboard || canBackup
              ? result.data.fines
              : [],
        };
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({
        configured: Boolean(getSupabaseConfig()),
        schemaReady: false,
        error: err instanceof Error ? err.message : 'Erro ao carregar dados do Supabase.',
      });
    }
  });

  app.put(
    '/api/fleet/vehicles/:id',
    requireAuth,
    requireSection('fleet'),
    requireEdit,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id) || !isPlainObject(req.body)) {
          res.status(400).json({ error: 'Dados do veículo inválidos.' });
          return;
        }
        const vehicle = sanitizeVehiclePayload(id, req.body);
        if (!vehicle) {
          res.status(400).json({ error: 'Campos obrigatórios do veículo ausentes ou inválidos.' });
          return;
        }
        await upsertVehicleInSupabase(vehicle);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao salvar veículo no Supabase.',
        });
      }
    }
  );

  app.patch(
    '/api/fleet/vehicles/:id/odometer',
    requireAuth,
    requireSection('fleet'),
    requireEdit,
    async (req, res) => {
      try {
        const id = req.params.id;
        const currentKm = Number((req.body as Record<string, unknown>)?.currentKm);
        if (!isValidEntityId(id) || !Number.isFinite(currentKm) || currentKm < 0) {
          res.status(400).json({ error: 'Odômetro inválido.' });
          return;
        }
        await updateVehicleOdometerInSupabase(id, Math.round(currentKm));
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao atualizar odômetro no Supabase.',
        });
      }
    }
  );

  app.delete(
    '/api/fleet/vehicles/:id',
    requireAuth,
    requireSection('fleet'),
    requireDelete,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id)) {
          res.status(400).json({ error: 'Identificador de veículo inválido.' });
          return;
        }
        await deleteVehicleInSupabase(id);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao excluir veículo no Supabase.',
        });
      }
    }
  );

  app.put(
    '/api/fleet/drivers/:id',
    requireAuth,
    requireSection('drivers'),
    requireEdit,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id) || !isPlainObject(req.body)) {
          res.status(400).json({ error: 'Dados do motorista inválidos.' });
          return;
        }
        const driver = sanitizeDriverPayload(id, req.body);
        if (!driver) {
          res.status(400).json({ error: 'Campos obrigatórios do motorista ausentes ou inválidos.' });
          return;
        }
        await upsertDriverInSupabase(driver);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao salvar motorista no Supabase.',
        });
      }
    }
  );

  app.delete(
    '/api/fleet/drivers/:id',
    requireAuth,
    requireSection('drivers'),
    requireDelete,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id)) {
          res.status(400).json({ error: 'Identificador de motorista inválido.' });
          return;
        }
        await deleteDriverInSupabase(id);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao excluir motorista no Supabase.',
        });
      }
    }
  );

  app.put(
    '/api/fleet/parts/:id',
    requireAuth,
    requireSection('inventory'),
    requireEdit,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id) || !isPlainObject(req.body)) {
          res.status(400).json({ error: 'Dados da peça inválidos.' });
          return;
        }
        const part = sanitizePartPayload(id, req.body);
        if (!part) {
          res.status(400).json({ error: 'Campos obrigatórios da peça ausentes ou inválidos.' });
          return;
        }
        await upsertPartInSupabase(part);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao salvar peça no Supabase.',
        });
      }
    }
  );

  app.patch(
    '/api/fleet/parts/:id/restock',
    requireAuth,
    requireSection('inventory'),
    requireEdit,
    async (req, res) => {
      try {
        const id = req.params.id;
        const body = req.body as Record<string, unknown>;
        const addQty = Number(body?.addQty);
        const unitCost = Number(body?.unitCost);
        const lastRestockDate =
          typeof body?.lastRestockDate === 'string' && body.lastRestockDate
            ? sanitizeText(body.lastRestockDate, 20)
            : new Date().toISOString().slice(0, 10);

        if (
          !isValidEntityId(id) ||
          !Number.isFinite(addQty) ||
          addQty <= 0 ||
          !Number.isFinite(unitCost) ||
          unitCost < 0
        ) {
          res.status(400).json({ error: 'Dados de entrada de estoque inválidos.' });
          return;
        }

        await restockPartInSupabase(id, Math.round(addQty), unitCost, lastRestockDate);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao registrar entrada de estoque.',
        });
      }
    }
  );

  app.delete(
    '/api/fleet/parts/:id',
    requireAuth,
    requireSection('inventory'),
    requireDelete,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id)) {
          res.status(400).json({ error: 'Identificador de peça inválido.' });
          return;
        }
        await deletePartInSupabase(id);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao excluir peça no Supabase.',
        });
      }
    }
  );

  app.post(
    '/api/fleet/part-categories',
    requireAuth,
    requireSection('inventory'),
    requireEdit,
    async (req, res) => {
      try {
        const name =
          typeof (req.body as Record<string, unknown>)?.name === 'string'
            ? ((req.body as Record<string, unknown>).name as string).trim()
            : '';
        if (!name || name.length > 80) {
          res.status(400).json({ error: 'Nome de categoria inválido.' });
          return;
        }
        await addPartCategoryInSupabase(name);
        res.status(201).json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao adicionar categoria no Supabase.',
        });
      }
    }
  );

  app.delete(
    '/api/fleet/part-categories/:name',
    requireAuth,
    requireSection('inventory'),
    requireEditOrDelete,
    async (req, res) => {
      try {
        const name = decodeURIComponent(req.params.name ?? '').trim();
        const fallback =
          typeof (req.body as Record<string, unknown>)?.fallbackCategory === 'string'
            ? ((req.body as Record<string, unknown>).fallbackCategory as string).trim()
            : 'Outros';
        if (!name || name.length > 80) {
          res.status(400).json({ error: 'Categoria inválida.' });
          return;
        }
        await deletePartCategoryInSupabase(name, fallback || 'Outros');
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao remover categoria no Supabase.',
        });
      }
    }
  );

  app.post(
    '/api/fleet/maintenance',
    requireAuth,
    requireSection('maintenance'),
    requireEdit,
    async (req, res) => {
      try {
        const body = req.body as Record<string, unknown>;
        if (!isPlainObject(body?.record) || !isValidEntityId(body.record.id)) {
          res.status(400).json({ error: 'Ordem de serviço inválida.' });
          return;
        }
        const record = sanitizeMaintenancePayload(body.record.id, body.record);
        if (!record) {
          res.status(400).json({ error: 'Identificadores da ordem de serviço inválidos.' });
          return;
        }
        const deductions = Array.isArray(body.deductions)
          ? (body.deductions as { partId: string; quantity: number }[])
              .filter((d) => isValidEntityId(d?.partId) && Number(d?.quantity) > 0)
              .map((d) => ({ partId: d.partId.trim(), quantity: Math.round(Number(d.quantity)) }))
          : [];
        await createMaintenanceInSupabase(record, deductions);
        res.status(201).json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao registrar manutenção no Supabase.',
        });
      }
    }
  );

  app.delete(
    '/api/fleet/maintenance/:id',
    requireAuth,
    requireSection('maintenance'),
    requireDelete,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id)) {
          res.status(400).json({ error: 'Identificador de manutenção inválido.' });
          return;
        }
        await deleteMaintenanceInSupabase(id);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao excluir manutenção no Supabase.',
        });
      }
    }
  );

  app.put(
    '/api/fleet/fines/:id',
    requireAuth,
    requireSection('fines'),
    requireEdit,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id) || !isPlainObject(req.body)) {
          res.status(400).json({ error: 'Dados da multa inválidos.' });
          return;
        }
        const fine = sanitizeFinePayload(id, req.body);
        if (!fine) {
          res.status(400).json({ error: 'Campos obrigatórios da multa ausentes ou inválidos.' });
          return;
        }
        await upsertFineInSupabase(fine);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao salvar multa no Supabase.',
        });
      }
    }
  );

  app.patch(
    '/api/fleet/fines/:id/status',
    requireAuth,
    requireSection('fines'),
    requireEdit,
    async (req, res) => {
      try {
        const id = req.params.id;
        const status = (req.body as Record<string, unknown>)?.status as FineStatus;
        if (!isValidEntityId(id) || !VALID_FINE_STATUSES.includes(status)) {
          res.status(400).json({ error: 'Situação de multa inválida.' });
          return;
        }
        await updateFineStatusInSupabase(id, status);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao atualizar multa no Supabase.',
        });
      }
    }
  );

  app.delete(
    '/api/fleet/fines/:id',
    requireAuth,
    requireSection('fines'),
    requireDelete,
    async (req, res) => {
      try {
        const id = req.params.id;
        if (!isValidEntityId(id)) {
          res.status(400).json({ error: 'Identificador de multa inválido.' });
          return;
        }
        await deleteFineInSupabase(id);
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Erro ao excluir multa no Supabase.',
        });
      }
    }
  );


  app.get('/api/fleet/backups', requireAuth, requireBackup, async (_req, res) => {
    try { res.json({ backups: await listCloudBackups() }); }
    catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao listar backups em nuvem.' }); }
  });
  app.post('/api/fleet/backups', requireAuth, requireBackup, async (req: AuthenticatedRequest, res) => {
    try {
      const boot = await fetchFleetBootstrap();
      if (!boot.configured || !boot.schemaReady || !boot.data) { res.status(503).json({ error: boot.error || 'Supabase não configurado para backup em nuvem.' }); return; }
      const label = sanitizeText((req.body as any)?.label, 120) || 'Backup manual';
      const kind = (req.body as any)?.kind === 'safety' ? 'safety' : 'manual';
      const backup = await createCloudBackup(boot.data, req.authUser?.username || 'admin', label, kind);
      res.json({ backup });
    } catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao criar backup em nuvem.' }); }
  });
  app.get('/api/fleet/backups/:id', requireAuth, requireBackup, async (req, res) => {
    try {
      const found = await getCloudBackup(req.params.id);
      if (!found) { res.status(404).json({ error: 'Backup não encontrado.' }); return; }
      res.json({ backup: found.meta, data: found.data });
    } catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao baixar backup.' }); }
  });
  app.delete('/api/fleet/backups/:id', requireAuth, requireBackup, async (req, res) => {
    try { await deleteCloudBackup(req.params.id); res.json({ ok: true }); }
    catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao excluir backup.' }); }
  });
  app.post('/api/fleet/backups/:id/restore', requireAuth, requireBackup, async (req: AuthenticatedRequest, res) => {
    try {
      const found = await getCloudBackup(req.params.id);
      if (!found) { res.status(404).json({ error: 'Backup não encontrado.' }); return; }
      const boot = await fetchFleetBootstrap();
      if (!boot.configured || !boot.schemaReady || !boot.data) { res.status(503).json({ error: boot.error || 'Supabase não configurado.' }); return; }
      const safety = await createCloudBackup(boot.data, req.authUser?.username || 'admin', 'Segurança automática antes de restaurar', 'safety');
      const mode = (req.body as any)?.mode === 'merge' ? 'merge' : 'replace';
      await syncFleetDataInSupabase(found.data, mode);
      res.json({ ok: true, safetyBackupId: safety.id });
    } catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Erro ao restaurar backup em nuvem.' }); }
  });

  app.put('/api/fleet/sync', requireAuth, requireBackup, async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const mode = body?.mode === 'merge' ? 'merge' : 'replace';
      if (!isPlainObject(body?.data)) {
        res.status(400).json({ error: 'Dados para sincronização inválidos.' });
        return;
      }

      const rawData = body.data as Record<string, unknown>;
      const sanitizedData: Partial<FleetBackupData> = {};

      if (Array.isArray(rawData.vehicles)) {
        sanitizedData.vehicles = rawData.vehicles
          .filter((v): v is Record<string, unknown> => isPlainObject(v) && isValidEntityId(v.id))
          .map((v) => sanitizeVehiclePayload(String(v.id), v))
          .filter((v): v is Vehicle => v !== null);
      }
      if (Array.isArray(rawData.drivers)) {
        sanitizedData.drivers = rawData.drivers
          .filter((d): d is Record<string, unknown> => isPlainObject(d) && isValidEntityId(d.id))
          .map((d) => sanitizeDriverPayload(String(d.id), d))
          .filter((d): d is Driver => d !== null);
      }
      if (Array.isArray(rawData.partCategories)) {
        sanitizedData.partCategories = rawData.partCategories
          .filter((c): c is string => typeof c === 'string')
          .map((c) => c.trim().slice(0, 80))
          .filter(Boolean);
      }
      if (Array.isArray(rawData.parts)) {
        sanitizedData.parts = rawData.parts
          .filter((p): p is Record<string, unknown> => isPlainObject(p) && isValidEntityId(p.id))
          .map((p) => sanitizePartPayload(String(p.id), p))
          .filter((p): p is InventoryPart => p !== null);
      }
      if (Array.isArray(rawData.records)) {
        sanitizedData.records = rawData.records
          .filter((r): r is Record<string, unknown> => isPlainObject(r) && isValidEntityId(r.id))
          .map((r) => sanitizeMaintenancePayload(String(r.id), r))
          .filter((r): r is MaintenanceRecord => r !== null);
      }
      if (Array.isArray(rawData.fines)) {
        sanitizedData.fines = rawData.fines
          .filter((f): f is Record<string, unknown> => isPlainObject(f) && isValidEntityId(f.id))
          .map((f) => sanitizeFinePayload(String(f.id), f))
          .filter((f): f is TrafficFine => f !== null);
      }

      await syncFleetDataInSupabase(sanitizedData, mode);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao sincronizar base no Supabase.',
      });
    }
  });

  return app;
}

async function createAppServer() {
  const app = await createApp();
  let viteServer: { close: () => Promise<void> } | null = null;

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`FleetCare server listening on http://0.0.0.0:${PORT}`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`Failed to listen on 0.0.0.0:${PORT}:`, err.message);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(async () => {
      if (viteServer) {
        await viteServer.close().catch(() => {});
      }
      process.exit(0);
    });
    // Force exit if connections hang during restart
    const forceTimer = setTimeout(() => {
      console.warn(`Forced exit after ${signal}`);
      process.exit(0);
    }, 3000);
    forceTimer.unref();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

// Only start a listening server when run directly (local/AI Studio).
// On Vercel, api/index.ts imports createApp() as a serverless function.
if (!process.env.VERCEL) {
  void createAppServer();
}
