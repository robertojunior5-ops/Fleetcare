import { useState } from 'react';
import { Camera, CreditCard, Trash2, Upload, X } from 'lucide-react';
import { Driver, DriverStatus } from '../types/fleet';
import { compressImageToDataUrl, sanitizeSafeImageDataUrl } from '../utils/formatters';

interface DriverModalProps {
  initialDriver?: Driver;
  onClose: () => void;
  onSave: (driver: Driver, isNew: boolean) => void;
}

const EMPTY_DRIVER = (): Omit<Driver, 'id'> => ({
  name: '',
  cpf: '',
  phone: '',
  cnhNumber: '',
  cnhCategory: 'B',
  cnhExpiry: '',
  status: 'ativo',
  photoUrl: '',
  cnhPhotoUrl: '',
  notes: '',
});

export function DriverModal({ initialDriver, onClose, onSave }: DriverModalProps) {
  const isNew = !initialDriver;
  const [form, setForm] = useState<Omit<Driver, 'id'>>(() => {
    if (!initialDriver) return EMPTY_DRIVER();
    const { id: _id, ...rest } = initialDriver;
    return {
      ...rest,
      photoUrl: sanitizeSafeImageDataUrl(rest.photoUrl) ?? '',
      cnhPhotoUrl: sanitizeSafeImageDataUrl(rest.cnhPhotoUrl) ?? '',
    };
  });
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [processingUpload, setProcessingUpload] = useState(false);

  const safePhotoUrl = sanitizeSafeImageDataUrl(form.photoUrl);
  const safeCnhPhotoUrl = sanitizeSafeImageDataUrl(form.cnhPhotoUrl);

  const handleImageUpload = async (
    file: File | undefined,
    field: 'photoUrl' | 'cnhPhotoUrl'
  ) => {
    if (!file) return;
    setUploadError(null);
    setProcessingUpload(true);
    try {
      const dataUrl = sanitizeSafeImageDataUrl(await compressImageToDataUrl(file, 720));
      if (!dataUrl) {
        setUploadError('Formato de imagem inválido. Utilize PNG, JPG, WEBP ou GIF.');
        return;
      }
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem selecionada.'
      );
    } finally {
      setProcessingUpload(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onSave(
      {
        ...form,
        id: initialDriver?.id ?? `d-${Date.now()}`,
        name: form.name.trim(),
        photoUrl: safePhotoUrl,
        cnhPhotoUrl: safeCnhPhotoUrl,
      },
      isNew
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isNew ? 'Cadastrar Motorista da Empresa' : 'Editar Motorista'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dados pessoais, habilitação e anexos de foto do rosto e CNH
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            aria-label="Fechar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {/* Photo Uploads: Driver Face + CNH */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Driver Face Photo */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span>Foto de Rosto do Motorista</span>
                </span>
                {safePhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, photoUrl: '' }))}
                    className="text-[11px] font-medium text-red-600 dark:text-red-400 hover:text-red-800 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remover</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0">
                  {safePhotoUrl ? (
                    <img
                      src={safePhotoUrl}
                      alt="Foto de rosto do motorista"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Camera className="w-6 h-6 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                  )}
                </div>

                <label className="flex-1 cursor-pointer">
                  <span className="inline-flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{safePhotoUrl ? 'Trocar foto' : 'Enviar foto de rosto'}</span>
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'photoUrl')}
                  />
                </label>
              </div>
            </div>

            {/* CNH Photo */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span>Foto da CNH</span>
                </span>
                {safeCnhPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, cnhPhotoUrl: '' }))}
                    className="text-[11px] font-medium text-red-600 dark:text-red-400 hover:text-red-800 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remover</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="w-24 h-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0">
                  {safeCnhPhotoUrl ? (
                    <img
                      src={safeCnhPhotoUrl}
                      alt="Foto da CNH"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <CreditCard className="w-6 h-6 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                  )}
                </div>

                <label className="flex-1 cursor-pointer">
                  <span className="inline-flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{safeCnhPhotoUrl ? 'Trocar foto CNH' : 'Enviar foto da CNH'}</span>
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e.target.files?.[0], 'cnhPhotoUrl')}
                  />
                </label>
              </div>
            </div>
          </div>

          {uploadError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-lg px-3 py-2">
              {uploadError}
            </div>
          )}

          {/* Personal Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nome Completo *
              </label>
              <input
                required
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex: João Paulo da Silva"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Situação
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as DriverStatus })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="ativo">Ativo</option>
                <option value="ferias">Férias</option>
                <option value="inativo">Inativo</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                CPF *
              </label>
              <input
                required
                type="text"
                value={form.cpf}
                onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                placeholder="000.000.000-00"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Telefone / WhatsApp *
              </label>
              <input
                required
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="(11) 99999-9999"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* CNH Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nº Registro CNH *
              </label>
              <input
                required
                type="text"
                value={form.cnhNumber}
                onChange={(e) => setForm({ ...form, cnhNumber: e.target.value })}
                placeholder="04891234500"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Categoria CNH *
              </label>
              <select
                value={form.cnhCategory}
                onChange={(e) => setForm({ ...form, cnhCategory: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {['A', 'B', 'AB', 'C', 'D', 'E', 'AC', 'AD', 'AE'].map((cat) => (
                  <option key={cat} value={cat}>
                    Categoria {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Validade CNH *
              </label>
              <input
                required
                type="date"
                value={form.cnhExpiry}
                onChange={(e) => setForm({ ...form, cnhExpiry: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Observações
            </label>
            <textarea
              rows={2}
              value={form.notes ?? ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Anotações sobre escala, cursos (MOPP, direção defensiva), etc."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={processingUpload}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              {processingUpload ? 'Processando imagem...' : 'Salvar Motorista'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
