import dns from 'node:dns';
import net from 'node:net';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}
import {
  DEFAULT_PART_CATEGORIES,
  type Driver,
  type FleetBackupData,
  type InventoryPart,
  type MaintenanceRecord,
  type PartCategory,
  type PartUsage,
  type SystemUser,
  type TrafficFine,
  type UserPermissions,
  type UserRole,
  type Vehicle,
} from '../src/types/fleet.ts';

export interface StoredUserRecord extends SystemUser {
  passwordHash: string;
  passwordSalt: string;
}

interface SupabasePostgrestError {
  code?: string;
  message?: string;
}

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local')) return true;

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const octets = lower.split('.').map(Number);
    if (octets.length !== 4) return true;
    const [a, b] = octets;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  } else if (ipVersion === 6) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeSupabaseUrl(raw: string | undefined): string | null {
  const trimmed = cleanEnvValue(raw);
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    // Strip optional /rest/v1 suffix if user pasted the REST endpoint URL
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getSupabaseConfig(): { url: string; key: string; hasServiceRole: boolean } | null {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const serviceKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY);
  const key = serviceKey || anonKey;
  if (!url || !key) return null;
  return { url, key, hasServiceRole: Boolean(serviceKey) };
}

export function isNetworkFetchError(err: unknown): boolean {
  const text =
    typeof err === 'string'
      ? err.toLowerCase()
      : err instanceof Error
        ? `${err.message} ${String((err as { cause?: unknown }).cause ?? '')}`.toLowerCase()
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '').toLowerCase()
          : '';
  return (
    text.includes('fetch failed') ||
    text.includes('econnrefused') ||
    text.includes('enotfound') ||
    text.includes('etimedout') ||
    text.includes('eai_again') ||
    text.includes('econnreset') ||
    text.includes('network') ||
    text.includes('socket') ||
    text.includes('tunnel') ||
    text.includes('certificate') ||
    text.includes('timeout') ||
    text.includes('aborted') ||
    text.includes('cancelled')
  );
}

export function formatSupabaseError(err: unknown, fallback = 'Erro ao comunicar com o Supabase.'): string {
  if (isNetworkFetchError(err)) {
    return 'Não foi possível conectar ao servidor do Supabase (falha de rede). Verifique se o projeto no Supabase está ativo e se a URL/chaves estão corretas.';
  }
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return fallback;
}

const SUPABASE_FETCH_TIMEOUT_MS = 12000;

async function supabaseFetch(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1]
): ReturnType<typeof fetch> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const maxAttempts = method === 'GET' || method === 'HEAD' ? 2 : 1;
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const timeoutSignal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(SUPABASE_FETCH_TIMEOUT_MS)
        : undefined;
    const signal =
      init?.signal && timeoutSignal && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([init.signal, timeoutSignal])
        : init?.signal ?? timeoutSignal;
    try {
      return await fetch(input, { ...init, signal });
    } catch (err) {
      lastError = err;
      if (attempt + 1 < maxAttempts && isNetworkFetchError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    cachedClientKey = '';
    cachedClient = null;
    return null;
  }
  const cacheTag = `${cfg.url}|${cfg.key}`;
  if (cachedClient && cachedClientKey === cacheTag) {
    return cachedClient;
  }
  cachedClientKey = cacheTag;
  cachedClient = createClient(cfg.url, cfg.key, {
    global: { fetch: supabaseFetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedClient;
}

export function isMissingTableError(error: SupabasePostgrestError | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    (error.message ?? '').toLowerCase().includes('could not find the table')
  );
}

export function isPermissionError(error: SupabasePostgrestError | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42501' ||
    (error.message ?? '').toLowerCase().includes('permission denied') ||
    (error.message ?? '').toLowerCase().includes('row-level security')
  );
}

export function isMissingColumnError(error: SupabasePostgrestError | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    (error.message ?? '').toLowerCase().includes('could not find the')
  );
}

// --- Domain <-> SQL row mappers ---

function mapVehicleToRow(v: Vehicle): Record<string, unknown> {
  return {
    id: v.id,
    plate: v.plate,
    brand: v.brand,
    model: v.model,
    year: v.year,
    engine: v.engine ?? '',
    fuel_type: v.fuelType,
    renavam: v.renavam ?? '',
    color: v.color ?? '',
    owner_document: v.ownerDocument ?? '',
    insurance: v.insurance ?? '',
    sub_fleet: v.subFleet ?? '',
    tag: v.tag ?? '',
    driver: v.driver ?? '',
    current_km: v.currentKm,
    status: v.status,
    oil_interval_km: v.oilIntervalKm,
    last_oil_km: v.lastOilKm,
    last_oil_date: v.lastOilDate ?? '',
    spark_plug_interval_km: v.sparkPlugIntervalKm,
    last_spark_plug_km: v.lastSparkPlugKm,
    last_spark_plug_date: v.lastSparkPlugDate ?? '',
    timing_belt_interval_km: v.timingBeltIntervalKm,
    last_timing_belt_km: v.lastTimingBeltKm,
    last_timing_belt_date: v.lastTimingBeltDate ?? '',
    brake_interval_km: v.brakeIntervalKm,
    last_brake_km: v.lastBrakeKm,
    last_brake_date: v.lastBrakeDate ?? '',
    notes: v.notes ?? null,
  };
}

function mapRowToVehicle(row: Record<string, unknown>): Vehicle {
  return {
    id: String(row.id),
    plate: String(row.plate ?? ''),
    brand: String(row.brand ?? ''),
    model: String(row.model ?? ''),
    year: Number(row.year ?? 2024),
    engine: String(row.engine ?? ''),
    fuelType: (row.fuel_type as Vehicle['fuelType']) ?? 'Flex',
    renavam: String(row.renavam ?? ''),
    color: String(row.color ?? ''),
    ownerDocument: String(row.owner_document ?? ''),
    insurance: String(row.insurance ?? ''),
    subFleet: String(row.sub_fleet ?? ''),
    tag: String(row.tag ?? ''),
    driver: String(row.driver ?? ''),
    currentKm: Number(row.current_km ?? 0),
    status: (row.status as Vehicle['status']) ?? 'operacional',
    oilIntervalKm: Number(row.oil_interval_km ?? 10000),
    lastOilKm: Number(row.last_oil_km ?? 0),
    lastOilDate: String(row.last_oil_date ?? ''),
    sparkPlugIntervalKm: Number(row.spark_plug_interval_km ?? 30000),
    lastSparkPlugKm: Number(row.last_spark_plug_km ?? 0),
    lastSparkPlugDate: String(row.last_spark_plug_date ?? ''),
    timingBeltIntervalKm: Number(row.timing_belt_interval_km ?? 50000),
    lastTimingBeltKm: Number(row.last_timing_belt_km ?? 0),
    lastTimingBeltDate: String(row.last_timing_belt_date ?? ''),
    brakeIntervalKm: Number(row.brake_interval_km ?? 25000),
    lastBrakeKm: Number(row.last_brake_km ?? 0),
    lastBrakeDate: String(row.last_brake_date ?? ''),
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapDriverToRow(d: Driver): Record<string, unknown> {
  return {
    id: d.id,
    name: d.name,
    cpf: d.cpf,
    phone: d.phone ?? '',
    cnh_number: d.cnhNumber,
    cnh_category: d.cnhCategory,
    cnh_expiry: d.cnhExpiry,
    status: d.status,
    photo_url: d.photoUrl ?? null,
    cnh_photo_url: d.cnhPhotoUrl ?? null,
    notes: d.notes ?? null,
  };
}

function mapRowToDriver(row: Record<string, unknown>): Driver {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    cpf: String(row.cpf ?? ''),
    phone: String(row.phone ?? ''),
    cnhNumber: String(row.cnh_number ?? ''),
    cnhCategory: String(row.cnh_category ?? ''),
    cnhExpiry: String(row.cnh_expiry ?? ''),
    status: (row.status as Driver['status']) ?? 'ativo',
    photoUrl: row.photo_url ? String(row.photo_url) : undefined,
    cnhPhotoUrl: row.cnh_photo_url ? String(row.cnh_photo_url) : undefined,
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapPartToRow(p: InventoryPart): Record<string, unknown> {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    quantity: p.quantity,
    min_quantity: p.minQuantity,
    unit: p.unit,
    unit_cost: p.unitCost,
    supplier: p.supplier ?? null,
    last_restock_date: p.lastRestockDate ?? '',
  };
}

function mapRowToPart(row: Record<string, unknown>): InventoryPart {
  return {
    id: String(row.id),
    sku: String(row.sku ?? ''),
    name: String(row.name ?? ''),
    category: String(row.category ?? 'Outros'),
    quantity: Number(row.quantity ?? 0),
    minQuantity: Number(row.min_quantity ?? 0),
    unit: (row.unit as InventoryPart['unit']) ?? 'un',
    unitCost: Number(row.unit_cost ?? 0),
    supplier: row.supplier ? String(row.supplier) : undefined,
    lastRestockDate: String(row.last_restock_date ?? ''),
  };
}

function mapRecordToRow(r: MaintenanceRecord): Record<string, unknown> {
  return {
    id: r.id,
    vehicle_id: r.vehicleId,
    category: r.category,
    type: r.type,
    date: r.date,
    odometer_km: r.odometerKm,
    workshop: r.workshop ?? '',
    technician: r.technician ?? '',
    labor_cost: r.laborCost,
    parts_cost: r.partsCost,
    total_cost: r.totalCost,
    parts_used: r.partsUsed ?? [],
    description: r.description ?? '',
  };
}

function mapRowToRecord(row: Record<string, unknown>): MaintenanceRecord {
  return {
    id: String(row.id),
    vehicleId: String(row.vehicle_id ?? ''),
    category: (row.category as MaintenanceRecord['category']) ?? 'Corretiva',
    type: (row.type as MaintenanceRecord['type']) ?? 'Preventiva',
    date: String(row.date ?? ''),
    odometerKm: Number(row.odometer_km ?? 0),
    workshop: String(row.workshop ?? ''),
    technician: String(row.technician ?? ''),
    laborCost: Number(row.labor_cost ?? 0),
    partsCost: Number(row.parts_cost ?? 0),
    totalCost: Number(row.total_cost ?? 0),
    partsUsed: Array.isArray(row.parts_used) ? (row.parts_used as PartUsage[]) : [],
    description: String(row.description ?? ''),
  };
}

function mapFineToRow(f: TrafficFine): Record<string, unknown> {
  return {
    id: f.id,
    driver_id: f.driverId,
    vehicle_id: f.vehicleId,
    date: f.date,
    due_date: f.dueDate,
    auto_number: f.autoNumber,
    infraction: f.infraction,
    gravity: f.gravity,
    points: f.points,
    amount: f.amount,
    status: f.status,
    location: f.location ?? '',
    notes: f.notes ?? null,
  };
}

function mapRowToFine(row: Record<string, unknown>): TrafficFine {
  return {
    id: String(row.id),
    driverId: String(row.driver_id ?? ''),
    vehicleId: String(row.vehicle_id ?? ''),
    date: String(row.date ?? ''),
    dueDate: String(row.due_date ?? ''),
    autoNumber: String(row.auto_number ?? ''),
    infraction: String(row.infraction ?? ''),
    gravity: (row.gravity as TrafficFine['gravity']) ?? 'Média',
    points: Number(row.points ?? 0),
    amount: Number(row.amount ?? 0),
    status: (row.status as TrafficFine['status']) ?? 'pendente',
    location: String(row.location ?? ''),
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function mapUserToRow(u: StoredUserRecord, includeAuthColumns = true): Record<string, unknown> {
  const row: Record<string, unknown> = {
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    active: u.active,
    permissions: u.permissions,
    password_hash: u.passwordHash,
    password_salt: u.passwordSalt,
    created_at: u.createdAt,
  };
  if (includeAuthColumns) {
    if (u.email !== undefined) row.email = u.email;
    if (u.authUserId !== undefined) row.auth_user_id = u.authUserId;
    if (u.lastLoginAt !== undefined) row.last_login_at = u.lastLoginAt;
  }
  return row;
}

function mapRowToUser(row: Record<string, unknown>): StoredUserRecord {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    username: String(row.username ?? ''),
    email: row.email ? String(row.email) : undefined,
    authUserId: row.auth_user_id ? String(row.auth_user_id) : undefined,
    role: (row.role as UserRole) ?? 'visualizador',
    active: Boolean(row.active),
    permissions: row.permissions as UserPermissions,
    passwordHash: String(row.password_hash ?? ''),
    passwordSalt: String(row.password_salt ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    lastLoginAt: (() => { const v = row.last_login_at ? String(row.last_login_at) : null; const t = v ? Date.parse(v) : NaN; return v && Number.isFinite(t) && t > 0 ? v : null; })(),
  };
}

// --- Official Supabase Authentication (auth.users) integration ---

function translateSupabaseAuthError(message: string | undefined): string {
  const lower = (message ?? '').toLowerCase();
  if (isNetworkFetchError(lower)) {
    return 'Não foi possível conectar ao Supabase Authentication (falha de rede). Verifique se o projeto Supabase está ativo e acessível.';
  }
  if (
    lower.includes('already been registered') ||
    lower.includes('already registered') ||
    lower.includes('email_exists') ||
    lower.includes('user already registered')
  ) {
    return 'Este e-mail já está cadastrado no Supabase Authentication.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Informe um endereço de e-mail válido para cadastro no Supabase Authentication.';
  }
  if (lower.includes('password') && (lower.includes('6') || lower.includes('short') || lower.includes('weak'))) {
    return 'A senha deve conter no mínimo 6 caracteres no Supabase Authentication.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Limite temporário de requisições no Supabase Authentication atingido. Aguarde instantes e tente novamente.';
  }
  if (lower.includes('signups not allowed')) {
    return 'O cadastro de novos usuários está desabilitado no painel Authentication do Supabase.';
  }
  return message || 'Não foi possível registrar o usuário no Supabase Authentication.';
}

export interface SupabaseAuthCreateResult {
  configured: boolean;
  created: boolean;
  authUserId?: string;
  method?: 'admin' | 'signup';
  emailConfirmed?: boolean;
  conflict?: boolean;
  networkError?: boolean;
  error?: string;
}

export async function createOfficialSupabaseAuthUser(params: {
  email: string;
  password: string;
  name: string;
  username: string;
  role: UserRole;
  fleetUserId: string;
}): Promise<SupabaseAuthCreateResult> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return { configured: false, created: false };
  }

  const metadata = {
    name: params.name,
    username: params.username,
    role: params.role,
    fleet_user_id: params.fleetUserId,
  };

  if (cfg.hasServiceRole) {
    const client = getSupabaseClient();
    if (!client) return { configured: false, created: false };

    try {
      const { data, error } = await client.auth.admin.createUser({
        email: params.email,
        password: params.password,
        email_confirm: true,
        user_metadata: metadata,
      });

      if (error) {
        const netErr = isNetworkFetchError(error);
        const msg = translateSupabaseAuthError(error.message);
        const conflict = msg.includes('já está cadastrado');
        return { configured: true, created: false, conflict, networkError: netErr, error: msg };
      }

      return {
        configured: true,
        created: true,
        authUserId: data.user?.id,
        method: 'admin',
        emailConfirmed: true,
      };
    } catch (err) {
      return {
        configured: true,
        created: false,
        networkError: isNetworkFetchError(err),
        error: formatSupabaseError(err),
      };
    }
  }

  // Fallback to official Supabase Auth public signUp with isolated ephemeral client
  const anonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY) || cfg.key;
  const ephemeralClient = createClient(cfg.url, anonKey, {
    global: { fetch: supabaseFetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  try {
    const { data, error } = await ephemeralClient.auth.signUp({
      email: params.email,
      password: params.password,
      options: {
        data: metadata,
      },
    });

    if (error) {
      const netErr = isNetworkFetchError(error);
      const msg = translateSupabaseAuthError(error.message);
      const conflict = msg.includes('já está cadastrado');
      return { configured: true, created: false, conflict, networkError: netErr, error: msg };
    }

    // Supabase returns empty identities[] when email already exists and confirmation is enabled
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        configured: true,
        created: false,
        conflict: true,
        error: 'Este e-mail já está cadastrado no Supabase Authentication.',
      };
    }

    return {
      configured: true,
      created: true,
      authUserId: data.user?.id,
      method: 'signup',
      emailConfirmed: Boolean(data.session || data.user?.email_confirmed_at),
    };
  } catch (err) {
    return {
      configured: true,
      created: false,
      networkError: isNetworkFetchError(err),
      error: formatSupabaseError(err),
    };
  }
}

export async function updateOfficialSupabaseAuthUser(
  authUserId: string | undefined,
  updates: {
    email?: string;
    password?: string;
    name: string;
    username: string;
    role: UserRole;
    active: boolean;
  }
): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg?.hasServiceRole || !authUserId) return;
  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client.auth.admin.updateUserById(authUserId, {
    ...(updates.email ? { email: updates.email, email_confirm: true } : {}),
    ...(updates.password ? { password: updates.password } : {}),
    ban_duration: updates.active ? 'none' : '876000h',
    user_metadata: {
      name: updates.name,
      username: updates.username,
      role: updates.role,
    },
  });

  if (error) {
    throw new Error(translateSupabaseAuthError(error.message));
  }
}

export async function deleteOfficialSupabaseAuthUser(authUserId: string | undefined): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg?.hasServiceRole || !authUserId) return;
  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client.auth.admin.deleteUser(authUserId);
  if (error && !error.message.toLowerCase().includes('not found')) {
    throw new Error(translateSupabaseAuthError(error.message));
  }
}

export async function hasAnyOfficialSupabaseAuthUser(): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg?.hasServiceRole) return false;
  const client = getSupabaseClient();
  if (!client) return false;

  try {
    const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 1 });
    if (error) return false;
    return Array.isArray(data?.users) && data.users.length > 0;
  } catch {
    return false;
  }
}

export async function verifyPasswordViaSupabaseAuth(
  email: string,
  password: string
): Promise<{
  valid: boolean;
  authUserId?: string;
  email?: string;
  name?: string;
  username?: string;
}> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { valid: false };
  const anonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY) || cfg.key;

  try {
    const res = await supabaseFetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      return { valid: false };
    }

    const payload = (await res.json().catch(() => null)) as {
      user?: {
        id?: string;
        email?: string;
        user_metadata?: Record<string, unknown>;
      };
    } | null;

    if (!payload?.user?.id) {
      return { valid: false };
    }
    const meta = payload.user.user_metadata ?? {};
    return {
      valid: true,
      authUserId: payload.user.id,
      email: payload.user.email ?? email,
      name: typeof meta.name === 'string' ? meta.name : undefined,
      username: typeof meta.username === 'string' ? meta.username : undefined,
    };
  } catch {
    return { valid: false };
  }
}

export async function sendSupabasePasswordRecoveryEmail(
  email: string,
  redirectTo: string
): Promise<{
  ok: boolean;
  networkError?: boolean;
  rateLimited?: boolean;
  notConfigured?: boolean;
  error?: string;
}> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return {
      ok: false,
      notConfigured: true,
      error:
        'A recuperação por e-mail requer integração ativa com o Supabase. Configure SUPABASE_URL e SUPABASE_ANON_KEY (e SUPABASE_SERVICE_ROLE_KEY) nas variáveis de ambiente ou solicite ao administrador a redefinição em Configurações → Usuários.',
    };
  }

  const anonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY) || cfg.key;
  const ephemeralClient = createClient(cfg.url, anonKey, {
    global: { fetch: supabaseFetch },
    auth: {
      flowType: 'implicit',
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  try {
    const { error } = await ephemeralClient.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      if (isNetworkFetchError(error)) {
        return {
          ok: false,
          networkError: true,
          error: formatSupabaseError(error),
        };
      }
      const lower = (error.message ?? '').toLowerCase();
      if (lower.includes('rate limit') || lower.includes('too many') || lower.includes('seconds')) {
        return {
          ok: false,
          rateLimited: true,
          error:
            'Muitas solicitações de recuperação seguidas. Aguarde alguns minutos antes de tentar novamente.',
        };
      }
      if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
        return { ok: false, error: 'Informe um endereço de e-mail válido.' };
      }
      if (lower.includes('not authorized') || lower.includes('email_address_not_authorized')) {
        return {
          ok: false,
          error:
            'O SMTP padrão do Supabase não autoriza o envio para este e-mail. Configure um servidor SMTP personalizado em Authentication → Emails → SMTP Settings no painel do Supabase.',
        };
      }
      if (
        lower.includes('error sending recovery email') ||
        lower.includes('smtp') ||
        lower.includes('unexpected_failure')
      ) {
        return {
          ok: false,
          error:
            'O Supabase não conseguiu enviar o e-mail de recuperação. Verifique a configuração de SMTP e os logs de Auth no painel do Supabase.',
        };
      }
      if (lower.includes('redirect') && (lower.includes('not allowed') || lower.includes('invalid'))) {
        return {
          ok: false,
          error: `A URL de redirecionamento (${redirectTo}) não está liberada no Supabase. Adicione-a em Authentication → URL Configuration → Redirect URLs.`,
        };
      }
      if (
        lower.includes('user not found') ||
        lower.includes('no user') ||
        lower.includes('not found')
      ) {
        // Privacy safeguard: avoid confirming whether an account exists
        return { ok: true };
      }
      return {
        ok: false,
        error: translateSupabaseAuthError(error.message),
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      networkError: isNetworkFetchError(err),
      error: formatSupabaseError(err),
    };
  }
}

export async function completeSupabasePasswordRecovery(params: {
  accessToken?: string;
  tokenHash?: string;
  newPassword: string;
}): Promise<{ ok: boolean; authUserId?: string; email?: string; error?: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return {
      ok: false,
      error: 'Integração com o Supabase não configurada neste servidor.',
    };
  }

  const anonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY) || cfg.key;
  let activeAccessToken = (params.accessToken ?? '').trim();

  try {
    if (!activeAccessToken && params.tokenHash) {
      const ephemeralClient = createClient(cfg.url, anonKey, {
        global: { fetch: supabaseFetch },
        auth: {
          flowType: 'implicit',
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      const { data, error } = await ephemeralClient.auth.verifyOtp({
        type: 'recovery',
        token_hash: params.tokenHash.trim(),
      });
      if (error || !data.session?.access_token) {
        return {
          ok: false,
          error: isNetworkFetchError(error)
            ? formatSupabaseError(error)
            : 'Link de recuperação inválido ou expirado. Solicite um novo e-mail.',
        };
      }
      activeAccessToken = data.session.access_token;
    }

    if (!activeAccessToken) {
      return {
        ok: false,
        error: 'Token de recuperação ausente ou expirado. Solicite um novo link por e-mail.',
      };
    }

    const res = await supabaseFetch(`${cfg.url}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${activeAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password: params.newPassword }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      id?: string;
      email?: string;
      msg?: string;
      message?: string;
      error_description?: string;
    };

    if (!res.ok) {
      const msg = payload.error_description || payload.msg || payload.message || '';
      const lower = msg.toLowerCase();
      if (lower.includes('same password') || lower.includes('different from the old')) {
        return { ok: false, error: 'A nova senha deve ser diferente da senha atual.' };
      }
      if (
        lower.includes('expired') ||
        lower.includes('invalid') ||
        res.status === 401 ||
        res.status === 403
      ) {
        return {
          ok: false,
          error: 'Link de recuperação expirado ou já utilizado. Solicite um novo e-mail.',
        };
      }
      return {
        ok: false,
        error: translateSupabaseAuthError(msg) || 'Não foi possível redefinir a senha.',
      };
    }

    return {
      ok: true,
      authUserId: payload.id,
      email: payload.email,
    };
  } catch (err) {
    return {
      ok: false,
      error: formatSupabaseError(err, 'Erro ao redefinir senha no Supabase Authentication.'),
    };
  }
}

// --- Connection & Schema Verification ---

export interface TableConnectionCheck {
  table: string;
  exists: boolean;
  readable: boolean;
  rlsRestricted: boolean;
  rowCount: number | null;
  error?: string;
}

export interface SupabaseConnectionReport {
  configured: boolean;
  hasServiceRole: boolean;
  allTablesExist: boolean;
  allOperationalTablesReadable: boolean;
  authReachable: boolean;
  tables: TableConnectionCheck[];
}

const REQUIRED_TABLES = [
  'fleet_users',
  'fleet_vehicles',
  'fleet_drivers',
  'fleet_part_categories',
  'fleet_parts',
  'fleet_maintenance_records',
  'fleet_fines',
] as const;

export async function verifySupabaseConnection(): Promise<SupabaseConnectionReport> {
  const cfg = getSupabaseConfig();
  const client = getSupabaseClient();
  if (!cfg || !client) {
    return {
      configured: false,
      hasServiceRole: false,
      allTablesExist: false,
      allOperationalTablesReadable: false,
      authReachable: false,
      tables: REQUIRED_TABLES.map((table) => ({
        table,
        exists: false,
        readable: false,
        rlsRestricted: false,
        rowCount: null,
        error: 'Variáveis SUPABASE_URL e SUPABASE_ANON_KEY não configuradas.',
      })),
    };
  }

  const tables = await Promise.all(
    REQUIRED_TABLES.map(async (table): Promise<TableConnectionCheck> => {
      const { count, error } = await client
        .from(table)
        .select('*', { count: 'exact', head: true });

      if (!error) {
        const rlsLikelyBlockingAnon = !cfg.hasServiceRole;
        return {
          table,
          exists: true,
          readable: !rlsLikelyBlockingAnon,
          rlsRestricted: rlsLikelyBlockingAnon,
          rowCount: typeof count === 'number' ? count : 0,
        };
      }

      if (isMissingTableError(error)) {
        return {
          table,
          exists: false,
          readable: false,
          rlsRestricted: false,
          rowCount: null,
          error: error.message,
        };
      }

      if (isPermissionError(error)) {
        return {
          table,
          exists: true,
          readable: false,
          rlsRestricted: true,
          rowCount: null,
          error: error.message,
        };
      }

      return {
        table,
        exists: false,
        readable: false,
        rlsRestricted: false,
        rowCount: null,
        error: formatSupabaseError(error),
      };
    })
  );

  let authReachable = false;
  try {
    const authRes = await supabaseFetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.key },
    });
    authReachable = authRes.ok;
  } catch {
    authReachable = false;
  }

  const allTablesExist = tables.every((t) => t.exists);
  const allOperationalTablesReadable = cfg.hasServiceRole
    ? tables.filter((t) => t.table !== 'fleet_users').every((t) => t.readable)
    : false;

  return {
    configured: true,
    hasServiceRole: cfg.hasServiceRole,
    allTablesExist,
    allOperationalTablesReadable,
    authReachable,
    tables,
  };
}

// --- Users repository (with graceful fallback when RLS blocks anon or table missing) ---

export type SupabaseUsersResult<T> =
  | { mode: 'supabase'; data: T }
  | { mode: 'fallback' };

export async function tryLoadSupabaseUsers(): Promise<SupabaseUsersResult<StoredUserRecord[]>> {
  const cfg = getSupabaseConfig();
  const client = getSupabaseClient();
  if (!cfg || !client || !cfg.hasServiceRole) return { mode: 'fallback' };

  try {
    const { data, error } = await client
      .from('fleet_users')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      if (isMissingTableError(error) || isPermissionError(error) || isNetworkFetchError(error)) {
        return { mode: 'fallback' };
      }
      throw new Error(formatSupabaseError(error));
    }

    return {
      mode: 'supabase',
      data: (data ?? []).map((row) => mapRowToUser(row as Record<string, unknown>)),
    };
  } catch (err) {
    if (isNetworkFetchError(err)) return { mode: 'fallback' };
    throw err;
  }
}

export async function tryInsertSupabaseUser(user: StoredUserRecord): Promise<boolean> {
  const cfg = getSupabaseConfig();
  const client = getSupabaseClient();
  if (!cfg || !client || !cfg.hasServiceRole) return false;
  try {
    const { error } = await client.from('fleet_users').insert(mapUserToRow(user, true));
    if (error) {
      if (isMissingColumnError(error)) {
        const retry = await client.from('fleet_users').insert(mapUserToRow(user, false));
        if (!retry.error) return true;
        if (
          isMissingTableError(retry.error) ||
          isPermissionError(retry.error) ||
          isNetworkFetchError(retry.error)
        ) {
          return false;
        }
        throw new Error(formatSupabaseError(retry.error));
      }
      if (isMissingTableError(error) || isPermissionError(error) || isNetworkFetchError(error)) {
        return false;
      }
      throw new Error(formatSupabaseError(error));
    }
    return true;
  } catch (err) {
    if (isNetworkFetchError(err)) return false;
    throw err;
  }
}

export async function tryUpdateSupabaseUser(user: StoredUserRecord): Promise<boolean> {
  const cfg = getSupabaseConfig();
  const client = getSupabaseClient();
  if (!cfg || !client || !cfg.hasServiceRole) return false;
  try {
    const { error } = await client
      .from('fleet_users')
      .update(mapUserToRow(user, true))
      .eq('id', user.id);
    if (error) {
      if (isMissingColumnError(error)) {
        const retry = await client
          .from('fleet_users')
          .update(mapUserToRow(user, false))
          .eq('id', user.id);
        if (!retry.error) return true;
        if (
          isMissingTableError(retry.error) ||
          isPermissionError(retry.error) ||
          isNetworkFetchError(retry.error)
        ) {
          return false;
        }
        throw new Error(formatSupabaseError(retry.error));
      }
      if (isMissingTableError(error) || isPermissionError(error) || isNetworkFetchError(error)) {
        return false;
      }
      throw new Error(formatSupabaseError(error));
    }
    return true;
  } catch (err) {
    if (isNetworkFetchError(err)) return false;
    throw err;
  }
}

export async function tryDeleteSupabaseUser(userId: string): Promise<boolean> {
  const cfg = getSupabaseConfig();
  const client = getSupabaseClient();
  if (!cfg || !client || !cfg.hasServiceRole) return false;
  try {
    const { error } = await client.from('fleet_users').delete().eq('id', userId);
    if (error) {
      if (isMissingTableError(error) || isPermissionError(error) || isNetworkFetchError(error)) {
        return false;
      }
      throw new Error(formatSupabaseError(error));
    }
    return true;
  } catch (err) {
    if (isNetworkFetchError(err)) return false;
    throw err;
  }
}

// --- Fleet domain repository ---

export interface FleetBootstrapResponse {
  configured: boolean;
  schemaReady: boolean;
  networkError?: boolean;
  data?: FleetBackupData;
  error?: string;
}

export async function fetchFleetBootstrap(): Promise<FleetBootstrapResponse> {
  const cfg = getSupabaseConfig();
  const client = getSupabaseClient();
  if (!cfg || !client) {
    return { configured: false, schemaReady: false };
  }

  if (!cfg.hasServiceRole) {
    return {
      configured: true,
      schemaReady: false,
      error:
        'Tabelas protegidas por RLS. Configure SUPABASE_SERVICE_ROLE_KEY nos Secrets para habilitar a sincronização segura no servidor.',
    };
  }

  try {
    const [vehiclesRes, driversRes, partsRes, categoriesRes, recordsRes, finesRes] =
      await Promise.all([
        client.from('fleet_vehicles').select('*').order('created_at', { ascending: false }),
        client.from('fleet_drivers').select('*').order('created_at', { ascending: false }),
        client.from('fleet_parts').select('*').order('created_at', { ascending: false }),
        client.from('fleet_part_categories').select('name').order('created_at', { ascending: true }),
        client.from('fleet_maintenance_records').select('*').order('date', { ascending: false }),
        client.from('fleet_fines').select('*').order('date', { ascending: false }),
      ]);

    const errors = [
      vehiclesRes.error,
      driversRes.error,
      partsRes.error,
      categoriesRes.error,
      recordsRes.error,
      finesRes.error,
    ].filter(Boolean);

    if (errors.length > 0) {
      const first = errors[0]!;
      if (isMissingTableError(first)) {
        return {
          configured: true,
          schemaReady: false,
          error: 'Tabelas do FleetCare ainda não criadas no Supabase.',
        };
      }
      return {
        configured: true,
        schemaReady: false,
        networkError: isNetworkFetchError(first),
        error: formatSupabaseError(first, 'Erro ao consultar o Supabase.'),
      };
    }

    const partCategories = (categoriesRes.data ?? [])
      .map((r) => String((r as { name: string }).name))
      .filter(Boolean);

    return {
      configured: true,
      schemaReady: true,
      data: {
        vehicles: (vehiclesRes.data ?? []).map((r) => mapRowToVehicle(r as Record<string, unknown>)),
        drivers: (driversRes.data ?? []).map((r) => mapRowToDriver(r as Record<string, unknown>)),
        parts: (partsRes.data ?? []).map((r) => mapRowToPart(r as Record<string, unknown>)),
        partCategories: partCategories.length > 0 ? partCategories : [...DEFAULT_PART_CATEGORIES],
        records: (recordsRes.data ?? []).map((r) => mapRowToRecord(r as Record<string, unknown>)),
        fines: (finesRes.data ?? []).map((r) => mapRowToFine(r as Record<string, unknown>)),
      },
    };
  } catch (err) {
    return {
      configured: true,
      schemaReady: false,
      networkError: isNetworkFetchError(err),
      error: formatSupabaseError(err, 'Erro ao consultar o Supabase.'),
    };
  }
}

export async function upsertVehicleInSupabase(vehicle: Vehicle): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('fleet_vehicles')
    .upsert(mapVehicleToRow(vehicle), { onConflict: 'id' });
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function updateVehicleOdometerInSupabase(vehicleId: string, currentKm: number): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('fleet_vehicles')
    .update({ current_km: currentKm })
    .eq('id', vehicleId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function deleteVehicleInSupabase(vehicleId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('fleet_vehicles').delete().eq('id', vehicleId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function upsertDriverInSupabase(driver: Driver): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('fleet_drivers')
    .upsert(mapDriverToRow(driver), { onConflict: 'id' });
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function deleteDriverInSupabase(driverId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('fleet_drivers').delete().eq('id', driverId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function upsertPartInSupabase(part: InventoryPart): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('fleet_parts')
    .upsert(mapPartToRow(part), { onConflict: 'id' });
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function restockPartInSupabase(
  partId: string,
  addQty: number,
  newUnitCost: number,
  restockDate: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { data: existing, error: fetchError } = await client
    .from('fleet_parts')
    .select('quantity')
    .eq('id', partId)
    .maybeSingle();
  if (fetchError) {
    if (isMissingTableError(fetchError)) return;
    throw new Error(formatSupabaseError(fetchError));
  }
  const currentQty = Number((existing as { quantity?: number } | null)?.quantity ?? 0);
  const { error } = await client
    .from('fleet_parts')
    .update({
      quantity: Math.max(0, currentQty + addQty),
      unit_cost: newUnitCost,
      last_restock_date: restockDate,
    })
    .eq('id', partId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function deletePartInSupabase(partId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('fleet_parts').delete().eq('id', partId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function addPartCategoryInSupabase(name: PartCategory): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('fleet_part_categories')
    .upsert({ name }, { onConflict: 'name' });
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function deletePartCategoryInSupabase(
  name: PartCategory,
  fallbackCategory: PartCategory
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error: updateErr } = await client
    .from('fleet_parts')
    .update({ category: fallbackCategory })
    .eq('category', name);
  if (updateErr && !isMissingTableError(updateErr)) throw new Error(formatSupabaseError(updateErr));

  const { error: delErr } = await client
    .from('fleet_part_categories')
    .delete()
    .eq('name', name);
  if (delErr && !isMissingTableError(delErr)) throw new Error(formatSupabaseError(delErr));
}

export async function createMaintenanceInSupabase(
  record: MaintenanceRecord,
  deductions: { partId: string; quantity: number }[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const { error: insertErr } = await client
    .from('fleet_maintenance_records')
    .insert(mapRecordToRow(record));
  if (insertErr) {
    if (isMissingTableError(insertErr)) return;
    throw new Error(formatSupabaseError(insertErr));
  }

  for (const ded of deductions) {
    const { data: partRow } = await client
      .from('fleet_parts')
      .select('quantity')
      .eq('id', ded.partId)
      .maybeSingle();
    if (partRow) {
      const nextQty = Math.max(0, Number((partRow as { quantity: number }).quantity) - ded.quantity);
      await client.from('fleet_parts').update({ quantity: nextQty }).eq('id', ded.partId);
    }
  }

  const { data: vehicleRow } = await client
    .from('fleet_vehicles')
    .select('current_km')
    .eq('id', record.vehicleId)
    .maybeSingle();

  if (vehicleRow) {
    const prevKm = Number((vehicleRow as { current_km: number }).current_km ?? 0);
    const vehicleUpdate: Record<string, unknown> = {
      current_km: Math.max(prevKm, record.odometerKm),
    };

    if (record.category === 'Troca de Óleo') {
      vehicleUpdate.last_oil_km = record.odometerKm;
      vehicleUpdate.last_oil_date = record.date;
    } else if (record.category === 'Velas de Ignição') {
      vehicleUpdate.last_spark_plug_km = record.odometerKm;
      vehicleUpdate.last_spark_plug_date = record.date;
    } else if (record.category === 'Correia Dentada') {
      vehicleUpdate.last_timing_belt_km = record.odometerKm;
      vehicleUpdate.last_timing_belt_date = record.date;
    } else if (record.category === 'Freios') {
      vehicleUpdate.last_brake_km = record.odometerKm;
      vehicleUpdate.last_brake_date = record.date;
    } else if (record.category === 'Revisão Geral') {
      vehicleUpdate.last_oil_km = record.odometerKm;
      vehicleUpdate.last_oil_date = record.date;
      vehicleUpdate.last_brake_km = record.odometerKm;
      vehicleUpdate.last_brake_date = record.date;
    }

    await client.from('fleet_vehicles').update(vehicleUpdate).eq('id', record.vehicleId);
  }
}

export async function deleteMaintenanceInSupabase(recordId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('fleet_maintenance_records').delete().eq('id', recordId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function upsertFineInSupabase(fine: TrafficFine): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('fleet_fines')
    .upsert(mapFineToRow(fine), { onConflict: 'id' });
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function updateFineStatusInSupabase(
  fineId: string,
  status: TrafficFine['status']
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('fleet_fines')
    .update({ status })
    .eq('id', fineId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function deleteFineInSupabase(fineId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('fleet_fines').delete().eq('id', fineId);
  if (error && !isMissingTableError(error)) throw new Error(formatSupabaseError(error));
}

export async function syncFleetDataInSupabase(
  incoming: Partial<FleetBackupData>,
  mode: 'replace' | 'merge'
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  const replaceTable = async (
    table: string,
    rows: Record<string, unknown>[],
    keyCol = 'id'
  ) => {
    if (mode === 'replace') {
      const { error: delErr } = await client.from(table).delete().not(keyCol, 'is', null);
      if (delErr) {
        if (isMissingTableError(delErr)) return;
        throw new Error(formatSupabaseError(delErr));
      }
      if (rows.length > 0) {
        const { error: insErr } = await client.from(table).insert(rows);
        if (insErr) throw new Error(formatSupabaseError(insErr));
      }
      return;
    }

    if (rows.length > 0) {
      const { error: upsertErr } = await client
        .from(table)
        .upsert(rows, { onConflict: keyCol, ignoreDuplicates: true });
      if (upsertErr && !isMissingTableError(upsertErr)) {
        throw new Error(formatSupabaseError(upsertErr));
      }
    }
  };

  if (incoming.vehicles) {
    await replaceTable('fleet_vehicles', incoming.vehicles.map(mapVehicleToRow));
  }
  if (incoming.drivers) {
    await replaceTable('fleet_drivers', incoming.drivers.map(mapDriverToRow));
  }
  if (incoming.partCategories) {
    const uniqueCats = Array.from(
      new Set(incoming.partCategories.map((c) => c.trim()).filter(Boolean))
    );
    await replaceTable(
      'fleet_part_categories',
      uniqueCats.map((name) => ({ name })),
      'name'
    );
  }
  if (incoming.parts) {
    await replaceTable('fleet_parts', incoming.parts.map(mapPartToRow));
  }
  if (incoming.records) {
    await replaceTable('fleet_maintenance_records', incoming.records.map(mapRecordToRow));
  }
  if (incoming.fines) {
    await replaceTable('fleet_fines', incoming.fines.map(mapFineToRow));
  }
}


// --- Cloud backups (fleet_backups) ---
export interface CloudBackupMeta { id: string; createdAt: string; createdBy: string; label: string; kind: string; counts: Record<string, number>; }
function backupCounts(data: FleetBackupData): Record<string, number> {
  return { vehicles: data.vehicles.length, drivers: data.drivers.length, records: data.records.length, parts: data.parts.length, partCategories: data.partCategories.length, fines: data.fines.length };
}
function requireBackupClient() {
  const cfg = getSupabaseConfig(); const client = getSupabaseClient();
  if (!cfg || !client || !cfg.hasServiceRole) throw new Error('Backup em nuvem requer Supabase configurado com service role no servidor.');
  return client;
}
export async function createCloudBackup(data: FleetBackupData, createdBy: string, label: string, kind = 'manual'): Promise<CloudBackupMeta> {
  const client = requireBackupClient();
  const row = { id: `bkp-${Date.now()}-${Math.random().toString(36).slice(2,10)}`, created_by: createdBy, label: label.slice(0,120), kind, counts: backupCounts(data), data };
  const { data: inserted, error } = await client.from('fleet_backups').insert(row).select('id,created_at,created_by,label,kind,counts').single();
  if (error) throw new Error(isMissingTableError(error) ? 'Tabela fleet_backups ainda não criada. Execute a migração em supabase/schema.sql no Supabase.' : formatSupabaseError(error));
  return { id: String(inserted.id), createdAt: String(inserted.created_at), createdBy: String(inserted.created_by ?? ''), label: String(inserted.label ?? ''), kind: String(inserted.kind ?? 'manual'), counts: (inserted.counts as Record<string,number>) ?? {} };
}
export async function listCloudBackups(): Promise<CloudBackupMeta[]> {
  const client = requireBackupClient();
  const { data, error } = await client.from('fleet_backups').select('id,created_at,created_by,label,kind,counts').order('created_at',{ascending:false}).limit(50);
  if (error) throw new Error(isMissingTableError(error) ? 'Tabela fleet_backups ainda não criada. Execute a migração em supabase/schema.sql no Supabase.' : formatSupabaseError(error));
  return (data ?? []).map((r:any)=>({ id:String(r.id), createdAt:String(r.created_at), createdBy:String(r.created_by??''), label:String(r.label??''), kind:String(r.kind??'manual'), counts:(r.counts as Record<string,number>)??{} }));
}
export async function getCloudBackup(id: string): Promise<{ meta: CloudBackupMeta; data: FleetBackupData } | null> {
  const client = requireBackupClient();
  const { data, error } = await client.from('fleet_backups').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(isMissingTableError(error) ? 'Tabela fleet_backups ainda não criada. Execute a migração em supabase/schema.sql no Supabase.' : formatSupabaseError(error));
  if (!data) return null;
  return { meta:{ id:String(data.id), createdAt:String(data.created_at), createdBy:String(data.created_by??''), label:String(data.label??''), kind:String(data.kind??'manual'), counts:(data.counts as Record<string,number>)??{} }, data: data.data as FleetBackupData };
}
export async function deleteCloudBackup(id: string): Promise<void> {
  const client = requireBackupClient();
  const { error } = await client.from('fleet_backups').delete().eq('id', id);
  if (error) throw new Error(formatSupabaseError(error));
}
