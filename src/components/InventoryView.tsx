import { useMemo, useState } from 'react';
import {
  FileDown,
  FileText,
  FolderCog,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { InventoryPart, PartCategory, PartUnit } from '../types/fleet';
import {
  exportInventoryPDF,
  formatBRL,
  formatDateBR,
  getPartStockState,
} from '../utils/formatters';
import { StockStatusLabel } from './StatusIndicator';

interface InventoryViewProps {
  parts: InventoryPart[];
  categories: PartCategory[];
  canEdit?: boolean;
  canDelete?: boolean;
  onSavePart: (part: InventoryPart, isNew: boolean) => void;
  onRestockPart: (partId: string, addQty: number, newUnitCost: number) => void;
  onDeletePart: (partId: string) => void;
  onAddCategory: (category: string) => void;
  onDeleteCategory: (category: string) => void;
}

const EMPTY_PART = (defaultCategory: PartCategory): Omit<InventoryPart, 'id'> => ({
  sku: '',
  name: '',
  category: defaultCategory,
  quantity: 0,
  minQuantity: 4,
  unit: 'un',
  unitCost: 0,
  supplier: '',
  lastRestockDate: new Date().toISOString().slice(0, 10),
});

export function InventoryView({
  parts,
  categories,
  canEdit = true,
  canDelete = true,
  onSavePart,
  onRestockPart,
  onDeletePart,
  onAddCategory,
  onDeleteCategory,
}: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'todas' | PartCategory>('todas');
  const [alertOnly, setAlertOnly] = useState(false);

  const [editingPart, setEditingPart] = useState<{
    data: Omit<InventoryPart, 'id'>;
    id?: string;
  } | null>(null);

  const [restockModal, setRestockModal] = useState<{
    part: InventoryPart;
    addQty: number;
    unitCost: number;
  } | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parts.filter((p) => {
      if (categoryFilter !== 'todas' && p.category !== categoryFilter) return false;
      if (alertOnly && getPartStockState(p) === 'adequado') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.supplier ?? '').toLowerCase().includes(q)
      );
    });
  }, [parts, search, categoryFilter, alertOnly]);

  const summary = useMemo(() => {
    const totalValue = parts.reduce((acc, p) => acc + p.quantity * p.unitCost, 0);
    const lowCount = parts.filter((p) => getPartStockState(p) === 'baixo').length;
    const outCount = parts.filter((p) => getPartStockState(p) === 'esgotado').length;
    return { totalValue, lowCount, outCount, totalItems: parts.length };
  }, [parts]);

  const activeFilterSummary = useMemo(() => {
    const items = [
      categoryFilter === 'todas' ? 'Todas as categorias' : `Categoria: ${categoryFilter}`,
    ];
    if (alertOnly) items.push('Somente estoque crítico');
    if (search.trim()) items.push(`Busca: "${search.trim()}"`);
    return items.join(' · ');
  }, [categoryFilter, alertOnly, search]);

  const inventoryReportStats = useMemo(() => {
    let totalValue = 0;
    let lowCount = 0;
    let outCount = 0;
    let adequateCount = 0;

    filtered.forEach((p) => {
      totalValue += p.quantity * p.unitCost;
      const st = getPartStockState(p);
      if (st === 'esgotado') outCount += 1;
      else if (st === 'baixo') lowCount += 1;
      else adequateCount += 1;
    });

    return {
      totalSkus: filtered.length,
      totalValue,
      lowCount,
      outCount,
      adequateCount,
    };
  }, [filtered]);

  const reportSlug = `${categoryFilter}${alertOnly ? '_critico' : ''}`;

  const handleSubmitPart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPart || !canEdit) return;
    const isNew = !editingPart.id;
    onSavePart(
      {
        ...editingPart.data,
        id: editingPart.id ?? `p-${Date.now()}`,
        sku: editingPart.data.sku.toUpperCase().trim(),
      },
      isNew
    );
    setEditingPart(null);
  };

  const handleSubmitRestock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockModal || !canEdit) return;
    onRestockPart(restockModal.part.id, restockModal.addQty, restockModal.unitCost);
    setRestockModal(null);
  };

  const handleOpenPartModal = (part?: InventoryPart) => {
    if (!canEdit) return;
    setManageCategoriesOpen(false);
    setNewCategoryName('');
    setCategoryError(null);
    if (part) {
      const { id, ...rest } = part;
      setEditingPart({ id, data: { ...rest } });
    } else {
      setEditingPart({ data: EMPTY_PART(categories[0] ?? 'Outros') });
    }
  };

  const handleCreateCategory = () => {
    if (!canEdit) return;
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setCategoryError('Digite o nome da nova categoria.');
      return;
    }
    const existing = categories.find((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setCategoryError(`A categoria "${existing}" já existe.`);
      if (editingPart) {
        setEditingPart({
          ...editingPart,
          data: { ...editingPart.data, category: existing },
        });
      }
      return;
    }
    onAddCategory(trimmed);
    if (editingPart) {
      setEditingPart({
        ...editingPart,
        data: { ...editingPart.data, category: trimmed },
      });
    }
    setNewCategoryName('');
    setCategoryError(null);
  };

  const handleRemoveCategory = (cat: string) => {
    if (!canEdit) return;
    if (categories.length <= 1) {
      setCategoryError('É obrigatório manter ao menos uma categoria cadastrada.');
      return;
    }
    const remaining = categories.filter((c) => c !== cat);
    const fallbackCategory = remaining.includes('Outros') ? 'Outros' : remaining[0];
    onDeleteCategory(cat);
    if (categoryFilter === cat) {
      setCategoryFilter('todas');
    }
    if (editingPart && editingPart.data.category === cat) {
      setEditingPart({
        ...editingPart,
        data: { ...editingPart.data, category: fallbackCategory },
      });
    }
    setCategoryError(null);
  };

  const inputClass =
    'w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500';

  return (
    <div className="space-y-6">
      {/* Stock Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Valor Imobilizado em Peças</div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatBRL(summary.totalValue)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.totalItems} SKUs cadastrados no almoxarifado
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Abaixo do Mínimo</div>
          <div className="mt-1.5 text-xl font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
            {summary.lowCount} itens
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Requerem pedido de reposição ao fornecedor
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Itens Esgotados</div>
          <div className="mt-1.5 text-xl font-bold text-red-700 dark:text-red-400 font-mono tabular-nums">
            {summary.outCount} itens
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Saldo zerado no estoque interno
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar SKU, peça ou fornecedor..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 dark:focus:border-blue-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'todas' | PartCategory)}
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
            aria-label="Filtrar por categoria de peça"
          >
            <option value="todas">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setAlertOnly((prev) => !prev)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              alertOnly
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            Somente estoque crítico
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Relatório ({filtered.length})</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => handleOpenPartModal()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Cadastrar Peça</span>
            </button>
          )}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-6">SKU / Descrição</th>
                <th className="py-3 px-4">Categoria</th>
                <th className="py-3 px-4 text-right">Saldo Atual</th>
                <th className="py-3 px-4 text-right">Mínimo</th>
                <th className="py-3 px-4 text-right">Custo Unit.</th>
                <th className="py-3 px-4 text-right">Total Estoque</th>
                <th className="py-3 px-4">Situação</th>
                <th className="py-3 px-6 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-6 text-center text-slate-500 dark:text-slate-400">
                    Nenhuma peça encontrada no estoque.
                  </td>
                </tr>
              ) : (
                filtered.map((part) => {
                  const state = getPartStockState(part);
                  return (
                    <tr key={part.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{part.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          <span className="font-mono">{part.sku}</span>
                          {part.supplier?.trim() && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>{part.supplier}</span>
                            </>
                          )}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>Reposto em {formatDateBR(part.lastRestockDate)}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {part.category}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {part.quantity} {part.unit}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {part.minQuantity} {part.unit}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatBRL(part.unitCost)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatBRL(part.quantity * part.unitCost)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StockStatusLabel state={state} />
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setRestockModal({
                                    part,
                                    addQty: Math.max(1, part.minQuantity * 2 - part.quantity),
                                    unitCost: part.unitCost,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-md transition-colors whitespace-nowrap mr-1"
                              >
                                <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Entrada</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenPartModal(part)}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                                aria-label={`Editar ${part.name}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeletePart(part.id)}
                              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-md"
                              aria-label={`Remover ${part.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          {!canEdit && !canDelete && (
                            <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Part Modal */}
      {editingPart && canEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div
            className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full shadow-xl overflow-hidden transition-[max-width] duration-200 ${
              manageCategoriesOpen ? 'max-w-4xl' : 'max-w-2xl'
            }`}
          >
            <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingPart.id ? 'Editar Peça no Estoque' : 'Cadastrar Nova Peça'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {manageCategoriesOpen
                    ? 'Cadastre a peça e gerencie as categorias disponíveis lado a lado'
                    : 'Preencha os dados de identificação, saldo inicial e custo unitário'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPart(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg shrink-0"
                aria-label="Fechar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className={manageCategoriesOpen ? 'grid grid-cols-1 lg:grid-cols-12' : ''}>
              <form
                onSubmit={handleSubmitPart}
                className={`p-5 space-y-4 ${manageCategoriesOpen ? 'lg:col-span-7' : ''}`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-4 min-w-0">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">SKU *</label>
                    <input
                      required
                      type="text"
                      value={editingPart.data.sku}
                      onChange={(e) =>
                        setEditingPart({
                          ...editingPart,
                          data: { ...editingPart.data, sku: e.target.value.toUpperCase() },
                        })
                      }
                      placeholder="LUB-5W30"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>
                  <div className="sm:col-span-8 min-w-0">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nome da Peça / Insumo *
                    </label>
                    <input
                      required
                      type="text"
                      value={editingPart.data.name}
                      onChange={(e) =>
                        setEditingPart({
                          ...editingPart,
                          data: { ...editingPart.data, name: e.target.value },
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Categoria</label>
                      <button
                        type="button"
                        onClick={() => {
                          setManageCategoriesOpen((prev) => !prev);
                          setCategoryError(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
                      >
                        <FolderCog className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {manageCategoriesOpen ? 'Ocultar painel' : 'Adicionar / remover'}
                        </span>
                      </button>
                    </div>
                    <select
                      value={editingPart.data.category}
                      onChange={(e) =>
                        setEditingPart({
                          ...editingPart,
                          data: {
                            ...editingPart.data,
                            category: e.target.value as PartCategory,
                          },
                        })
                      }
                      className={inputClass}
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Unidade</label>
                    <select
                      value={editingPart.data.unit}
                      onChange={(e) =>
                        setEditingPart({
                          ...editingPart,
                          data: { ...editingPart.data, unit: e.target.value as PartUnit },
                        })
                      }
                      className={inputClass}
                    >
                      <option value="un">Unidade (un)</option>
                      <option value="L">Litros (L)</option>
                      <option value="kit">Kit (kit)</option>
                      <option value="jogo">Jogo (jogo)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Qtd. Inicial
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      value={editingPart.data.quantity}
                      onChange={(e) =>
                        setEditingPart({
                          ...editingPart,
                          data: { ...editingPart.data, quantity: Number(e.target.value) },
                        })
                      }
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Qtd. Mínima
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      value={editingPart.data.minQuantity}
                      onChange={(e) =>
                        setEditingPart({
                          ...editingPart,
                          data: { ...editingPart.data, minQuantity: Number(e.target.value) },
                        })
                      }
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Custo Unit. (R$)
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      step="0.01"
                      value={editingPart.data.unitCost}
                      onChange={(e) =>
                        setEditingPart({
                          ...editingPart,
                          data: { ...editingPart.data, unitCost: Number(e.target.value) },
                        })
                      }
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Fornecedor Principal
                  </label>
                  <input
                    type="text"
                    value={editingPart.data.supplier ?? ''}
                    onChange={(e) =>
                      setEditingPart({
                        ...editingPart,
                        data: { ...editingPart.data, supplier: e.target.value },
                      })
                    }
                    placeholder="Opcional"
                    className={inputClass}
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditingPart(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    Salvar Peça
                  </button>
                </div>
              </form>

              {manageCategoriesOpen && (
                <aside className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Categorias de Peças
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {categories.length} cadastrada{categories.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => {
                        setNewCategoryName(e.target.value);
                        if (categoryError) setCategoryError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCreateCategory();
                        }
                      }}
                      placeholder="Nova categoria (ex: Suspensão)"
                      className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCategory}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Adicionar</span>
                    </button>
                  </div>

                  {categoryError && (
                    <p className="text-[11px] font-medium text-red-700 dark:text-red-400">{categoryError}</p>
                  )}

                  <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
                    {categories.map((cat) => {
                      const linkedCount = parts.filter((p) => p.category === cat).length;
                      const isOnlyOne = categories.length <= 1;
                      return (
                        <div
                          key={cat}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{cat}</span>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums shrink-0">
                              ({linkedCount})
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={isOnlyOne}
                            onClick={() => handleRemoveCategory(cat)}
                            title={
                              isOnlyOne
                                ? 'Mantenha ao menos uma categoria'
                                : `Remover categoria ${cat}`
                            }
                            aria-label={`Remover categoria ${cat}`}
                            className="p-1 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400 rounded transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </aside>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {restockModal && canEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Entrada de Estoque</h2>
              <button
                type="button"
                onClick={() => setRestockModal(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Fechar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRestock} className="p-6 space-y-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {restockModal.part.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  Saldo atual: {restockModal.part.quantity} {restockModal.part.unit} · Mínimo:{' '}
                  {restockModal.part.minQuantity} {restockModal.part.unit}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Quantidade Recebida ({restockModal.part.unit})
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={restockModal.addQty}
                    onChange={(e) =>
                      setRestockModal({
                        ...restockModal,
                        addQty: Number(e.target.value),
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Custo Unitário Atual (R$)
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    step="0.01"
                    value={restockModal.unitCost}
                    onChange={(e) =>
                      setRestockModal({
                        ...restockModal,
                        unitCost: Number(e.target.value),
                      })
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg p-3 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between">
                <span>Novo saldo após entrada:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {restockModal.part.quantity + restockModal.addQty} {restockModal.part.unit}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRestockModal(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Confirmar Entrada
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Filtered Inventory Report Modal */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Relatório de Estoque de Peças
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Filtro aplicado:{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">{activeFilterSummary}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={filtered.length === 0}
                  onClick={() => exportInventoryPDF(filtered, activeFilterSummary, reportSlug)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileDown className="w-4 h-4" aria-hidden="true" />
                  <span>Exportar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                  aria-label="Fechar relatório"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Summary Strip for Active Filter */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">SKUs no Relatório</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {inventoryReportStats.totalSkus}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {inventoryReportStats.adequateCount} em nível adequado
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Valor Imobilizado</div>
                  <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatBRL(inventoryReportStats.totalValue)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Capital total nos itens filtrados
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Abaixo do Mínimo</div>
                  <div className="mt-1 text-xl font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                    {inventoryReportStats.lowCount} itens
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Requerem reposição programada
                  </div>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/60 dark:bg-slate-800/50">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Itens Esgotados</div>
                  <div className="mt-1 text-xl font-bold text-red-700 dark:text-red-400 font-mono tabular-nums">
                    {inventoryReportStats.outCount} itens
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Saldo zerado no almoxarifado
                  </div>
                </div>
              </div>

              {/* Detailed Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4">SKU / Peça</th>
                        <th className="py-3 px-3">Categoria</th>
                        <th className="py-3 px-3">Fornecedor</th>
                        <th className="py-3 px-3 text-right">Saldo Atual</th>
                        <th className="py-3 px-3 text-right">Mínimo</th>
                        <th className="py-3 px-3 text-right">Custo Unit.</th>
                        <th className="py-3 px-3 text-right">Total</th>
                        <th className="py-3 px-4">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filtered.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                            Nenhuma peça corresponde ao filtro ativo.
                          </td>
                        </tr>
                      ) : (
                        filtered.map((part) => {
                          const state = getPartStockState(part);
                          return (
                            <tr key={part.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900 dark:text-slate-100">{part.name}</div>
                                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  {part.sku} · Reposto em {formatDateBR(part.lastRestockDate)}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {part.category}
                              </td>
                              <td className="py-3 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {part.supplier?.trim() || '—'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {part.quantity} {part.unit}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {part.minQuantity} {part.unit}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatBRL(part.unitCost)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatBRL(part.quantity * part.unitCost)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <StockStatusLabel state={state} />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
