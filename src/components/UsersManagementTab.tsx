import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  createRolePresetPermissions,
  NavSection,
  ROLE_LABELS,
  SystemUser,
  UserPermissions,
  UserRole,
} from '../types/fleet';

interface UsersManagementTabProps {
  authToken: string;
  currentUser: SystemUser;
  onNotify: (msg: string) => void;
  onCurrentUserUpdated: (user: SystemUser) => void;
}

const SECTION_LABELS: { id: NavSection; label: string }[] = [
  { id: 'dashboard', label: 'Visão Geral' },
  { id: 'fleet', label: 'Frota' },
  { id: 'drivers', label: 'Motoristas' },
  { id: 'maintenance', label: 'Manutenções' },
  { id: 'inventory', label: 'Estoque de Peças' },
  { id: 'fines', label: 'Multas' },
  { id: 'reports', label: 'Relatórios' },
  { id: 'settings', label: 'Configurações' },
];

interface UserFormState {
  id?: string;
  name: string;
  email: string;
  username: string;
  password: string;
  role: UserRole;
  active: boolean;
  permissions: UserPermissions;
}

function emptyUserForm(): UserFormState {
  return {
    name: '',
    email: '',
    username: '',
    password: '',
    role: 'operador',
    active: true,
    permissions: createRolePresetPermissions('operador'),
  };
}

export function UsersManagementTab({
  authToken,
  currentUser,
  onNotify,
  onCurrentUserUpdated,
}: UsersManagementTabProps) {
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<UserFormState | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { users?: SystemUser[]; error?: string };
      if (!res.ok || !data.users) {
        setLoadError(data.error ?? 'Não foi possível carregar os usuários.');
        return;
      }
      setUsers(data.users);
    } catch {
      setLoadError('Falha ao conectar ao servidor para listar os usuários.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const stats = useMemo(() => {
    const active = users.filter((u) => u.active).length;
    const admins = users.filter((u) => u.active && u.permissions.actions.canManageUsers).length;
    return { total: users.length, active, admins };
  }, [users]);

  const handleOpenCreate = () => {
    setFormError(null);
    setShowPassword(false);
    setEditing(emptyUserForm());
  };

  const handleOpenEdit = (user: SystemUser) => {
    setFormError(null);
    setShowPassword(false);
    setEditing({
      id: user.id,
      name: user.name,
      email: user.email ?? '',
      username: user.username,
      password: '',
      role: user.role,
      active: user.active,
      permissions: {
        sections: { ...user.permissions.sections },
        actions: { ...user.permissions.actions },
      },
    });
  };

  const handleRoleChange = (role: UserRole) => {
    setEditing((prev) =>
      prev
        ? {
            ...prev,
            role,
            permissions: createRolePresetPermissions(role),
          }
        : null
    );
  };

  const toggleSectionPerm = (section: NavSection) => {
    setEditing((prev) =>
      prev
        ? {
            ...prev,
            permissions: {
              ...prev.permissions,
              sections: {
                ...prev.permissions.sections,
                [section]: !prev.permissions.sections[section],
              },
            },
          }
        : null
    );
  };

  const toggleActionPerm = (key: keyof UserPermissions['actions']) => {
    setEditing((prev) => {
      if (!prev) return null;
      const nextVal = !prev.permissions.actions[key];
      const nextActions = { ...prev.permissions.actions, [key]: nextVal };
      const nextSections = { ...prev.permissions.sections };
      if (
        (key === 'canManageUsers' || key === 'canManageBackup') &&
        nextVal
      ) {
        nextSections.settings = true;
      }
      return {
        ...prev,
        permissions: {
          sections: nextSections,
          actions: nextActions,
        },
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFormError(null);

    const normalizedEmail = editing.email.trim().toLowerCase();
    if (!editing.id && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setFormError('Informe um e-mail válido para cadastro no Supabase Authentication.');
      return;
    }

    if (!editing.id && editing.password.length < 6) {
      setFormError('A senha inicial deve ter no mínimo 6 caracteres.');
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(editing.id);
      const url = isEdit ? `/api/users/${editing.id}` : '/api/users';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: editing.name.trim(),
          email: normalizedEmail,
          username: editing.username.trim().toLowerCase(),
          password: editing.password,
          role: editing.role,
          active: editing.active,
          permissions: editing.permissions,
        }),
      });

      const payload = (await res.json()) as {
        user?: SystemUser;
        supabaseAuthSynced?: boolean;
        emailConfirmationPending?: boolean;
        warning?: string;
        error?: string;
      };
      if (!res.ok || !payload.user) {
        setFormError(payload.error ?? 'Erro ao salvar usuário.');
        return;
      }

      if (isEdit) {
        setUsers((prev) =>
          prev.map((u) => (u.id === payload.user!.id ? payload.user! : u))
        );
        if (payload.user.id === currentUser.id) {
          onCurrentUserUpdated(payload.user);
        }
        onNotify(payload.warning ?? `Usuário "${payload.user.username}" atualizado.`);
      } else {
        setUsers((prev) => [...prev, payload.user!]);
        onNotify(
          payload.warning
            ? payload.warning
            : payload.supabaseAuthSynced
              ? payload.emailConfirmationPending
                ? `Usuário "${payload.user.username}" cadastrado no Supabase Authentication (confirmação enviada por e-mail).`
                : `Usuário "${payload.user.username}" cadastrado no Supabase Authentication.`
              : `Usuário "${payload.user.username}" cadastrado.`
        );
      }
      setEditing(null);
    } catch {
      setFormError('Falha de comunicação ao salvar usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async (user: SystemUser) => {
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const payload = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        onNotify(payload.error ?? 'Não foi possível excluir o usuário.');
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDeleteId(null);
      onNotify(`Usuário "${user.username}" removido.`);
    } catch {
      onNotify('Falha ao excluir usuário.');
    }
  };

  const formatLastLogin = (u: SystemUser): string => {
    if (!u.lastLoginAt) return '—';
    const d = new Date(u.lastLoginAt);
    if (Number.isNaN(d.getTime()) || d.getTime() <= 0) return '—';
    return new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(d);
  };
  const formatActionSummary = (u: SystemUser): string => {
    const flags: string[] = [];
    if (u.permissions.actions.canEdit) flags.push('Edição');
    if (u.permissions.actions.canDelete) flags.push('Exclusão');
    if (u.permissions.actions.canManageUsers) flags.push('Usuários');
    if (u.permissions.actions.canManageBackup) flags.push('Backup');
    return flags.length > 0 ? flags.join(' · ') : 'Somente leitura';
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Usuários e Permissões de Acesso
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Cadastre contas com login, senha e controle granular de abas e operações permitidas no
            sistema.
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Total cadastrados:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.total}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Ativos:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.active}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Administradores:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.admins}
              </strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Cadastrar Usuário</span>
        </button>
      </section>

      {/* Users Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loadError && (
          <div className="p-4 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900/70">
            {loadError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-6">Usuário / Login</th>
                <th className="py-3 px-4">Perfil</th>
                <th className="py-3 px-4">Abas Liberadas</th>
                <th className="py-3 px-4">Permissões</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-4">Último acesso</th>
                <th className="py-3 px-6 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 px-6 text-center text-slate-500 dark:text-slate-400">
                    Carregando usuários...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-6 text-center text-slate-500 dark:text-slate-400">
                    Nenhum usuário cadastrado no armazenamento local do servidor.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const enabledSections = SECTION_LABELS.filter(
                    (s) => user.permissions.sections[s.id]
                  );
                  const isSelf = user.id === currentUser.id;

                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-6">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {user.name}
                          {isSelf && (
                            <span className="ml-2 text-[11px] font-normal text-blue-600 dark:text-blue-400">
                              (você)
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {user.username}
                          {user.email ? ` · ${user.email}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          {user.role === 'admin' && (
                            <ShieldCheck
                              className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400"
                              aria-hidden="true"
                            />
                          )}
                          <span>{ROLE_LABELS[user.role]}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {enabledSections.length}/{SECTION_LABELS.length}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500 mx-1.5">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {enabledSections.map((s) => s.label).join(', ')}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatActionSummary(user)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        {user.active ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Ativo</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
                            <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Bloqueado</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">{formatLastLogin(user)}</td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        {confirmDeleteId === user.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(user)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                            >
                              Excluir
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(user)}
                              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                              aria-label={`Editar usuário ${user.username}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => setConfirmDeleteId(user.id)}
                              title={
                                isSelf
                                  ? 'Não é possível excluir o usuário conectado'
                                  : `Excluir usuário ${user.username}`
                              }
                              className="p-2 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400 rounded-md transition-colors"
                              aria-label={`Remover usuário ${user.username}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit User Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {editing.id ? 'Editar Usuário e Permissões' : 'Cadastrar Novo Usuário'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Defina credenciais de acesso, módulos visíveis e permissões operacionais
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Fechar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nome Completo *
                  </label>
                  <input
                    required
                    type="text"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Ex: Mariana Oliveira"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    E-mail (Supabase Auth) {editing.id ? '' : '*'}
                  </label>
                  <input
                    required={!editing.id}
                    type="email"
                    value={editing.email}
                    onChange={(e) => {
                      const nextEmail = e.target.value.toLowerCase();
                      setEditing((prev) => {
                        if (!prev) return null;
                        const prevAutoUser = prev.email
                          .trim()
                          .toLowerCase()
                          .split('@')[0]
                          .replace(/[^a-z0-9._-]/g, '');
                        const shouldAutoFillUsername =
                          !prev.id && (!prev.username || prev.username === prevAutoUser);
                        const nextAutoUser = nextEmail
                          .trim()
                          .split('@')[0]
                          .replace(/[^a-z0-9._-]/g, '');
                        return {
                          ...prev,
                          email: nextEmail,
                          username: shouldAutoFillUsername ? nextAutoUser : prev.username,
                        };
                      });
                    }}
                    placeholder="mariana@empresa.com"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Login de Acesso *
                  </label>
                  <input
                    required
                    type="text"
                    value={editing.username}
                    onChange={(e) =>
                      setEditing({ ...editing, username: e.target.value.toLowerCase() })
                    }
                    placeholder="mariana.frota"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {editing.id ? 'Nova Senha (opcional)' : 'Senha de Acesso *'}
                  </label>
                  <div className="relative">
                    <input
                      required={!editing.id}
                      type={showPassword ? 'text' : 'password'}
                      value={editing.password}
                      onChange={(e) => setEditing({ ...editing, password: e.target.value })}
                      placeholder={editing.id ? 'Manter atual' : 'Mín. 6 dígitos'}
                      autoComplete="new-password"
                      className="w-full pl-3 pr-9 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Perfil Base
                  </label>
                  <select
                    value={editing.role}
                    onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="admin">Administrador</option>
                    <option value="gestor">Gestor de Frota</option>
                    <option value="operador">Operador</option>
                    <option value="visualizador">Visualizador</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Situação
                  </label>
                  <select
                    value={editing.active ? 'ativo' : 'bloqueado'}
                    onChange={(e) =>
                      setEditing({ ...editing, active: e.target.value === 'ativo' })
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="bloqueado">Bloqueado</option>
                  </select>
                </div>
              </div>

              {/* Modules Access */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Abas Visíveis para este Usuário
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {SECTION_LABELS.map((sec) => (
                    <label
                      key={sec.id}
                      className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 cursor-pointer text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={editing.permissions.sections[sec.id]}
                        onChange={() => toggleSectionPerm(sec.id)}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 shrink-0"
                      />
                      <span className="truncate">{sec.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Action Permissions */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Permissões de Operação
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        key: 'canEdit',
                        label: 'Cadastrar e editar registros',
                        hint: 'Veículos, motoristas, peças, multas e ordens de serviço',
                      },
                      {
                        key: 'canDelete',
                        label: 'Excluir registros',
                        hint: 'Permite apagar lançamentos do histórico e cadastros',
                      },
                      {
                        key: 'canManageUsers',
                        label: 'Gerenciar usuários e permissões',
                        hint: 'Libera o menu Usuários dentro de Configurações',
                      },
                      {
                        key: 'canManageBackup',
                        label: 'Gerenciar backup e dados',
                        hint: 'Exportar, importar backup JSON e restaurar base',
                      },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={editing.permissions.actions[item.key]}
                        onChange={() => toggleActionPerm(item.key)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.hint}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-lg px-3 py-2.5"
                >
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                >
                  {saving ? 'Salvando...' : 'Salvar Usuário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
