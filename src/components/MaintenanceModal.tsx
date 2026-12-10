import { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  InventoryPart,
  MaintenanceCategory,
  MaintenanceRecord,
  MaintenanceType,
  PartUsage,
  Vehicle,
} from '../types/fleet';
import { formatBRL, formatKm } from '../utils/formatters';

interface MaintenanceModalProps {
  vehicles: Vehicle[];
  parts: InventoryPart[];
  initialVehicleId?: string;
  initialCategory?: MaintenanceCategory;
  onClose: () => void;
  onSave: (record: MaintenanceRecord, deductParts: { partId: string; quantity: number }[]) => void;
}

const CATEGORIES: MaintenanceCategory[] = [
  'Troca de Óleo',
  'Velas de Ignição',
  'Correia Dentada',
  'Freios',
  'Filtros',
  'Pneus',
  'Elétrica',
  'Revisão Geral',
  'Corretiva',
];

export function MaintenanceModal({
  vehicles,
  parts,
  initialVehicleId,
  initialCategory,
  onClose,
  onSave,
}: MaintenanceModalProps) {
  const defaultVehicle =
    vehicles.find((v) => v.id === initialVehicleId) ?? vehicles[0];

  const [vehicleId, setVehicleId] = useState<string>(defaultVehicle?.id ?? '');
  const [category, setCategory] = useState<MaintenanceCategory>(
    initialCategory ?? 'Troca de Óleo'
  );
  const [type, setType] = useState<MaintenanceType>(
    initialCategory === 'Corretiva' ? 'Corretiva' : 'Preventiva'
  );
  const [date, setDate] = useState<string>('2026-11-23');
  const [odometerKm, setOdometerKm] = useState<number>(defaultVehicle?.currentKm ?? 0);
  const [workshop, setWorkshop] = useState<string>('Oficina Pátio Interno');
  const [technician, setTechnician] = useState<string>('Júlio César');
  const [laborCost, setLaborCost] = useState<number>(140);
  const [description, setDescription] = useState<string>('');

  const [partsUsed, setPartsUsed] = useState<PartUsage[]>([]);

  // Stock selector state
  const [selectedStockPartId, setSelectedStockPartId] = useState<string>(
    parts.find((p) => p.quantity > 0)?.id ?? parts[0]?.id ?? ''
  );
  const [stockQty, setStockQty] = useState<number>(1);

  // Custom part state
  const [showCustomPart, setShowCustomPart] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customQty, setCustomQty] = useState(1);
  const [customUnitCost, setCustomUnitCost] = useState(0);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === vehicleId),
    [vehicles, vehicleId]
  );

  const handleVehicleChange = (newId: string) => {
    setVehicleId(newId);
    const v = vehicles.find((item) => item.id === newId);
    if (v) {
      setOdometerKm(v.currentKm);
    }
  };

  const partsCost = useMemo(
    () => partsUsed.reduce((acc, item) => acc + item.quantity * item.unitCost, 0),
    [partsUsed]
  );

  const totalCost = partsCost + (Number.isFinite(laborCost) ? laborCost : 0);

  const getAvailableInStock = (partId: string): number => {
    const p = parts.find((item) => item.id === partId);
    if (!p) return 0;
    const alreadyAdded = partsUsed
      .filter((u) => !u.isCustom && u.partId === partId)
      .reduce((acc, u) => acc + u.quantity, 0);
    return Math.max(0, p.quantity - alreadyAdded);
  };

  const handleAddStockPart = () => {
    const part = parts.find((p) => p.id === selectedStockPartId);
    if (!part || stockQty <= 0) return;
    const available = getAvailableInStock(part.id);
    if (stockQty > available) return;

    setPartsUsed((prev) => {
      const existingIdx = prev.findIndex((u) => !u.isCustom && u.partId === part.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: next[existingIdx].quantity + stockQty,
        };
        return next;
      }
      return [
        ...prev,
        {
          partId: part.id,
          partName: part.name,
          quantity: stockQty,
          unitCost: part.unitCost,
          unit: part.unit,
        },
      ];
    });
    setStockQty(1);
  };

  const handleAddCustomPart = () => {
    if (!customName.trim() || customQty <= 0) return;
    setPartsUsed((prev) => [
      ...prev,
      {
        partId: `custom-${Date.now()}`,
        partName: customName.trim(),
        quantity: customQty,
        unitCost: customUnitCost,
        unit: 'un',
        isCustom: true,
      },
    ]);
    setCustomName('');
    setCustomQty(1);
    setCustomUnitCost(0);
    setShowCustomPart(false);
  };

  const handleRemovePart = (index: number) => {
    setPartsUsed((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId) return;

    const record: MaintenanceRecord = {
      id: `m-${Date.now()}`,
      vehicleId,
      category,
      type,
      date,
      odometerKm,
      workshop: workshop.trim() || 'Oficina Interna',
      technician: technician.trim() || 'Não informado',
      laborCost: Number(laborCost) || 0,
      partsCost,
      totalCost,
      partsUsed,
      description:
        description.trim() ||
        `${category} (${type}) executada aos ${formatKm(odometerKm)}.`,
    };

    const deductions = partsUsed
      .filter((p) => !p.isCustom)
      .map((p) => ({ partId: p.partId, quantity: p.quantity }));

    onSave(record, deductions);
  };

  const selectedStockPart = parts.find((p) => p.id === selectedStockPartId);
  const maxAddable = selectedStockPart ? getAvailableInStock(selectedStockPart.id) : 0;

  const fieldClass =
    'w-full min-w-0 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500';
  const subFieldClass =
    'min-w-0 px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl shadow-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Registrar Ordem de Serviço
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Atualiza o histórico de custos, o plano preventivo e dá baixa automática no estoque
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg shrink-0"
            aria-label="Fechar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {/* Vehicle + Category + Type */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Veículo *</label>
              <select
                required
                value={vehicleId}
                onChange={(e) => handleVehicleChange(e.target.value)}
                className={fieldClass}
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} — {v.brand} {v.model}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Categoria *</label>
              <select
                value={category}
                onChange={(e) => {
                  const cat = e.target.value as MaintenanceCategory;
                  setCategory(cat);
                  if (cat === 'Corretiva') setType('Corretiva');
                }}
                className={fieldClass}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Tipo</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as MaintenanceType)}
                className={fieldClass}
              >
                <option value="Preventiva">Preventiva</option>
                <option value="Corretiva">Corretiva</option>
              </select>
            </div>
          </div>

          {/* Date, Odometer, Workshop, Technician */}
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-3 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Data *</label>
              <input
                required
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`${fieldClass} font-mono`}
              />
            </div>
            <div className="sm:col-span-3 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Odômetro (km) *
              </label>
              <input
                required
                type="number"
                min={0}
                value={odometerKm}
                onChange={(e) => setOdometerKm(Number(e.target.value))}
                className={`${fieldClass} font-mono`}
              />
            </div>
            <div className="sm:col-span-3 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Oficina</label>
              <input
                type="text"
                value={workshop}
                onChange={(e) => setWorkshop(e.target.value)}
                className={fieldClass}
              />
            </div>
            <div className="sm:col-span-3 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Mecânico</label>
              <input
                type="text"
                value={technician}
                onChange={(e) => setTechnician(e.target.value)}
                className={fieldClass}
              />
            </div>
          </div>

          {/* Parts Deduction Section */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2.5 bg-slate-50/60 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Peças & Insumos Utilizados
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomPart((prev) => !prev)}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                {showCustomPart ? 'Selecionar do estoque' : '+ Peça externa / avulsa'}
              </button>
            </div>

            {!showCustomPart ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={selectedStockPartId}
                  onChange={(e) => setSelectedStockPartId(e.target.value)}
                  className={`flex-1 ${subFieldClass}`}
                >
                  {parts.map((p) => {
                    const avail = getAvailableInStock(p.id);
                    return (
                      <option key={p.id} value={p.id} disabled={avail <= 0}>
                        {p.name} — Saldo: {avail} {p.unit} ({formatBRL(p.unitCost)})
                      </option>
                    );
                  })}
                </select>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, maxAddable)}
                    value={stockQty}
                    onChange={(e) => setStockQty(Number(e.target.value))}
                    className={`w-20 font-mono ${subFieldClass}`}
                    aria-label="Quantidade de peça"
                  />
                  <button
                    type="button"
                    disabled={!selectedStockPart || maxAddable < stockQty || stockQty <= 0}
                    onClick={handleAddStockPart}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Adicionar</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Nome da peça comprada fora"
                  className={`sm:col-span-6 ${subFieldClass}`}
                />
                <input
                  type="number"
                  min={1}
                  value={customQty}
                  onChange={(e) => setCustomQty(Number(e.target.value))}
                  placeholder="Qtd"
                  className={`sm:col-span-2 font-mono ${subFieldClass}`}
                />
                <div className="sm:col-span-4 flex gap-1.5 min-w-0">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={customUnitCost}
                    onChange={(e) => setCustomUnitCost(Number(e.target.value))}
                    placeholder="Valor R$"
                    className={`w-full font-mono ${subFieldClass}`}
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomPart}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg shrink-0"
                  >
                    OK
                  </button>
                </div>
              </div>
            )}

            {partsUsed.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {partsUsed.map((pu, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-between gap-2 text-xs min-w-0"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{pu.partName}</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono ml-1.5">
                        {pu.quantity} {pu.unit} × {formatBRL(pu.unitCost)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatBRL(pu.quantity * pu.unitCost)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePart(idx)}
                        className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        aria-label="Remover peça"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Labor Cost & Description */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-3 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Mão de Obra (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={laborCost}
                onChange={(e) => setLaborCost(Number(e.target.value))}
                className={`${fieldClass} font-mono`}
              />
            </div>
            <div className="sm:col-span-9 min-w-0">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Descrição / Observações
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detalhes do serviço executado..."
                className={fieldClass}
              />
            </div>
          </div>

          {/* Impact Preview & Cost Summary */}
          <div className="bg-slate-900 dark:bg-slate-950 border border-slate-800 text-white rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-300 space-y-0.5 min-w-0">
              {selectedVehicle && (
                <div>
                  Veículo <strong className="text-white font-mono">{selectedVehicle.plate}</strong>{' '}
                  terá o ciclo de <strong className="text-white">{category}</strong> renovado aos{' '}
                  <strong className="text-white font-mono">{formatKm(odometerKm)}</strong>.
                </div>
              )}
              <div className="font-mono tabular-nums text-slate-400">
                Peças: {formatBRL(partsCost)} · Mão de obra: {formatBRL(laborCost || 0)}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Total da OS
              </div>
              <div className="text-lg font-bold font-mono tabular-nums">
                {formatBRL(totalCost)}
              </div>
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
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Salvar Ordem de Serviço
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
