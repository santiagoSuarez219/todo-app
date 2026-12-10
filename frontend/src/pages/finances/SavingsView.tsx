import { useState } from 'react';
import { useSavingsSummary, useUpdateSavingsFund } from '../../hooks/finances/useSavings';
import { useSavingsGoals, useCreateSavingsGoal } from '../../hooks/finances/useSavingsGoals';
import { useExpenses } from '../../hooks/finances/useExpenses';
import { SavingsGoalCard } from '../../components/finances/SavingsGoalCard';
import { SavingsGoalForm } from '../../components/finances/SavingsGoalForm';
import { SavingsFundForm } from '../../components/finances/SavingsFundForm';
import { SavingsMovementBadge } from '../../components/finances/SavingsMovementBadge';
import Modal from '../../components/Modal';
import EmptyState from '../../components/EmptyState';
import { EXECUTION_STATUS_LABELS, MONTHS, formatDate, formatMoney } from '../../lib/savings';
import type { CreateSavingsGoalDto, SavingsGoal, UpdateSavingsFundDto } from '../../types';

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

interface StatProps {
  label: string;
  value: number;
  hint?: string;
  tone?: 'default' | 'danger';
}

function StatCard({ label, value, hint, tone = 'default' }: StatProps) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
      <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</p>
      <p
        className={`text-xl font-semibold tabular-nums mt-1 ${
          tone === 'danger' || value < 0
            ? 'text-red-600 dark:text-red-400'
            : 'text-gray-900 dark:text-white'
        }`}
      >
        {formatMoney(value)}
      </p>
      {hint && <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{hint}</p>}
    </div>
  );
}

function CollapsibleGoals({ title, goals }: { title: string; goals: SavingsGoal[] }) {
  const [open, setOpen] = useState(false);
  if (goals.length === 0) return null;
  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors"
      >
        <svg
          className={`w-4 h-4 transition-transform ${open ? 'rotate-90' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
        </svg>
        {title} ({goals.length})
      </button>
      {open && (
        <div className="flex flex-col gap-3 mt-3">
          {goals.map((g) => (
            <SavingsGoalCard key={g.id} goal={g} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function SavingsView() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const { data: summary, isLoading: loadingSummary, isError: summaryError } = useSavingsSummary();
  const { data: goals = [], isLoading: loadingGoals, isError: goalsError } = useSavingsGoals();
  // Movimientos de ahorro del mes; los del fondo son los que no tienen meta.
  const { data: savingsExpenses = [] } = useExpenses({ limit: 100 }, year, month, undefined, { type: 'ahorro' });
  const { mutateAsync: updateFund, isPending: isUpdatingFund } = useUpdateSavingsFund();
  const { mutateAsync: createGoal, isPending: isCreatingGoal } = useCreateSavingsGoal();

  const [fundModalOpen, setFundModalOpen] = useState(false);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeGoals = goals.filter((g) => g.status === 'activa');
  const completedGoals = goals.filter((g) => g.status === 'completada');
  const cancelledGoals = goals.filter((g) => g.status === 'cancelada');
  const fundMovements = savingsExpenses.filter((e) => !e.savingsGoal);

  async function handleFundSubmit(dto: UpdateSavingsFundDto) {
    try {
      setFormError(null);
      await updateFund(dto);
      setFundModalOpen(false);
    } catch (err) {
      setFormError(errorMessage(err, 'No se pudo guardar el saldo inicial'));
    }
  }

  async function handleGoalSubmit(dto: CreateSavingsGoalDto) {
    try {
      setFormError(null);
      await createGoal(dto);
      setGoalModalOpen(false);
    } catch (err) {
      setFormError(errorMessage(err, 'No se pudo crear la meta'));
    }
  }

  function closeModals() {
    setFundModalOpen(false);
    setGoalModalOpen(false);
    setFormError(null);
  }

  const errorBanner = formError && (
    <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300 mb-4">
      {formError}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Ahorros</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Fondo general y metas de compra. El saldo cuenta solo los movimientos ejecutados.
          </p>
        </div>
        <button
          onClick={() => { setFormError(null); setGoalModalOpen(true); }}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-700 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          Nueva meta
        </button>
      </div>

      {/* Saldos */}
      {loadingSummary && <p className="text-sm text-gray-400 dark:text-gray-500">Cargando…</p>}
      {summaryError && <p className="text-sm text-red-500 dark:text-red-400">Error al cargar el resumen de ahorros.</p>}
      {summary && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Saldo total"
              value={summary.totalBalance}
              hint="Fondo general + apartado en metas"
            />
            <StatCard
              label="Fondo general"
              value={summary.fund.balance}
              hint={`Proyectado: ${formatMoney(summary.fund.projectedBalance)}`}
            />
            <StatCard
              label="Apartado en metas"
              value={summary.earmarkedBalance}
              hint={`${summary.activeGoalsCount} meta${summary.activeGoalsCount !== 1 ? 's' : ''} activa${summary.activeGoalsCount !== 1 ? 's' : ''} · proyectado ${formatMoney(summary.earmarkedProjectedBalance)}`}
            />
            <StatCard
              label="Saldo total proyectado"
              value={summary.projectedTotalBalance}
              hint="Incluye aportes y retiros planeados"
            />
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Saldo inicial del fondo</p>
              <p className="text-sm font-semibold text-gray-900 dark:text-white tabular-nums mt-0.5">
                {formatMoney(summary.fund.initialBalance)}
                <span className="font-normal text-gray-500 dark:text-gray-400">
                  {summary.fund.initialBalanceDate ? ` · al ${formatDate(summary.fund.initialBalanceDate)}` : ' · sin fecha'}
                </span>
              </p>
            </div>
            <button
              onClick={() => { setFormError(null); setFundModalOpen(true); }}
              className="px-3 py-1.5 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
            >
              Editar saldo inicial
            </button>
          </div>
        </>
      )}

      {/* Metas activas */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Metas activas</h2>
        {loadingGoals && <p className="text-sm text-gray-400 dark:text-gray-500">Cargando…</p>}
        {goalsError && <p className="text-sm text-red-500 dark:text-red-400">Error al cargar las metas.</p>}
        {!loadingGoals && !goalsError && activeGoals.length === 0 && (
          <EmptyState message="No tienes metas activas. Crea una para planear una compra grande." />
        )}
        <div className="flex flex-col gap-3">
          {activeGoals.map((g) => (
            <SavingsGoalCard key={g.id} goal={g} />
          ))}
        </div>
      </section>

      <CollapsibleGoals title="Metas completadas" goals={completedGoals} />
      <CollapsibleGoals title="Metas canceladas" goals={cancelledGoals} />

      {/* Movimientos del fondo del mes */}
      <section className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
            Movimientos del fondo — {MONTHS[month - 1]} {year}
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Aportes y retiros de ahorro de este mes que no pertenecen a ninguna meta.
          </p>
        </div>
        {fundMovements.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500 px-4 py-6 text-center">
            Sin movimientos del fondo este mes.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {fundMovements.map((e) => (
              <li key={e.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-gray-900 dark:text-white truncate">{e.description}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {e.date ? formatDate(e.date) : e.executionStatus === 'planned' ? 'Planeado, sin ejecutar' : 'Sin ejecutar'}
                    {e.executionStatus ? ` · ${EXECUTION_STATUS_LABELS[e.executionStatus]}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <SavingsMovementBadge movement={e.savingsMovement} />
                  <span className="text-sm font-semibold text-gray-700 dark:text-gray-200 tabular-nums">
                    {e.amount != null ? formatMoney(e.amount) : `Plan: ${formatMoney(e.plannedAmount)}`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {fundModalOpen && summary && (
        <Modal title="Saldo inicial del fondo" onClose={closeModals}>
          {errorBanner}
          <SavingsFundForm
            fund={summary.fund}
            onSubmit={handleFundSubmit}
            onCancel={closeModals}
            loading={isUpdatingFund}
          />
        </Modal>
      )}

      {goalModalOpen && (
        <Modal title="Nueva meta de ahorro" onClose={closeModals}>
          {errorBanner}
          <SavingsGoalForm
            mode="create"
            onSubmit={handleGoalSubmit}
            onCancel={closeModals}
            loading={isCreatingGoal}
          />
        </Modal>
      )}
    </div>
  );
}
