import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Sun,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { SystemUser } from '../types/fleet';

interface LoginViewProps {
  needsSetup: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: SystemUser, warning?: string) => void;
}

type AuthViewMode = 'login' | 'setup' | 'forgot' | 'reset';

interface RecoveryParams {
  isRecoveryPath: boolean;
  accessToken: string;
  tokenHash: string;
  linkError: string;
}

function translateRecoveryLinkError(errorCode: string, errorDescription: string): string {
  const combined = `${errorCode} ${errorDescription}`.toLowerCase();
  if (combined.includes('otp_expired') || combined.includes('expired')) {
    return 'O link de recuperação expirou ou já foi utilizado. Solicite um novo link.';
  }
  if (combined.includes('access_denied') || combined.includes('invalid')) {
    return 'Link de recuperação inválido ou não autorizado. Solicite um novo link.';
  }
  return errorDescription || 'Link de redefinição inválido ou expirado. Solicite um novo link de recuperação.';
}

function extractRecoveryFromLocation(): RecoveryParams {
  if (typeof window === 'undefined') {
    return { isRecoveryPath: false, accessToken: '', tokenHash: '', linkError: '' };
  }

  const pathname = window.location.pathname;
  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const hashType = hashParams.get('type');
  const queryType = searchParams.get('type');
  const accessToken = hashParams.get('access_token') ?? '';
  const tokenHash =
    searchParams.get('token_hash') ||
    hashParams.get('token_hash') ||
    (queryType === 'recovery' ? searchParams.get('token') || '' : '') ||
    (hashType === 'recovery' ? hashParams.get('token') || '' : '');

  const rawError = searchParams.get('error') ?? hashParams.get('error') ?? '';
  const rawErrorCode = searchParams.get('error_code') ?? hashParams.get('error_code') ?? '';
  const rawErrorDesc =
    searchParams.get('error_description') ?? hashParams.get('error_description') ?? '';
  const hasLinkError = Boolean(rawError || rawErrorCode || rawErrorDesc);

  const isRecoveryPath =
    pathname === '/redefinir-senha' ||
    hashType === 'recovery' ||
    queryType === 'recovery' ||
    Boolean(accessToken && hashType === 'recovery') ||
    Boolean(tokenHash && (queryType === 'recovery' || hashType === 'recovery')) ||
    (pathname === '/redefinir-senha' && hasLinkError);

  const linkError =
    isRecoveryPath && hasLinkError
      ? translateRecoveryLinkError(rawErrorCode || rawError, rawErrorDesc)
      : '';

  return { isRecoveryPath, accessToken, tokenHash, linkError };
}

export function LoginView({
  needsSetup,
  theme,
  onToggleTheme,
  onAuthenticated,
}: LoginViewProps) {
  const [recoveryParams, setRecoveryParams] = useState<RecoveryParams>(() =>
    extractRecoveryFromLocation()
  );

  const [mode, setMode] = useState<AuthViewMode>(() => {
    if (recoveryParams.isRecoveryPath) return 'reset';
    return needsSetup ? 'setup' : 'login';
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (recoveryParams.isRecoveryPath) {
      if (window.location.hash || window.location.search) {
        window.history.replaceState(null, '', '/redefinir-senha');
      }
      setMode('reset');
      return;
    }
    setMode((prev) => {
      if (prev === 'forgot' || prev === 'reset') return prev;
      return needsSetup ? 'setup' : 'login';
    });
  }, [needsSetup, recoveryParams.isRecoveryPath]);

  const goToMode = (nextMode: AuthViewMode, prefillIdentifier?: string) => {
    setMode(nextMode);
    setError(null);
    setSuccessMsg(null);
    if (prefillIdentifier) {
      setUsername(prefillIdentifier);
    }
    if (nextMode === 'login' && window.location.pathname === '/redefinir-senha') {
      window.history.replaceState(null, '', '/');
      setRecoveryParams({ isRecoveryPath: false, accessToken: '', tokenHash: '', linkError: '' });
    }
  };

  const handleSetupEmailChange = (val: string) => {
    setEmail(val);
    if (!usernameTouched) {
      const localPart = val
        .trim()
        .toLowerCase()
        .split('@')[0]
        .replace(/[^a-z0-9._-]/g, '');
      setUsername(localPart);
    }
  };

  const handleLoginOrSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setSuccessMsg(null);

    if (mode === 'setup') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError('Informe um e-mail válido para cadastro no Supabase Authentication.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas informadas não coincidem.');
        return;
      }
      if (password.length < 6) {
        setError('A senha deve ter pelo menos 6 caracteres.');
        return;
      }
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const endpoint = mode === 'setup' ? '/api/auth/bootstrap' : '/api/auth/login';
      const body =
        mode === 'setup'
          ? {
              name: name.trim(),
              email: email.trim().toLowerCase(),
              username: username.trim().toLowerCase(),
              password,
            }
          : { username: username.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const payload = (await res.json()) as {
        token?: string;
        user?: SystemUser;
        warning?: string;
        alreadyRegistered?: boolean;
        error?: string;
      };

      if (!res.ok || !payload.token || !payload.user) {
        if (mode === 'setup' && payload.alreadyRegistered) {
          goToMode('login', email.trim().toLowerCase());
          setError(
            payload.error ??
              'Já existe um administrador cadastrado. Utilize o login normal.'
          );
          return;
        }
        setError(payload.error ?? 'Não foi possível validar o acesso.');
        return;
      }

      onAuthenticated(payload.token, payload.user, payload.warning);
    } catch {
      setError('Falha de conexão com o servidor. Tente novamente.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setSuccessMsg(null);

    const trimmed = recoveryIdentifier.trim();
    if (!trimmed) {
      setError('Informe seu e-mail ou login cadastrado.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: trimmed }),
      });

      const payload = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setError(payload.error ?? 'Não foi possível enviar o link de recuperação.');
        return;
      }

      setSuccessMsg(
        payload.message ??
          'Se o e-mail estiver cadastrado, enviamos um link para redefinir sua senha.'
      );
    } catch {
      setError('Falha de comunicação com o servidor. Tente novamente.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);
    setSuccessMsg(null);

    if (newPassword.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('As senhas informadas não coincidem.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: recoveryParams.accessToken,
          tokenHash: recoveryParams.tokenHash,
          newPassword,
        }),
      });

      const payload = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setError(payload.error ?? 'Não foi possível redefinir sua senha.');
        return;
      }

      setSuccessMsg(payload.message ?? 'Senha redefinida com sucesso! Redirecionando...');
      setNewPassword('');
      setConfirmNewPassword('');
      window.setTimeout(() => {
        goToMode('login');
      }, 1800);
    } catch {
      setError('Falha de comunicação com o servidor ao redefinir a senha.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const headerMeta = (() => {
    if (mode === 'setup') {
      return {
        icon: <UserCheck className="w-4 h-4" aria-hidden="true" />,
        eyebrow: 'Primeiro Acesso',
        title: 'Configurar Administrador Inicial',
        subtitle:
          'Nenhum administrador foi identificado no sistema. Crie a primeira conta administrativa para começar.',
      };
    }
    if (mode === 'forgot') {
      return {
        icon: <Mail className="w-4 h-4" aria-hidden="true" />,
        eyebrow: 'Recuperação de Acesso',
        title: 'Recuperar Senha',
        subtitle:
          'Informe o e-mail (ou login) cadastrado para receber o link de redefinição de senha.',
      };
    }
    if (mode === 'reset') {
      return {
        icon: <KeyRound className="w-4 h-4" aria-hidden="true" />,
        eyebrow: 'Redefinição de Senha',
        title: 'Definir Nova Senha',
        subtitle:
          'Escolha uma nova senha segura (mínimo de 6 caracteres) para voltar a acessar o sistema.',
      };
    }
    return {
      icon: <Lock className="w-4 h-4" aria-hidden="true" />,
      eyebrow: 'Controle de Acesso',
      title: 'Entrar no FleetCare',
      subtitle:
        'Informe seu login ou e-mail e senha cadastrados para acessar o painel de gestão da frota.',
    };
  })();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            FleetCare
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          aria-label="Alternar tema claro ou escuro"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Modo Claro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>Modo Escuro</span>
            </>
          )}
        </button>
      </div>

      <div className="w-full max-w-md mx-auto my-8">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400 mb-1">
              {headerMeta.icon}
              <span>{headerMeta.eyebrow}</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {headerMeta.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {headerMeta.subtitle}
            </p>
          </div>

          {/* Mode: Forgot Password */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="p-6 space-y-4">
              <div>
                <label
                  htmlFor="forgot-identifier"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  E-mail ou Login Cadastrado *
                </label>
                <input
                  id="forgot-identifier"
                  required
                  type="text"
                  value={recoveryIdentifier}
                  onChange={(e) => setRecoveryIdentifier(e.target.value)}
                  placeholder="seu@email.com ou login"
                  autoComplete="email"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-lg px-3 py-2.5"
                >
                  {error}
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/70 rounded-lg px-3 py-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{successMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting ? 'Enviando link...' : 'Enviar Link de Recuperação'}
              </button>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
                <button
                  type="button"
                  onClick={() => goToMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Voltar para o login</span>
                </button>
              </div>
            </form>
          )}

          {/* Mode: Reset Password (/redefinir-senha) */}
          {mode === 'reset' && (
            <form onSubmit={handleResetSubmit} className="p-6 space-y-4">
              {!recoveryParams.accessToken && !recoveryParams.tokenHash ? (
                <div className="space-y-4">
                  <div
                    role="alert"
                    className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/70 rounded-lg px-3 py-2.5"
                  >
                    {recoveryParams.linkError ||
                      'Link de redefinição inválido ou expirado. Solicite um novo link de recuperação.'}
                  </div>
                  <button
                    type="button"
                    onClick={() => goToMode('forgot')}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                  >
                    Solicitar Novo Link
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="reset-new-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Nova Senha *
                    </label>
                    <div className="relative">
                      <input
                        id="reset-new-password"
                        required
                        type={showPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        autoComplete="new-password"
                        className="w-full pl-3 pr-10 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reset-confirm-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Confirmar Nova Senha *
                    </label>
                    <input
                      id="reset-confirm-password"
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Repita a nova senha"
                      autoComplete="new-password"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                    />
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-lg px-3 py-2.5"
                    >
                      {error}
                    </div>
                  )}

                  {successMsg && (
                    <div
                      role="status"
                      className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/70 rounded-lg px-3 py-2.5"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    {submitting ? 'Salvando...' : 'Salvar Nova Senha'}
                  </button>
                </>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
                <button
                  type="button"
                  onClick={() => goToMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ir para o login normal</span>
                </button>
              </div>
            </form>
          )}

          {/* Mode: Login or First-Access Setup */}
          {(mode === 'login' || mode === 'setup') && (
            <form onSubmit={handleLoginOrSetupSubmit} className="p-6 space-y-4">
              {mode === 'setup' && (
                <>
                  <div>
                    <label
                      htmlFor="setup-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Nome Completo *
                    </label>
                    <input
                      id="setup-name"
                      required
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex: Roberto Júnior"
                      autoComplete="name"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      E-mail (Supabase Authentication) *
                    </label>
                    <input
                      id="setup-email"
                      required
                      type="email"
                      value={email}
                      onChange={(e) => handleSetupEmailChange(e.target.value)}
                      placeholder="admin@suaempresa.com"
                      autoComplete="email"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {mode === 'setup' ? 'Login de Usuário *' : 'Login ou E-mail *'}
                </label>
                <input
                  id="auth-username"
                  required
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsernameTouched(true);
                    setUsername(e.target.value);
                  }}
                  placeholder={mode === 'setup' ? 'ex: admin.frota' : 'Seu login ou e-mail'}
                  autoComplete="username"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Senha *
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (username.trim().includes('@')) {
                          setRecoveryIdentifier(username.trim());
                        }
                        goToMode('forgot');
                      }}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors"
                    >
                      Esqueceu a senha?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'setup' ? 'Mínimo 6 caracteres' : 'Digite sua senha'}
                    autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                    className="w-full pl-3 pr-10 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'setup' && (
                <div>
                  <label
                    htmlFor="setup-confirm-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Confirmar Senha *
                  </label>
                  <input
                    id="setup-confirm-password"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha escolhida"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-lg px-3 py-2.5"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting
                  ? 'Validando...'
                  : mode === 'setup'
                    ? 'Criar Administrador e Acessar'
                    : 'Acessar Sistema'}
              </button>

              {needsSetup && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-center">
                  {mode === 'setup' ? (
                    <button
                      type="button"
                      onClick={() => goToMode('login')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors"
                    >
                      Já possui administrador cadastrado? Ir para o login normal
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => goToMode('setup')}
                      className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
                    >
                      Primeiro acesso? Configurar administrador inicial
                    </button>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      <div className="text-center text-xs text-slate-500 dark:text-slate-500 py-2">
        FleetCare · Gestão de Manutenção Preventiva e Frota
      </div>
    </div>
  );
}
