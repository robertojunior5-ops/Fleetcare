import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Vehicle } from '../types/fleet';
import { formatKm, getVehiclePreventiveChecks } from '../utils/formatters';
import { PreventiveStatusLabel } from './StatusIndicator';

interface OdometerModalProps {
  vehicle: Vehicle;
  onClose: () => void;
  onSave: (vehicleId: string, newKm: number) => void;
}

export function OdometerModal({ vehicle, onClose, onSave }: OdometerModalProps) {
  const [newKm, setNewKm] = useState<number>(vehicle.currentKm);

  const previewChecks = useMemo(() => {
    return getVehiclePreventiveChecks({ ...vehicle, currentKm: newKm });
  }, [vehicle, newKm]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newKm < vehicle.currentKm) return;
    onSave(vehicle.id, newKm);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Atualizar Odômetro
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <span className="font-mono font-semibold">{vehicle.plate}</span> · {vehicle.brand}{' '}
              {vehicle.model}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
              <span>Leitura Atual (km)</span>
              <span className="font-mono tabular-nums">
                Anterior: {formatKm(vehicle.currentKm)}
              </span>
            </div>
            <input
              required
              type="number"
              min={vehicle.currentKm}
              value={newKm}
              onChange={(e) => setNewKm(Number(e.target.value))}
              className="w-full px-3 py-2.5 text-base font-mono font-semibold bg-white dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
            />
            {newKm < vehicle.currentKm && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                A nova quilometragem não pode ser menor que a leitura anterior.
              </p>
            )}
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/70 dark:bg-slate-950/50 space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Simulação das Preventivas nesta Quilometragem
            </div>
            <div className="space-y-1.5">
              {previewChecks
                .filter((c) => c.state !== 'na')
                .map((chk) => (
                  <div key={chk.key} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 dark:text-slate-300">{chk.label}</span>
                    <PreventiveStatusLabel state={chk.state} remainingKm={chk.remainingKm} />
                  </div>
                ))}
            </div>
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
              disabled={newKm < vehicle.currentKm}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg"
            >
              Salvar Quilometragem
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
