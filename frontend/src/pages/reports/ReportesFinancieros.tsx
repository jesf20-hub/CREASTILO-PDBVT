import { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { financialApi, contableApi } from '@/services/api';
import ExportButton from '@/components/ui/ExportButton';
import {
  TrendingUp, TrendingDown, DollarSign, BarChart3, FileSpreadsheet,
  HelpCircle, Printer, ChevronDown, ChevronRight,
  CheckCircle2, XCircle, ArrowUpCircle, ArrowDownCircle,
  Wallet, Receipt, Landmark, Scale, ArrowRightLeft, Download,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, Legend, ReferenceLine,
  Line, ComposedChart,
} from 'recharts';

// ============================================================
// TYPES
// ============================================================

type Periodo = { id: number; nombre: string; fechaInicio: string; fechaFin: string; cerrado: boolean };

type CuentaItem = { cuenta?: string; nombre?: string; codigo?: string; tipo?: string; monto: number };
type CuentaGroup = { cuentas: CuentaItem[]; total: number };

type CashFlowItem = { poliza?: string; cuenta?: string; concepto?: string; monto: number };

// ============================================================
// HELPERS
// ============================================================

function fmtCurrency(n: number): string {
  return `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmt(n: number | string | null | undefined): string {
  return fmtCurrency(Number(n) || 0);
}

function pctStr(value: number, of: number): string {
  if (!of || of === 0) return '0.0%';
  return `${((value / of) * 100).toFixed(1)}%`;
}

function cn(...classes: (string | false | undefined | null)[]) {
  return classes.filter(Boolean).join(' ');
}

// ============================================================
// SHARED COMPONENTS
// ============================================================

function TooltipHelp({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn('group relative inline-flex items-center cursor-help', className)}>
      <HelpCircle className="w-4 h-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors" />
      <span className="absolute z-50 left-1/2 -translate-x-1/2 bottom-full mb-2 w-64 p-3 bg-gray-900 dark:bg-gray-100 text-gray-100 dark:text-gray-900 text-xs rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 pointer-events-none">
        {text}
        <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-gray-100" />
      </span>
    </span>
  );
}

function SummaryCard({
  label, value, sub, icon: Icon, color, negative,
}: {
  label: string; value: number; sub?: string; icon: any; color: string; negative?: boolean;
}) {
  const isNegative = negative ? value < 0 : false;
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">{label}</p>
        <Icon className={`w-5 h-5 ${color}`} />
      </div>
      <p className={`text-xl font-bold font-mono ${isNegative ? 'text-red-600' : color}`}>
        {value < 0 ? '-' : ''}{fmtCurrency(value)}
      </p>
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
    </div>
  );
}

function ExpandableSection({
  title, icon: Icon, color, total, pctOf, children, defaultOpen,
}: {
  title: string; icon: any; color: string; total: number; pctOf: number;
  children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen ?? true);
  return (
    <div className={cn(
      'card p-0 overflow-hidden border-l-4',
      color === 'green' && 'border-l-green-500',
      color === 'red' && 'border-l-red-500',
      color === 'blue' && 'border-l-blue-500',
      color === 'orange' && 'border-l-orange-500',
      color === 'purple' && 'border-l-purple-500',
    )}>
      <button
        onClick={() => setOpen(!open)}
        className="w-full px-4 py-3 flex items-center gap-2 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
      >
        <Icon className={cn('w-5 h-5',
          color === 'green' ? 'text-green-600' : color === 'red' ? 'text-red-600' : color === 'blue' ? 'text-blue-600' : color === 'orange' ? 'text-orange-600' : 'text-purple-600',
        )} />
        <h3 className="font-semibold text-sm flex-1 text-left">{title}</h3>
        <span className="text-sm font-mono font-bold text-gray-700 dark:text-gray-300">{fmtCurrency(total)}</span>
        <span className={cn('text-xs px-2 py-0.5 rounded font-medium',
          color === 'green' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
          color === 'red' ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' :
          color === 'blue' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' :
          'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
        )}>
          {pctStr(total, pctOf)}
        </span>
        {open ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
      </button>
      {open && <div>{children}</div>}
    </div>
  );
}

function PrintButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="btn-secondary text-xs flex items-center gap-1.5 px-3 py-1.5"
    >
      <Printer className="w-3.5 h-3.5" />
      Imprimir
    </button>
  );
}

// ============================================================
// MAIN PAGE
// ============================================================

export default function ReportesFinancieros() {
  const [periodoId, setPeriodoId] = useState<number | ''>('');
  const [tab, setTab] = useState<'income' | 'balance' | 'cash'>('income');

  const { data: periodos, isLoading: periodosLoading } = useQuery({
    queryKey: ['contable-periodos'],
    queryFn: () => contableApi.periodos().then((r) => r.data),
  });

  const periodoList: Periodo[] = useMemo(() => {
    const raw = (periodos as any)?.data || periodos || [];
    return Array.isArray(raw) ? raw : [];
  }, [periodos]);

  useEffect(() => {
    if (periodoList.length > 0 && periodoId === '') {
      const sorted = [...periodoList].sort((a, b) =>
        new Date(b.fechaFin || 0).getTime() - new Date(a.fechaFin || 0).getTime(),
      );
      setPeriodoId(sorted[0].id);
    }
  }, [periodoList, periodoId]);

  const { data: incomeData, isLoading: incomeLoading } = useQuery({
    queryKey: ['financial-income', periodoId],
    queryFn: () => financialApi.incomeStatement(Number(periodoId)).then((r) => r.data),
    enabled: tab === 'income' && !!periodoId,
  });

  const { data: balanceData, isLoading: balanceLoading } = useQuery({
    queryKey: ['financial-balance', periodoId],
    queryFn: () => financialApi.balanceSheet(Number(periodoId)).then((r) => r.data),
    enabled: tab === 'balance' && !!periodoId,
  });

  const { data: cashData, isLoading: cashLoading } = useQuery({
    queryKey: ['financial-cash', periodoId],
    queryFn: () => financialApi.cashFlow(Number(periodoId)).then((r) => r.data),
    enabled: tab === 'cash' && !!periodoId,
  });

  const selectedPeriodo = useMemo(
    () => periodoList.find((p) => p.id === periodoId),
    [periodoList, periodoId],
  );

  const tabs = [
    { key: 'income' as const, label: 'Estado de Resultados', icon: BarChart3 },
    { key: 'balance' as const, label: 'Balance General', icon: Scale },
    { key: 'cash' as const, label: 'Flujo de Efectivo', icon: ArrowRightLeft },
  ];

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <h1 className="page-title flex items-center gap-2">
          Reportes Financieros
          <TooltipHelp text="Visualiza el desempeno financiero del negocio: Estado de Resultados (ganancias y perdidas), Balance General (activos vs pasivos + capital), y Flujo de Efectivo (entradas y salidas de dinero)." />
        </h1>
        {periodoId && <PrintButton onClick={handlePrint} />}
      </div>

      <div className="flex gap-4 items-center flex-wrap">
        <select
          className="input-field w-72"
          value={periodoId}
          onChange={(e) => setPeriodoId(e.target.value ? Number(e.target.value) : '')}
        >
          <option value="">Seleccionar periodo contable...</option>
          {periodoList.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} ({p.fechaInicio?.slice(0, 10)} - {p.fechaFin?.slice(0, 10)})
              {p.cerrado ? ' [CERRADO]' : ''}
            </option>
          ))}
        </select>
        {selectedPeriodo && (
          <span className="text-xs text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-full">
            {selectedPeriodo.fechaInicio?.slice(0, 10)} — {selectedPeriodo.fechaFin?.slice(0, 10)}
            {selectedPeriodo.cerrado && ' · Cerrado'}
          </span>
        )}
      </div>

      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700 print:hidden">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5',
              tab === t.key
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300',
            )}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {!periodoId ? (
        <div className="card text-center py-12 text-gray-400">
          <FileSpreadsheet className="w-12 h-12 mx-auto mb-3" />
          <p>Seleccione un periodo contable para visualizar el reporte</p>
          {periodosLoading && <p className="text-xs mt-2">Cargando periodos...</p>}
        </div>
      ) : tab === 'income' ? (
        <IncomeStatementTab data={incomeData} isLoading={incomeLoading} periodName={selectedPeriodo?.nombre} periodoId={periodoId} />
      ) : tab === 'balance' ? (
        <BalanceSheetTab data={balanceData} isLoading={balanceLoading} periodName={selectedPeriodo?.nombre} periodoId={periodoId} />
      ) : (
        <CashFlowTab data={cashData} isLoading={cashLoading} periodName={selectedPeriodo?.nombre} />
      )}
    </div>
  );
}

// ============================================================
// ESTADO DE RESULTADOS
// ============================================================

function IncomeStatementTab({ data, isLoading, periodName, periodoId }: { data: any; isLoading: boolean; periodName?: string; periodoId?: number | '' }) {
  if (isLoading) return <div className="card text-center py-12 text-gray-400"><Spinner /> Cargando reporte...</div>;
  if (!data) return <EmptyState title="Estado de Resultados" />;

  const ingCuentas: CuentaItem[] = data?.ingresos?.cuentas || [];
  const cosCuentas: CuentaItem[] = data?.costos?.cuentas || [];
  const gasCuentas: CuentaItem[] = data?.gastos?.cuentas || [];
  const totalIngresos = Number(data?.ingresos?.total ?? 0);
  const totalCostos = Number(data?.costos?.total ?? 0);
  const totalGastos = Number(data?.gastos?.total ?? 0);
  const utilidadBruta = Number(data?.utilidadBruta ?? (totalIngresos - totalCostos));
  const utilidadNeta = Number(data?.utilidadNeta ?? (utilidadBruta - totalGastos));
  const hasData = totalIngresos > 0 || totalCostos > 0 || totalGastos > 0;

  const waterfallData = [
    { name: 'Ingresos', value: totalIngresos, fill: '#22c55e' },
    { name: 'Costos', value: -totalCostos, fill: '#ef4444' },
    { name: 'Util. Bruta', value: utilidadBruta, fill: '#3b82f6' },
    { name: 'Gastos', value: -totalGastos, fill: '#f97316' },
    { name: 'Util. Neta', value: utilidadNeta, fill: '#2563eb' },
  ];

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">Estado de Resultados</h2>
          <p className="text-sm text-gray-500">{periodName || data.periodo}</p>
        </div>
        <div className="flex items-center gap-2">
          <TooltipHelp text="Muestra los ingresos, costos y gastos del periodo para calcular la utilidad neta. Tambien conocido como 'Estado de Perdidas y Ganancias'." />
          {periodoId && <ExportButton endpoint="income-statement" filename={`estado-resultados-${periodName || periodoId}`} filters={{ periodoId }} />}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <SummaryCard label="Ingresos" value={totalIngresos} icon={TrendingUp} color="text-green-600"
          sub={`100% de ingresos`} />
        <SummaryCard label="Costos" value={totalCostos} icon={TrendingDown} color="text-red-600"
          sub={pctStr(totalCostos, totalIngresos) + ' de ingresos'} />
        <SummaryCard label="Utilidad Bruta" value={utilidadBruta} icon={DollarSign} color="text-blue-600"
          sub={pctStr(utilidadBruta, totalIngresos) + ' margen bruto'} />
        <SummaryCard label="Utilidad Neta" value={utilidadNeta} icon={Landmark} color={utilidadNeta >= 0 ? 'text-emerald-600' : 'text-red-600'}
          sub={pctStr(utilidadNeta, totalIngresos) + ' margen neto'} />
      </div>

      {/* Waterfall Chart */}
      {hasData && (
        <div className="card print:border print:shadow-none">
          <h3 className="text-sm font-semibold text-gray-600 dark:text-gray-300 mb-4 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-primary-600" />
            Visualizacion
          </h3>
          <div className="w-full h-64 print:h-48">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={waterfallData} margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6b7280' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6b7280' }}
                  tickFormatter={(v) => `$${(Math.abs(v) / 1000).toFixed(0)}k`} />
                <Tooltip
                  formatter={(value: any) => [fmtCurrency(Number(value)), '']}
                  contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '13px' }}
                />
                <ReferenceLine y={0} stroke="#9ca3af" />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={60}>
                  {waterfallData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-6 mt-3 text-xs text-gray-500 flex-wrap">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-500 inline-block" /> Ingresos</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-500 inline-block" /> Costos</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-orange-500 inline-block" /> Gastos</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-600 inline-block" /> Utilidad</span>
          </div>
        </div>
      )}

      {/* Ingresos Section */}
      <ExpandableSection title="Ingresos" icon={TrendingUp} color="green" total={totalIngresos} pctOf={totalIngresos}>
        <CuentaTable items={ingCuentas} isIncome color="green" />
      </ExpandableSection>

      {/* Costos Section */}
      <ExpandableSection title="Costos de Venta" icon={TrendingDown} color="red" total={totalCostos} pctOf={totalIngresos}>
        <CuentaTable items={cosCuentas} isIncome={false} color="red" />
      </ExpandableSection>

      {/* Utilidad Bruta - interleaved result line */}
      <div className="flex items-center gap-4 px-4 py-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
        <DollarSign className="w-5 h-5 text-blue-600" />
        <span className="text-sm font-medium text-blue-700 dark:text-blue-300">Utilidad Bruta (Ingresos - Costos)</span>
        <span className="ml-auto text-lg font-bold font-mono text-blue-700 dark:text-blue-300">{fmtCurrency(utilidadBruta)}</span>
        <span className="text-xs px-2 py-0.5 bg-blue-200 dark:bg-blue-800 text-blue-700 dark:text-blue-300 rounded">
          {pctStr(utilidadBruta, totalIngresos)}
        </span>
      </div>

      {/* Gastos Section */}
      <ExpandableSection title="Gastos de Operacion" icon={TrendingDown} color="orange" total={totalGastos} pctOf={totalIngresos}>
        <CuentaTable items={gasCuentas} isIncome={false} color="red" />
      </ExpandableSection>

      {/* Utilidad Neta - final result */}
      <div className={cn(
        'flex items-center gap-4 px-4 py-4 rounded-lg border-2',
        utilidadNeta >= 0
          ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-700'
          : 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-700',
      )}>
        <div className={cn('w-10 h-10 rounded-full flex items-center justify-center',
          utilidadNeta >= 0 ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-800 dark:text-emerald-400' : 'bg-red-100 text-red-600 dark:bg-red-800 dark:text-red-400')}>
          {utilidadNeta >= 0 ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
        </div>
        <div>
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
            Utilidad Neta {utilidadNeta >= 0 ? '' : '(Perdida)'}
          </p>
          <p className="text-xs text-gray-500">Utilidad Bruta - Gastos de Operacion</p>
        </div>
        <span className={cn('ml-auto text-xl font-bold font-mono',
          utilidadNeta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>
          {fmtCurrency(utilidadNeta)}
        </span>
        <span className={cn('text-sm font-semibold',
          utilidadNeta >= 0 ? 'text-emerald-600' : 'text-red-600')}>
          {pctStr(utilidadNeta, totalIngresos)}
        </span>
      </div>

      {!hasData && (
        <div className="card text-center py-8 text-gray-400">
          <Receipt className="w-10 h-10 mx-auto mb-2" />
          <p>No hay movimientos en este periodo</p>
        </div>
      )}
    </div>
  );
}

function CuentaTable({ items, isIncome, color }: { items: CuentaItem[]; isIncome: boolean; color: string }) {
  const total = items.reduce((s, i) => s + Number(i.monto || 0), 0);
  if (items.length === 0) {
    return <p className="text-gray-400 text-sm py-6 text-center">Sin cuentas registradas</p>;
  }
  return (
    <table className="w-full">
      <thead className="bg-gray-50 dark:bg-gray-700/50 border-b dark:border-gray-600">
        <tr>
          <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Codigo</th>
          <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Cuenta</th>
          <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Monto</th>
          <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider w-20">%</th>
        </tr>
      </thead>
      <tbody className="divide-y dark:divide-gray-700">
        {items.map((item, i) => {
          const name = item.cuenta || item.nombre || '-';
          const code = item.codigo || '-';
          const mnt = Number(item.monto || 0);
          return (
            <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
              <td className="px-4 py-2.5 text-xs font-mono text-gray-400">{code}</td>
              <td className="px-4 py-2.5 text-sm">{name}</td>
              <td className={cn('px-4 py-2.5 text-sm text-right font-mono font-medium',
                isIncome ? 'text-green-600' : 'text-red-600')}>
                {fmtCurrency(mnt)}
              </td>
              <td className="px-4 py-2.5 text-xs text-right text-gray-400">
                {total > 0 ? pctStr(mnt, total) : '-'}
              </td>
            </tr>
          );
        })}
      </tbody>
      <tfoot className={cn('font-bold',
        color === 'green' ? 'bg-green-50 dark:bg-green-900/20' : 'bg-red-50 dark:bg-red-900/20')}>
        <tr>
          <td colSpan={2} className="px-4 py-2.5 text-sm">Total</td>
          <td className={cn('px-4 py-2.5 text-sm text-right font-mono',
            color === 'green' ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400')}>
            {fmtCurrency(total)}
          </td>
          <td className="px-4 py-2.5 text-right text-sm font-semibold">100%</td>
        </tr>
      </tfoot>
    </table>
  );
}

// ============================================================
// BALANCE GENERAL
// ============================================================

function BalanceSheetTab({ data, isLoading, periodName, periodoId }: { data: any; isLoading: boolean; periodName?: string; periodoId?: number | '' }) {
  if (isLoading) return <div className="card text-center py-12 text-gray-400"><Spinner /> Cargando reporte...</div>;
  if (!data) return <EmptyState title="Balance General" />;

  const actCuentas: CuentaItem[] = data?.activo?.cuentas || [];
  const pasCuentas: CuentaItem[] = data?.pasivo?.cuentas || [];
  const capCuentas: CuentaItem[] = data?.capital?.cuentas || [];
  const totalActivo = Number(data?.activo?.total ?? 0);
  const totalPasivo = Number(data?.pasivo?.total ?? 0);
  const totalCapital = Number(data?.capital?.total ?? 0);
  const totalPasivoCapital = totalPasivo + totalCapital;
  const diferencia = totalActivo - totalPasivoCapital;
  const balanceado = Math.abs(diferencia) < 0.01;
  const maxTotal = Math.max(totalActivo, totalPasivoCapital, 1);

  const barData = [
    { name: 'Activo', value: totalActivo, fill: '#3b82f6' },
    { name: 'Pasivo', value: totalPasivo, fill: '#f97316' },
    { name: 'Capital', value: totalCapital, fill: '#8b5cf6' },
  ];

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">Balance General</h2>
          <p className="text-sm text-gray-500">{periodName || data.periodo}</p>
        </div>
        <div className="flex items-center gap-2">
          <TooltipHelp text="Muestra la situacion financiera: lo que posee el negocio (Activo), lo que debe (Pasivo) y la inversion de los duenos (Capital). La ecuacion contable es: Activo = Pasivo + Capital." />
          {periodoId && <ExportButton endpoint="balance-sheet" filename={`balance-general-${periodName || periodoId}`} filters={{ periodoId }} />}
        </div>
      </div>

      {/* Balance Check Banner */}
      <div className={cn(
        'flex items-center gap-4 px-5 py-4 rounded-xl border-2',
        balanceado
          ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-700'
          : 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-700',
      )}>
        <div className={cn('w-12 h-12 rounded-full flex items-center justify-center text-2xl',
          balanceado ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-800 dark:text-emerald-400' : 'bg-red-100 text-red-600 dark:bg-red-800 dark:text-red-400')}>
          {balanceado ? '✓' : '✗'}
        </div>
        <div className="flex-1">
          <p className={cn('text-sm font-bold', balanceado ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-800 dark:text-red-300')}>
            {balanceado ? 'Balanceado' : 'No Balanceado'}
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {balanceado
              ? 'Activo = Pasivo + Capital — Las cuentas cuadran correctamente.'
              : `Diferencia: ${fmtCurrency(diferencia)} — Revise los saldos de las cuentas.`}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-gray-500">Activo</p>
          <p className="text-lg font-bold font-mono text-blue-600">{fmtCurrency(totalActivo)}</p>
          <p className="text-xs text-gray-500 mt-1">Pasivo + Capital</p>
          <p className="text-lg font-bold font-mono text-gray-700 dark:text-gray-300">{fmtCurrency(totalPasivoCapital)}</p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <SummaryCard label="Total Activo" value={totalActivo} sub="Lo que posee el negocio"
          icon={Wallet} color="text-blue-600" />
        <SummaryCard label="Total Pasivo" value={totalPasivo} sub="Deudas y obligaciones"
          icon={Receipt} color="text-orange-600" />
        <SummaryCard label="Total Capital" value={totalCapital} sub="Patrimonio de los duenos"
          icon={Landmark} color="text-purple-600" />
      </div>

      {/* Bar Chart: Activo vs Pasivo + Capital */}
      <div className="card print:border print:shadow-none">
        <h3 className="text-sm font-semibold text-gray-600 dark:text-gray-300 mb-4 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-primary-600" />
          Activo = Pasivo + Capital
        </h3>
        <div className="w-full h-48 print:h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
              layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#6b7280' }}
                tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#6b7280' }} width={70} />
              <Tooltip
                formatter={(value: any) => [fmtCurrency(Number(value)), '']}
                contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '13px' }}
              />
              <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={40}
                label={{ position: 'right', fontSize: 11, fill: '#6b7280', formatter: (v: number) => fmtCurrency(v) }}>
                {barData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Three Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Activo */}
        <div className="card p-0 overflow-hidden border-t-4 border-t-blue-500">
          <div className="px-4 py-3 bg-blue-50 dark:bg-blue-900/20 border-b dark:border-gray-700">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-blue-600" />
              <h3 className="font-semibold text-sm text-blue-700 dark:text-blue-300">Activo</h3>
            </div>
          </div>
          {actCuentas.length > 0 ? (
            <BalanceItemList items={actCuentas} total={totalActivo} />
          ) : (
            <p className="text-gray-400 text-sm py-6 text-center">Sin cuentas</p>
          )}
          <div className="px-4 py-2.5 bg-blue-50 dark:bg-blue-900/20 border-t dark:border-gray-700 font-bold flex justify-between">
            <span className="text-sm text-blue-700 dark:text-blue-300">Total Activo</span>
            <span className="text-sm font-mono text-blue-700 dark:text-blue-300">{fmtCurrency(totalActivo)}</span>
          </div>
        </div>

        {/* Pasivo */}
        <div className="card p-0 overflow-hidden border-t-4 border-t-orange-500">
          <div className="px-4 py-3 bg-orange-50 dark:bg-orange-900/20 border-b dark:border-gray-700">
            <div className="flex items-center gap-2">
              <Receipt className="w-5 h-5 text-orange-600" />
              <h3 className="font-semibold text-sm text-orange-700 dark:text-orange-300">Pasivo</h3>
            </div>
          </div>
          {pasCuentas.length > 0 ? (
            <BalanceItemList items={pasCuentas} total={totalPasivo} />
          ) : (
            <p className="text-gray-400 text-sm py-6 text-center">Sin cuentas</p>
          )}
          <div className="px-4 py-2.5 bg-orange-50 dark:bg-orange-900/20 border-t dark:border-gray-700 font-bold flex justify-between">
            <span className="text-sm text-orange-700 dark:text-orange-300">Total Pasivo</span>
            <span className="text-sm font-mono text-orange-700 dark:text-orange-300">{fmtCurrency(totalPasivo)}</span>
          </div>
        </div>

        {/* Capital */}
        <div className="card p-0 overflow-hidden border-t-4 border-t-purple-500">
          <div className="px-4 py-3 bg-purple-50 dark:bg-purple-900/20 border-b dark:border-gray-700">
            <div className="flex items-center gap-2">
              <Landmark className="w-5 h-5 text-purple-600" />
              <h3 className="font-semibold text-sm text-purple-700 dark:text-purple-300">Capital</h3>
            </div>
          </div>
          {capCuentas.length > 0 ? (
            <BalanceItemList items={capCuentas} total={totalCapital} />
          ) : (
            <p className="text-gray-400 text-sm py-6 text-center">Sin cuentas</p>
          )}
          <div className="px-4 py-2.5 bg-purple-50 dark:bg-purple-900/20 border-t dark:border-gray-700 font-bold flex justify-between">
            <span className="text-sm text-purple-700 dark:text-purple-300">Total Capital</span>
            <span className="text-sm font-mono text-purple-700 dark:text-purple-300">{fmtCurrency(totalCapital)}</span>
          </div>
        </div>
      </div>

      {/* Horizontal bars showing proportion */}
      <div className="card print:border print:shadow-none">
        <h3 className="text-sm font-semibold text-gray-600 dark:text-gray-300 mb-4">Proporcion de la Ecuacion Contable</h3>
        <div className="space-y-2">
          <div>
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Activo</span>
              <span>{fmtCurrency(totalActivo)}</span>
            </div>
            <div className="h-6 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full transition-all"
                style={{ width: `${(totalActivo / maxTotal) * 100}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-xs text-gray-500 mb-1">
              <span>Pasivo + Capital</span>
              <span>{fmtCurrency(totalPasivoCapital)}</span>
            </div>
            <div className="h-6 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
              <div className="h-full flex rounded-full transition-all">
                <div className="h-full bg-orange-500"
                  style={{ width: `${(totalPasivo / maxTotal) * 100}%` }} />
                <div className="h-full bg-purple-500"
                  style={{ width: `${(totalCapital / maxTotal) * 100}%` }} />
              </div>
            </div>
            <div className="flex gap-4 mt-1 text-xs text-gray-400">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-orange-500 inline-block" /> Pasivo</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-purple-500 inline-block" /> Capital</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function BalanceItemList({ items, total }: { items: CuentaItem[]; total: number }) {
  return (
    <div className="max-h-80 overflow-y-auto">
      {items.map((item, i) => {
        const name = item.nombre || item.cuenta || '-';
        const code = item.codigo || '';
        const mnt = Number(item.monto || 0);
        return (
          <div key={i} className="px-4 py-2.5 flex justify-between items-center hover:bg-gray-50 dark:hover:bg-gray-700/30 border-b dark:border-gray-700 last:border-0 transition-colors">
            <div className="flex-1 min-w-0">
              <p className="text-sm truncate">{name}</p>
              {code && <p className="text-xs text-gray-400 font-mono">{code}</p>}
            </div>
            <div className="text-right ml-3">
              <p className="text-sm font-mono font-medium text-gray-700 dark:text-gray-300">{fmtCurrency(mnt)}</p>
              <p className="text-xs text-gray-400">{total > 0 ? pctStr(mnt, total) : '-'}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================
// FLUJO DE EFECTIVO
// ============================================================

function CashFlowTab({ data, isLoading, periodName }: { data: any; isLoading: boolean; periodName?: string }) {
  if (isLoading) return <div className="card text-center py-12 text-gray-400"><Spinner /> Cargando reporte...</div>;
  if (!data) return <EmptyState title="Flujo de Efectivo" />;

  if (data.message && !data.entradas?.length && !data.salidas?.length) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">Flujo de Efectivo</h2>
            <p className="text-sm text-gray-500">{periodName || data.periodo}</p>
          </div>
        </div>
        <div className="card text-center py-12 text-gray-400">
          <Wallet className="w-10 h-10 mx-auto mb-2" />
          <p>{data.message}</p>
        </div>
      </div>
    );
  }

  const entradas: CashFlowItem[] = data?.entradas || [];
  const salidas: CashFlowItem[] = data?.salidas || [];
  const totalEntradas = Number(data?.totalEntradas ?? 0);
  const totalSalidas = Number(data?.totalSalidas ?? 0);
  const saldoFinal = Number(data?.saldoFinal ?? (totalEntradas - totalSalidas));
  const saldoInicial = Number(data?.saldoInicial ?? 0);

  // Build combined timeline with running balance
  const timeline: { type: 'in' | 'out'; poliza: string; cuenta: string; concepto: string; monto: number; runningBalance: number }[] = [];
  let running = saldoInicial;
  const allEntries = [
    ...entradas.map((e) => ({ ...e, type: 'in' as const })),
    ...salidas.map((e) => ({ ...e, type: 'out' as const })),
  ];
  allEntries.sort(() => 0); // preserve order from API
  for (const e of allEntries) {
    const mnt = Number(e.monto || 0);
    if (e.type === 'in') running += mnt;
    else running -= mnt;
    timeline.push({
      type: e.type,
      poliza: e.poliza || '-',
      cuenta: e.cuenta || '-',
      concepto: e.concepto || '-',
      monto: mnt,
      runningBalance: running,
    });
  }

  const cashBarData = [
    { name: 'Saldo\nInicial', base: 0, value: saldoInicial, fill: '#6b7280' },
    { name: '+Entradas', base: saldoInicial, value: totalEntradas, fill: '#22c55e' },
    { name: '−Salidas', base: saldoInicial + totalEntradas, value: totalSalidas > 0 ? -totalSalidas : 0, fill: '#ef4444' },
    { name: '=Saldo\nFinal', base: 0, value: saldoFinal, fill: saldoFinal >= 0 ? '#3b82f6' : '#ef4444' },
  ];

  const handleExportCash = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push('Flujo de Efectivo');
    lines.push(`Periodo: ${periodName || ''}`);
    lines.push(`Saldo Inicial: $${saldoInicial.toFixed(2)}`);
    lines.push(`Total Entradas: $${totalEntradas.toFixed(2)}`);
    lines.push(`Total Salidas: $${totalSalidas.toFixed(2)}`);
    lines.push(`Saldo Final: $${saldoFinal.toFixed(2)}`);
    lines.push('');
    lines.push('ENTRADAS');
    lines.push('Poliza,Cuenta,Concepto,Monto');
    entradas.forEach((e) => lines.push(`"${e.poliza || ''}","${e.cuenta || ''}","${e.concepto || ''}",${Number(e.monto || 0).toFixed(2)}`));
    lines.push('');
    lines.push('SALIDAS');
    lines.push('Poliza,Cuenta,Concepto,Monto');
    salidas.forEach((e) => lines.push(`"${e.poliza || ''}","${e.cuenta || ''}","${e.concepto || ''}",${Number(e.monto || 0).toFixed(2)}`));
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flujo-efectivo-${periodName || 'reporte'}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100">Flujo de Efectivo</h2>
          <p className="text-sm text-gray-500">{periodName || data.periodo}</p>
        </div>
        <div className="flex items-center gap-2">
          <TooltipHelp text="Muestra como entra y sale el dinero del negocio. Ayuda a entender la liquidez: si el negocio genera suficiente efectivo para cubrir sus gastos." />
          <button onClick={handleExportCash} className="btn-secondary text-xs flex items-center gap-1.5 px-3 py-1.5">
            <Download className="w-3.5 h-3.5" />
            Exportar
          </button>
          <PrintButton onClick={() => window.print()} />
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <SummaryCard label="Saldo Inicial" value={saldoInicial} icon={Wallet} color="text-gray-600"
          sub="Al inicio del periodo" />
        <SummaryCard label="Entradas" value={totalEntradas} icon={ArrowUpCircle} color="text-green-600"
          sub="Efectivo recibido" />
        <SummaryCard label="Salidas" value={totalSalidas} icon={ArrowDownCircle} color="text-red-600"
          sub="Efectivo pagado" />
        <SummaryCard label="Saldo Final" value={saldoFinal} icon={DollarSign}
          color={saldoFinal >= 0 ? 'text-emerald-600' : 'text-red-600'}
          sub="Al cierre del periodo" />
      </div>

      {/* Cash Flow Visual - Waterfall Chart */}
      <div className="card print:border print:shadow-none">
        <h3 className="text-sm font-semibold text-gray-600 dark:text-gray-300 mb-4 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-primary-600" />
          Cascada de Flujo de Efectivo
        </h3>
        <div className="w-full h-72 print:h-48">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={cashBarData} margin={{ top: 20, right: 30, left: 30, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#6b7280' }}
                tickFormatter={(v) => `$${(Math.abs(v) / 1000).toFixed(0)}k`}
                axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(value: any, name: string) => {
                  if (name === 'base') return ['', ''];
                  return [fmtCurrency(Number(value)), ''];
                }}
                contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', fontSize: '13px' }}
              />
              <Bar dataKey="base" stackId="stack" fill="transparent" />
              <Bar dataKey="value" stackId="stack" radius={[4, 4, 0, 0]} maxBarSize={70}>
                {cashBarData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex justify-center gap-6 mt-3 text-xs text-gray-500 flex-wrap">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-gray-400 inline-block" /> Saldo Inicial</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-500 inline-block" /> + Entradas</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-500 inline-block" /> − Salidas</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-blue-600 inline-block" /> = Saldo Final</span>
        </div>
      </div>

      {/* Cash Flow Equation Visual */}
      <div className={cn(
        'flex items-center justify-center gap-3 flex-wrap px-6 py-5 rounded-xl',
        'bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700',
      )}>
        <div className="text-center">
          <p className="text-xs text-gray-500 mb-1">SI</p>
          <p className="text-lg font-bold font-mono text-gray-700 dark:text-gray-300">{fmtCurrency(saldoInicial)}</p>
          <p className="text-[10px] text-gray-400">Saldo Inicial</p>
        </div>
        <span className="text-2xl text-green-600 font-bold">+</span>
        <div className="text-center">
          <p className="text-xs text-gray-500 mb-1">E</p>
          <p className="text-lg font-bold font-mono text-green-600">{fmtCurrency(totalEntradas)}</p>
          <p className="text-[10px] text-gray-400">Entradas</p>
        </div>
        <span className="text-2xl text-red-600 font-bold">−</span>
        <div className="text-center">
          <p className="text-xs text-gray-500 mb-1">S</p>
          <p className="text-lg font-bold font-mono text-red-600">{fmtCurrency(totalSalidas)}</p>
          <p className="text-[10px] text-gray-400">Salidas</p>
        </div>
        <span className="text-2xl text-gray-400 font-bold">=</span>
        <div className={cn('text-center px-4 py-2 rounded-lg',
          saldoFinal >= 0 ? 'bg-emerald-100 dark:bg-emerald-900/30' : 'bg-red-100 dark:bg-red-900/30')}>
          <p className="text-xs text-gray-500 mb-1">SF</p>
          <p className={cn('text-lg font-bold font-mono', saldoFinal >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>
            {fmtCurrency(saldoFinal)}
          </p>
          <p className="text-[10px] text-gray-400">Saldo Final</p>
        </div>
        <div className="w-full text-center mt-1">
          <p className="text-xs text-gray-400 font-mono">
            SI + E − S = SF  →  {fmtCurrency(saldoInicial)} + {fmtCurrency(totalEntradas)} − {fmtCurrency(totalSalidas)} = {fmtCurrency(saldoFinal)}
          </p>
        </div>
      </div>

      {/* Entradas */}
      <ExpandableSection title="Entradas de Efectivo" icon={ArrowUpCircle} color="green"
        total={totalEntradas} pctOf={totalEntradas + totalSalidas} defaultOpen>
        <CashFlowItemTable items={entradas} type="in" />
      </ExpandableSection>

      {/* Salidas */}
      <ExpandableSection title="Salidas de Efectivo" icon={ArrowDownCircle} color="red"
        total={totalSalidas} pctOf={totalEntradas + totalSalidas} defaultOpen>
        <CashFlowItemTable items={salidas} type="out" />
      </ExpandableSection>

      {/* Running Balance Timeline */}
      {timeline.length > 0 && (
        <ExpandableSection title="Detalle con Saldo Acumulado" icon={Wallet} color="blue"
          total={saldoFinal} pctOf={saldoFinal} defaultOpen={false}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-700/50 border-b dark:border-gray-600">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">#</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Poliza</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Concepto</th>
                  <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Monto</th>
                  <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-gray-700">
                {saldoInicial !== 0 && (
                  <tr className="bg-gray-50 dark:bg-gray-700/30">
                    <td className="px-4 py-2 text-xs text-gray-400" colSpan={3}>Saldo Inicial</td>
                    <td className="px-4 py-2 text-xs text-right text-gray-400">—</td>
                    <td className="px-4 py-2 text-sm text-right font-mono font-medium text-gray-600">{fmtCurrency(saldoInicial)}</td>
                  </tr>
                )}
                {timeline.map((item, i) => (
                  <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                    <td className="px-4 py-2 text-xs text-gray-400">{i + 1}</td>
                    <td className="px-4 py-2 text-xs font-mono text-gray-500">{item.poliza}</td>
                    <td className="px-4 py-2 text-sm max-w-48 truncate">{item.concepto}</td>
                    <td className={cn('px-4 py-2 text-sm text-right font-mono font-medium',
                      item.type === 'in' ? 'text-green-600' : 'text-red-600')}>
                      {item.type === 'in' ? '+' : '−'}{fmtCurrency(item.monto)}
                    </td>
                    <td className={cn('px-4 py-2 text-sm text-right font-mono font-semibold',
                      item.runningBalance >= 0 ? 'text-gray-700 dark:text-gray-300' : 'text-red-600')}>
                      {fmtCurrency(item.runningBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-blue-50 dark:bg-blue-900/20 font-bold">
                <tr>
                  <td colSpan={4} className="px-4 py-2.5 text-sm text-blue-700 dark:text-blue-300">Saldo Final</td>
                  <td className={cn('px-4 py-2.5 text-sm text-right font-mono',
                    saldoFinal >= 0 ? 'text-blue-700 dark:text-blue-300' : 'text-red-600')}>
                    {fmtCurrency(saldoFinal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </ExpandableSection>
      )}
    </div>
  );
}

function CashFlowItemTable({ items, type }: { items: CashFlowItem[]; type: 'in' | 'out' }) {
  if (items.length === 0) {
    return <p className="text-gray-400 text-sm py-6 text-center">Sin movimientos registrados</p>;
  }
  return (
    <table className="w-full">
      <thead className="bg-gray-50 dark:bg-gray-700/50 border-b dark:border-gray-600">
        <tr>
          <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Poliza</th>
          <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Concepto</th>
          <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider hidden md:table-cell">Cuenta</th>
          <th className="text-right px-4 py-2.5 text-xs font-medium text-gray-500 uppercase tracking-wider">Monto</th>
        </tr>
      </thead>
      <tbody className="divide-y dark:divide-gray-700">
        {items.map((item, i) => (
          <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
            <td className="px-4 py-2.5 text-xs font-mono text-gray-500">{item.poliza || '-'}</td>
            <td className="px-4 py-2.5 text-sm max-w-56 truncate">{item.concepto || '-'}</td>
            <td className="px-4 py-2.5 text-xs text-gray-400 hidden md:table-cell">{item.cuenta || '-'}</td>
            <td className={cn('px-4 py-2.5 text-sm text-right font-mono font-medium',
              type === 'in' ? 'text-green-600' : 'text-red-600')}>
              {fmtCurrency(Number(item.monto || 0))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ============================================================
// SHARED MINOR COMPONENTS
// ============================================================

function Spinner() {
  return (
    <div className="flex items-center justify-center gap-2">
      <div className="w-5 h-5 border-2 border-primary-600 border-t-transparent rounded-full animate-spin" />
      <span>Cargando...</span>
    </div>
  );
}

function EmptyState({ title }: { title: string }) {
  return (
    <div className="card text-center py-8 text-gray-400">
      <FileSpreadsheet className="w-10 h-10 mx-auto mb-2" />
      <p className="text-sm">{title} — Sin datos para mostrar</p>
    </div>
  );
}
