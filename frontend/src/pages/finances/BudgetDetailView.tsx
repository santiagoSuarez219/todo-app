import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useBudget, useUpdateBudget, useMonthlyExpenseSummary, useDuplicateBudget } from '../../hooks/finances/useBudgets';
import BudgetForm from '../../components/finances/BudgetForm';
import DuplicateBudgetForm from '../../components/finances/DuplicateBudgetForm';
import Modal from '../../components/Modal';
import { translateBudgetError } from '../../lib/translateBudgetError';
import { MONTHS } from '../../lib/budgetPeriod';
import { BudgetExpensesTable } from './budget-detail/BudgetExpensesTable';
import { BudgetIncomesSection } from './budget-detail/BudgetIncomesSection';
import { COP, TYPE_COLORS, TYPE_LABELS } from './budget-detail/expenseDisplay';
import type { BudgetNeighbor, UpdateBudgetDto, DuplicateBudgetResult } from '../../types';

function pct(value: number, totalIncome: number): string {
  return totalIncome > 0 ? `${(Math.round((value / totalIncome) * 10000) / 100).toFixed(1)}%` : '—';
}

// spec-038: `key={id}` reinicia todo el estado local (edición inline, modales,
// banner de duplicado, formulario de gasto planeado) al saltar de un
// presupuesto a otro con los botones anterior/siguiente.
export default function BudgetDetailView() {
  const { id } = useParams<{ id: string }>();
  return <BudgetDetailContent key={id} />;
}

function BudgetDetailContent() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: budget, isLoading, isError } = useBudget(id!);
  const { mutateAsync: update, isPending: isUpdating } = useUpdateBudget();
  const { data: monthlySummary } = useMonthlyExpenseSummary(budget?.year ?? 0, budget?.month ?? 0);
  const { mutateAsync: duplicate, isPending: isDuplicating } = useDuplicateBudget();

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [duplicateSuccess, setDuplicateSuccess] = useState<DuplicateBudgetResult | null>(null);
  function goToBudget(neighborId: string) {
    navigate(`/finances/budgets/${neighborId}`);
  }

  async function handleUpdateBudget(dto: UpdateBudgetDto) {
    try {
      setEditError(null);
      await update({ id: id!, dto });
      closeEditModal();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error desconocido';
      setEditError(translateBudgetError(message));
    }
  }

  function closeEditModal() {
    setEditModalOpen(false);
    setEditError(null);
  }

  async function handleDuplicate(dto: { month: number; year: number; name?: string }) {
    try {
      setDuplicateError(null);
      const result = await duplicate({ id: id!, dto });
      setDuplicateSuccess(result);
      setDuplicateModalOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error desconocido';
      setDuplicateError(translateBudgetError(message));
    }
  }

  if (isLoading) {
    return <p className="text-sm text-gray-400 dark:text-gray-500">Cargando…</p>;
  }

  if (isError || !budget) {
    return <p className="text-sm text-red-500 dark:text-red-400">Error al cargar el presupuesto.</p>;
  }

  const totalIncome = budget.totalIncome ?? 0;
  const byType = budget.byType ?? [];
  const plannedTotal = budget.plannedTotal ?? 0;
  // spec-039: los retiros no suman a los totales; van en su propio bloque.
  const withdrawals = budget.savingsWithdrawals ?? monthlySummary?.savingsWithdrawals;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <button
            onClick={() => navigate('/finances/budgets')}
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 mb-2 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
            Presupuestos
          </button>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{budget.name}</h1>
          <div className="flex items-center gap-1 mt-0.5">
            <NeighborButton direction="previous" neighbor={budget.previousBudget} disabled={!!editingExpenseId} onGo={goToBudget} />
            <p className="text-sm text-gray-500 dark:text-gray-400 min-w-32 text-center" aria-live="polite">
              {MONTHS[budget.month - 1]} {budget.year}
            </p>
            <NeighborButton direction="next" neighbor={budget.nextBudget} disabled={!!editingExpenseId} onGo={goToBudget} />
          </div>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setDuplicateModalOpen(true)}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-.621-.504-1.125-1.125-1.125H9.375c-.621 0-1.125.504-1.125 1.125v5.375c0 .621.504 1.125 1.125 1.125Z" />
            </svg>
            Duplicar
          </button>
          <button
            onClick={() => setEditModalOpen(true)}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487z" />
            </svg>
            Editar
          </button>
        </div>
      </div>

      {/* Resumen por tipo — planeado vs real, sin doble conteo (spec-035) */}
      {byType.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Resumen por tipo</h2>
            {totalIncome > 0 && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Ingresos del mes: <span className="font-medium text-gray-700 dark:text-gray-300">{COP.format(totalIncome)}</span>
              </p>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-700/50 text-xs text-gray-500 dark:text-gray-400">
                  <th className="text-left px-4 py-2 font-medium">Tipo</th>
                  <th className="text-right px-4 py-2 font-medium">Planeado</th>
                  <th className="text-right px-4 py-2 font-medium">Real</th>
                  <th className="text-right px-4 py-2 font-medium">Varianza</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {byType.map((s) => (
                  <tr key={s.type}>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${TYPE_COLORS[s.type]}`}>
                        {TYPE_LABELS[s.type]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">{COP.format(s.planned)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">{COP.format(s.executed)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums ${s.variance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
                      {COP.format(s.variance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 dark:bg-gray-700/50 font-semibold">
                  <td className="px-4 py-3 text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">Total</td>
                  <td className="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{COP.format(plannedTotal)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{COP.format(budget.executedTotal ?? 0)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{COP.format(budget.variance ?? 0)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Gastos del mes — planeado / ejecutado / varianza, sin doble conteo */}
      {monthlySummary && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Gastos del mes</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Planeado vs. ejecutado — cada gasto cuenta una sola vez</p>
          </div>
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm text-gray-600 dark:text-gray-400">Planeado</span>
              <div className="flex items-center gap-4 text-sm">
                <span className="tabular-nums text-gray-700 dark:text-gray-300">{COP.format(monthlySummary.plannedTotal)}</span>
                <span className="tabular-nums text-gray-400 dark:text-gray-500 w-14 text-right">{pct(monthlySummary.plannedTotal, totalIncome)}</span>
              </div>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm text-gray-600 dark:text-gray-400">Ejecutado</span>
              <div className="flex items-center gap-4 text-sm">
                <span className="tabular-nums text-gray-700 dark:text-gray-300">{COP.format(monthlySummary.executedTotal)}</span>
                <span className="tabular-nums text-gray-400 dark:text-gray-500 w-14 text-right">{pct(monthlySummary.executedTotal, totalIncome)}</span>
              </div>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3 bg-gray-50 dark:bg-gray-700/50">
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Varianza (planeado − ejecutado)</span>
              <div className="flex items-center gap-4 text-sm font-semibold">
                <span className={`tabular-nums ${monthlySummary.variance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>
                  {COP.format(monthlySummary.variance)}
                </span>
                <span className="tabular-nums text-gray-500 dark:text-gray-400 w-14 text-right">{pct(monthlySummary.variance, totalIncome)}</span>
              </div>
            </div>
            {monthlySummary.pendingPlannedTotal > 0 && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-xs text-yellow-700 dark:text-yellow-400">Pendiente por ejecutar</span>
                <span className="tabular-nums text-xs text-yellow-700 dark:text-yellow-400">{COP.format(monthlySummary.pendingPlannedTotal)}</span>
              </div>
            )}
            {monthlySummary.unplannedTotal > 0 && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-xs text-gray-500 dark:text-gray-400">No presupuestado</span>
                <span className="tabular-nums text-xs text-gray-500 dark:text-gray-400">{COP.format(monthlySummary.unplannedTotal)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* A sacar de ahorros este mes (spec-039) — retiros fuera de los totales */}
      {withdrawals && withdrawals.count > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">A sacar de ahorros este mes</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {withdrawals.count} retiro{withdrawals.count !== 1 ? 's' : ''} — no suman a los totales del presupuesto: esa plata ya se contó al aportar
            </p>
          </div>
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm text-gray-600 dark:text-gray-400">Planeado</span>
              <span className="tabular-nums text-sm text-gray-700 dark:text-gray-300">{COP.format(withdrawals.planned)}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-sm text-gray-600 dark:text-gray-400">Ejecutado</span>
              <span className="tabular-nums text-sm text-gray-700 dark:text-gray-300">{COP.format(withdrawals.executed)}</span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-3 bg-gray-50 dark:bg-gray-700/50">
              <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Pendiente</span>
              <span className="tabular-nums text-sm font-semibold text-gray-900 dark:text-white">{COP.format(withdrawals.pending)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Total por tarjeta */}
      {monthlySummary && monthlySummary.cardTotals.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Total por tarjeta</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Gastos con tarjeta — planeado y ejecutado</p>
          </div>
          <div className="divide-y divide-gray-100 dark:divide-gray-700">
            {monthlySummary.cardTotals.map((card) => (
              <div key={card.creditCardId} className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-sm text-gray-600 dark:text-gray-400">{card.name}</span>
                <div className="flex items-center gap-4 text-sm">
                  <span className="tabular-nums text-gray-400 dark:text-gray-500" title="Planeado">{COP.format(card.planned)}</span>
                  <span className="tabular-nums text-gray-700 dark:text-gray-300" title="Ejecutado">{COP.format(card.executed)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <BudgetExpensesTable
        budget={budget}
        editingExpenseId={editingExpenseId}
        onEditingChange={setEditingExpenseId}
      />

      <BudgetIncomesSection period={budget} incomes={budget.incomes ?? []} totalIncome={totalIncome} />

      {editModalOpen && (
        <Modal title="Editar presupuesto" onClose={closeEditModal}>
          <div className="space-y-4">
            {editError && (
              <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300">
                {editError}
              </div>
            )}
            <BudgetForm
              initial={budget}
              onSubmit={handleUpdateBudget}
              onCancel={closeEditModal}
              loading={isUpdating}
            />
          </div>
        </Modal>
      )}

      {duplicateModalOpen && !duplicateSuccess && (
        <Modal title="Duplicar presupuesto" onClose={() => { setDuplicateModalOpen(false); setDuplicateError(null); }}>
          <div className="space-y-4">
            {duplicateError && (
              <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300">
                {duplicateError}
              </div>
            )}
            <DuplicateBudgetForm
              origin={budget}
              onSubmit={handleDuplicate}
              onCancel={() => { setDuplicateModalOpen(false); setDuplicateError(null); }}
              loading={isDuplicating}
            />
          </div>
        </Modal>
      )}

      {duplicateSuccess && (
        <Modal title="Presupuesto duplicado" onClose={() => setDuplicateSuccess(null)}>
          <div className="space-y-4">
            <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded">
              <p className="text-sm font-medium text-green-700 dark:text-green-300">¡Duplicación completada!</p>
              <div className="text-xs text-green-600 dark:text-green-400 mt-2 space-y-1">
                <p>✓ {duplicateSuccess.plannedExpensesCopied} gasto{duplicateSuccess.plannedExpensesCopied !== 1 ? 's' : ''} planeado{duplicateSuccess.plannedExpensesCopied !== 1 ? 's' : ''} copiado{duplicateSuccess.plannedExpensesCopied !== 1 ? 's' : ''}</p>
                <p>✓ {duplicateSuccess.incomesCopied} ingreso{duplicateSuccess.incomesCopied !== 1 ? 's' : ''} recreado{duplicateSuccess.incomesCopied !== 1 ? 's' : ''}</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-gray-100 dark:border-gray-700">
              <button
                onClick={() => {
                  const targetId = duplicateSuccess.budget.id;
                  setDuplicateSuccess(null);
                  navigate(`/finances/budgets/${targetId}`);
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-700 transition-colors"
              >
                Ver presupuesto
              </button>
              <button
                onClick={() => setDuplicateSuccess(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// spec-038: botón anterior/siguiente. Deshabilitado en los extremos (sin
// vecino) y mientras hay una fila en edición, para no perder el borrador.
function NeighborButton({
  direction,
  neighbor,
  disabled,
  onGo,
}: {
  direction: 'previous' | 'next';
  neighbor: BudgetNeighbor | null | undefined;
  disabled: boolean;
  onGo: (id: string) => void;
}) {
  const isPrevious = direction === 'previous';
  const label = neighbor
    ? `${isPrevious ? 'Presupuesto anterior' : 'Presupuesto siguiente'}: ${MONTHS[neighbor.month - 1]} ${neighbor.year}`
    : isPrevious
      ? 'No hay presupuesto anterior'
      : 'No hay presupuesto siguiente';
  return (
    <button
      type="button"
      onClick={() => neighbor && onGo(neighbor.id)}
      disabled={!neighbor || disabled}
      aria-label={label}
      title={label}
      className="p-1 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-white disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d={isPrevious ? 'M15.75 19.5 8.25 12l7.5-7.5' : 'm8.25 4.5 7.5 7.5-7.5 7.5'} />
      </svg>
    </button>
  );
}
