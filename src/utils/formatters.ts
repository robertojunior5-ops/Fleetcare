import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Driver,
  HealthState,
  InventoryPart,
  MaintenanceRecord,
  PreventiveCheck,
  TrafficFine,
  Vehicle,
} from '../types/fleet';

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function formatKm(km: number): string {
  return `${new Intl.NumberFormat('pt-BR').format(Math.round(km))} km`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export const MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export const MONTHS_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function evaluateCheck(
  key: PreventiveCheck['key'],
  label: string,
  category: PreventiveCheck['category'],
  currentKm: number,
  intervalKm: number,
  lastKm: number,
  lastDate: string,
  warningThresholdPct = 0.85
): PreventiveCheck {
  if (!intervalKm || intervalKm <= 0) {
    return {
      key,
      label,
      category,
      intervalKm: 0,
      lastKm: 0,
      lastDate: '',
      dueKm: 0,
      remainingKm: 0,
      progressPct: 0,
      state: 'na',
    };
  }

  const dueKm = lastKm + intervalKm;
  const remainingKm = dueKm - currentKm;
  const elapsed = Math.max(0, currentKm - lastKm);
  const progressPct = Math.min(100, Math.round((elapsed / intervalKm) * 100));

  let state: HealthState = 'em_dia';
  if (remainingKm <= 0) {
    state = 'vencido';
  } else if (elapsed >= intervalKm * warningThresholdPct || remainingKm <= 1500) {
    state = 'atencao';
  }

  return {
    key,
    label,
    category,
    intervalKm,
    lastKm,
    lastDate,
    dueKm,
    remainingKm,
    progressPct,
    state,
  };
}

export function getVehiclePreventiveChecks(vehicle: Vehicle): PreventiveCheck[] {
  return [
    evaluateCheck(
      'oil',
      'Troca de Óleo',
      'Troca de Óleo',
      vehicle.currentKm,
      vehicle.oilIntervalKm,
      vehicle.lastOilKm,
      vehicle.lastOilDate
    ),
    evaluateCheck(
      'sparkPlug',
      'Velas de Ignição',
      'Velas de Ignição',
      vehicle.currentKm,
      vehicle.sparkPlugIntervalKm,
      vehicle.lastSparkPlugKm,
      vehicle.lastSparkPlugDate
    ),
    evaluateCheck(
      'timingBelt',
      'Correia Dentada',
      'Correia Dentada',
      vehicle.currentKm,
      vehicle.timingBeltIntervalKm,
      vehicle.lastTimingBeltKm,
      vehicle.lastTimingBeltDate
    ),
    evaluateCheck(
      'brake',
      'Freios',
      'Freios',
      vehicle.currentKm,
      vehicle.brakeIntervalKm,
      vehicle.lastBrakeKm,
      vehicle.lastBrakeDate
    ),
  ];
}

export function getPartStockState(part: InventoryPart): 'adequado' | 'baixo' | 'esgotado' {
  if (part.quantity <= 0) return 'esgotado';
  if (part.quantity <= part.minQuantity) return 'baixo';
  return 'adequado';
}

export function sanitizeSafeImageDataUrl(url?: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2_500_000) return undefined;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function compressImageToDataUrl(file: File, maxDimension = 720): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowedMime = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type);
    if (file.type && !allowedMime) {
      reject(new Error('Formato de imagem não permitido. Use PNG, JPG, WEBP ou GIF.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const safeFallback = sanitizeSafeImageDataUrl(reader.result);
          if (safeFallback) resolve(safeFallback);
          else reject(new Error('Não foi possível processar a imagem com segurança.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function renderPdfReport({
  title,
  filterSummary,
  summaryLine,
  head,
  body,
  columnStyles,
  filename,
  orientation = 'landscape',
}: {
  title: string;
  filterSummary: string;
  summaryLine: string;
  head: string[][];
  body: (string | number)[][];
  columnStyles?: Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number }>;
  filename: string;
  orientation?: 'portrait' | 'landscape';
}) {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const now = new Date();
  const issuedAt = `${now.toLocaleDateString('pt-BR')} às ${now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('FleetCare — Gestão de Manutenção de Frota', 14, 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Emitido em ${issuedAt}`, pageWidth - 14, 11.5, { align: 'right' });

  // Report title & metadata
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, 14, 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Filtro aplicado: ${filterSummary}`, 14, 33);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(summaryLine, 14, 39);

  autoTable(doc, {
    startY: 43,
    head,
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    margin: { left: 14, right: 14, bottom: 16 },
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      const pageCurrent = doc.getCurrentPageInfo().pageNumber;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('FleetCare · Relatório Gerencial', 14, pageHeight - 8);
      doc.text(`Página ${pageCurrent} de ${pageCount}`, pageWidth - 14, pageHeight - 8, {
        align: 'right',
      });
    },
  });

  doc.save(filename);
}

export function exportFleetPDF(
  vehicles: Vehicle[],
  records: MaintenanceRecord[],
  filterSummary: string,
  filterSlug = 'todos'
) {
  const costByVehicle = new Map<string, { count: number; total: number }>();
  const vehicleIds = new Set(vehicles.map((v) => v.id));
  let filteredTotalCost = 0;
  records.forEach((r) => {
    if (!vehicleIds.has(r.vehicleId)) return;
    filteredTotalCost += r.totalCost;
    const cur = costByVehicle.get(r.vehicleId) ?? { count: 0, total: 0 };
    cur.count += 1;
    cur.total += r.totalCost;
    costByVehicle.set(r.vehicleId, cur);
  });

  const stateLabel = (state: HealthState, remainingKm: number) => {
    if (state === 'na') return 'N/A';
    if (state === 'vencido') return `Vencido (${Math.abs(remainingKm)} km)`;
    if (state === 'atencao') return `Atenção (${remainingKm} km)`;
    return `Em dia (${remainingKm} km)`;
  };

  const statusLabel = (s: Vehicle['status']) => {
    if (s === 'operacional') return 'Operacional';
    if (s === 'manutencao') return 'Em manutenção';
    return 'Inativo';
  };

  const totalKm = vehicles.reduce((acc, v) => acc + v.currentKm, 0);
  const safeSlug = filterSlug.replace(/[^a-zA-Z0-9_-]/g, '_');

  const body = vehicles.map((v) => {
    const checks = getVehiclePreventiveChecks(v);
    const oil = checks.find((c) => c.key === 'oil')!;
    const spark = checks.find((c) => c.key === 'sparkPlug')!;
    const belt = checks.find((c) => c.key === 'timingBelt')!;
    const agg = costByVehicle.get(v.id) ?? { count: 0, total: 0 };

    return [
      v.plate,
      `${v.brand} ${v.model} (${v.year})`,
      v.subFleet || '—',
      v.driver || '—',
      formatKm(v.currentKm),
      stateLabel(oil.state, oil.remainingKm),
      stateLabel(spark.state, spark.remainingKm),
      stateLabel(belt.state, belt.remainingKm),
      statusLabel(v.status),
      `${formatBRL(agg.total)} (${agg.count} OS)`,
    ];
  });

  renderPdfReport({
    title: 'Relatório da Frota de Veículos',
    filterSummary,
    summaryLine: `Veículos: ${vehicles.length}   |   Odômetro acumulado: ${formatKm(totalKm)}   |   Custo em manutenções: ${formatBRL(filteredTotalCost)}`,
    head: [
      [
        'Placa',
        'Veículo',
        'SubFrota',
        'Motorista',
        'Odômetro',
        'Troca de Óleo',
        'Velas',
        'Correia',
        'Situação',
        'Gasto Total',
      ],
    ],
    body,
    columnStyles: {
      4: { halign: 'right' },
      9: { halign: 'right' },
    },
    filename: `FleetCare_Frota_${safeSlug}_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: 'landscape',
  });
}

export function exportMaintenancePDF(
  records: MaintenanceRecord[],
  vehicles: Vehicle[],
  filterSummary: string,
  filterSlug?: string
) {
  const vehicleMap = new Map(vehicles.map((v) => [v.id, v]));
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));

  const totals = sorted.reduce(
    (acc, r) => {
      acc.parts += r.partsCost;
      acc.labor += r.laborCost;
      acc.total += r.totalCost;
      return acc;
    },
    { parts: 0, labor: 0, total: 0 }
  );

  const safeSlug = filterSlug ? `_${filterSlug.replace(/[^a-zA-Z0-9_-]/g, '_')}` : '';

  const body = sorted.map((r) => {
    const v = vehicleMap.get(r.vehicleId);
    return [
      formatDateBR(r.date),
      v?.plate ?? r.vehicleId,
      v ? `${v.brand} ${v.model}` : '—',
      `${r.category} (${r.type})`,
      formatKm(r.odometerKm),
      r.workshop || 'Oficina interna',
      formatBRL(r.partsCost),
      formatBRL(r.laborCost),
      formatBRL(r.totalCost),
    ];
  });

  renderPdfReport({
    title: 'Relatório Consolidado de Custos e Manutenções',
    filterSummary,
    summaryLine: `Ordens de serviço: ${sorted.length}   |   Peças: ${formatBRL(totals.parts)}   |   Mão de obra: ${formatBRL(totals.labor)}   |   Total: ${formatBRL(totals.total)}`,
    head: [
      [
        'Data',
        'Placa',
        'Veículo',
        'Categoria / Tipo',
        'Odômetro',
        'Oficina',
        'Peças',
        'Mão de Obra',
        'Total',
      ],
    ],
    body,
    columnStyles: {
      4: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
    filename: `FleetCare_Custos_Manutencoes${safeSlug}_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: 'landscape',
  });
}

export function exportDriversPDF(
  drivers: Driver[],
  fines: TrafficFine[],
  filterSummary: string,
  filterSlug = 'todos'
) {
  const fineStats = new Map<string, { count: number; points: number }>();
  fines.forEach((f) => {
    const cur = fineStats.get(f.driverId) ?? { count: 0, points: 0 };
    cur.count += 1;
    cur.points += f.points;
    fineStats.set(f.driverId, cur);
  });

  const statusLabel = (s: Driver['status']) => {
    if (s === 'ativo') return 'Ativo';
    if (s === 'ferias') return 'Em férias';
    return 'Inativo';
  };

  let totalFines = 0;
  let totalPoints = 0;
  const body = drivers.map((d) => {
    const stat = fineStats.get(d.id) ?? { count: 0, points: 0 };
    totalFines += stat.count;
    totalPoints += stat.points;
    return [
      d.name,
      d.cpf,
      d.phone,
      `${d.cnhNumber} (Cat. ${d.cnhCategory})`,
      formatDateBR(d.cnhExpiry),
      d.photoUrl ? 'Anexada' : 'Pendente',
      d.cnhPhotoUrl ? 'Anexada' : 'Pendente',
      stat.count,
      `${stat.points} pts`,
      statusLabel(d.status),
    ];
  });

  const safeSlug = filterSlug.replace(/[^a-zA-Z0-9_-]/g, '_');

  renderPdfReport({
    title: 'Relatório de Motoristas da Empresa',
    filterSummary,
    summaryLine: `Motoristas: ${drivers.length}   |   Multas vinculadas: ${totalFines}   |   Pontuação acumulada: ${totalPoints} pts`,
    head: [
      [
        'Motorista',
        'CPF',
        'Telefone',
        'CNH',
        'Validade',
        'Foto Rosto',
        'Foto CNH',
        'Multas',
        'Pontos',
        'Situação',
      ],
    ],
    body,
    columnStyles: {
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
    filename: `FleetCare_Motoristas_${safeSlug}_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: 'landscape',
  });
}

export function exportFinesPDF(
  fines: TrafficFine[],
  drivers: Driver[],
  vehicles: Vehicle[],
  filterSummary: string,
  filterSlug = 'todas'
) {
  const driverMap = new Map(drivers.map((d) => [d.id, d]));
  const vehicleMap = new Map(vehicles.map((v) => [v.id, v]));

  const statusLabel = (s: TrafficFine['status']) => {
    if (s === 'paga') return 'Paga';
    if (s === 'em_recurso') return 'Em recurso';
    return 'Pendente';
  };

  const sorted = [...fines].sort((a, b) => b.date.localeCompare(a.date));
  const totals = sorted.reduce(
    (acc, f) => {
      acc.amount += f.amount;
      acc.points += f.points;
      if (f.status === 'pendente') acc.pending += f.amount;
      return acc;
    },
    { amount: 0, pending: 0, points: 0 }
  );

  const body = sorted.map((f) => {
    const driver = driverMap.get(f.driverId);
    const vehicle = vehicleMap.get(f.vehicleId);
    return [
      f.autoNumber || 'Sem AIT',
      formatDateBR(f.date),
      driver?.name ?? 'Motorista removido',
      vehicle ? `${vehicle.plate} · ${vehicle.model}` : f.vehicleId,
      f.infraction,
      `${f.gravity} (${f.points} pts)`,
      formatDateBR(f.dueDate),
      formatBRL(f.amount),
      statusLabel(f.status),
    ];
  });

  const safeSlug = filterSlug.replace(/[^a-zA-Z0-9_-]/g, '_');

  renderPdfReport({
    title: 'Relatório de Multas de Trânsito',
    filterSummary,
    summaryLine: `Multas: ${sorted.length}   |   Valor total: ${formatBRL(totals.amount)}   |   Pendente: ${formatBRL(totals.pending)}   |   Pontos: ${totals.points} pts`,
    head: [
      [
        'AIT',
        'Data',
        'Motorista',
        'Veículo',
        'Infração',
        'Gravidade / Pts',
        'Vencimento',
        'Valor',
        'Situação',
      ],
    ],
    body,
    columnStyles: {
      7: { halign: 'right' },
    },
    filename: `FleetCare_Multas_${safeSlug}_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: 'landscape',
  });
}

export function exportInventoryPDF(
  parts: InventoryPart[],
  filterSummary: string,
  filterSlug = 'todos'
) {
  const stockLabel = (p: InventoryPart) => {
    const state = getPartStockState(p);
    if (state === 'esgotado') return 'Esgotado';
    if (state === 'baixo') return 'Estoque baixo';
    return 'Adequado';
  };

  let totalValue = 0;
  let criticalCount = 0;

  const body = parts.map((p) => {
    const lineTotal = p.quantity * p.unitCost;
    totalValue += lineTotal;
    if (getPartStockState(p) !== 'adequado') criticalCount += 1;

    return [
      p.sku,
      p.name,
      p.category,
      p.supplier?.trim() || '—',
      formatDateBR(p.lastRestockDate),
      `${p.quantity} ${p.unit}`,
      `${p.minQuantity} ${p.unit}`,
      formatBRL(p.unitCost),
      formatBRL(lineTotal),
      stockLabel(p),
    ];
  });

  const safeSlug = filterSlug.replace(/[^a-zA-Z0-9_-]/g, '_');

  renderPdfReport({
    title: 'Relatório de Estoque de Peças e Insumos',
    filterSummary,
    summaryLine: `SKUs listados: ${parts.length}   |   Itens em alerta/esgotados: ${criticalCount}   |   Valor imobilizado: ${formatBRL(totalValue)}`,
    head: [
      [
        'SKU',
        'Peça / Insumo',
        'Categoria',
        'Fornecedor',
        'Últ. Reposição',
        'Saldo Atual',
        'Mínimo',
        'Custo Unit.',
        'Total Estoque',
        'Situação',
      ],
    ],
    body,
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
    filename: `FleetCare_Estoque_Pecas_${safeSlug}_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: 'landscape',
  });
}
