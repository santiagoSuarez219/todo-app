import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  useSavingsGoal,
  useUpdateSavingsGoal,
  useDeleteSavingsGoal,
  useCancelSavingsGoal,
  usePurchaseSavingsGoal,
} from '../../hooks/finances/useSavingsGoals';
import { SavingsGoalForm } from '../../components/finances/SavingsGoalForm';
import { SavingsGoalPurchaseForm } from '../../components/finances/SavingsGoalPurchaseForm';
import { SavingsMovementBadge } from '../../components/finances/SavingsMovementBadge';
import Modal from '../../components/Modal';
import ConfirmDialog from '../../components/ConfirmDialog';
import {
  EXECUTION_STATUS_LABELS,
  GOAL_STATUS_COLORS,
  GOAL_STATUS_LABELS,
  MONTHS,
  MONTHS_SHORT,
  formatDate,
  formatMoney,
} from '../../lib/savings';
import type { PurchaseSavingsGoalDto, SavingsGoalMovement, UpdateSavingsGoalDto } from '../../types';

type ModalKind = 'edit' | 'purchase' | null;

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
      <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</p>
      <p className="text-lg font-semibold text-gray-900 dark:text-white tabular-nums mt-1">{value}</p>
      {hint && <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{hint}</p>}
    </div>
  );
}

function BudgetCell({ movement }: { movement: SavingsGoalMovement }) {
  if (!movement.budget) return <span className="text-gray-400 dark:text-gray-500">—</span>;
  return (
    <Link
      to={`/finances/budgets/${movement.budget.id}`}
      className="text-blue-700 dark:text-blue-400 hover:underline"
    >
      {MONTHS_SHORT[movement.budget.month - 1]} {movement.budget.year}
    </Link>
  );
}

function ExecutionBadge({ movement }: { movement: SavingsGoalMovement }) {
  const executed = movement.executionStatus !== 'planned';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
        executed
          ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
          : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400'
      }`}
    >
      {EXECUTION_STATUS_LABELS[movement.executionStatus]}
    </span>
  );
}

const btnSecondary =
  'px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 transition-colors';

export default function SavingsGoalDetailView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: goal, isLoading, isError } = useSavingsGoal(id!);
  const { mutateAsync: updateGoal, isPending: isUpdating } = useUpdateSavingsGoal();
  const { mutateAsync: purchaseGoal, isPending: isPurchasing } = usePurchaseSavingsGoal();
  const { mutateAsync: cancelGoal, isPending: isCancelling } = useCancelSavingsGoal();
  const { mutateAsync: deleteGoal, isPending: isDeleting } = useDeleteSavingsGoal();

  const [modal, setModal] = useState<ModalKind>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function openModal(kind: Exclude<ModalKind, null>) {
    setFormError(null);
    setModal(kind);
  }

  function closeModal() {
    setModal(null);
    setFormError(null);
  }

  async function handleUpdate(dto: UpdateSavingsGoalDto) {
    if (Object.keys(dto).length === 0) {
      closeModal();
      return;
    }
    try {
      setFormError(null);
      await updateGoal({ id: id!, dto });
      closeModal();
    } catch (err) {
      setFormError(errorMessage(err, 'No se pudo actualizar la meta'));
    }
  }

  async function handlePurchase(dto: PurchaseSavingsGoalDto) {
    try {
      setFormError(null);
      await purchaseGoal({ id: id!, dto });
      closeModal();
    } catch (err) {
      setFormError(errorMessage(err, 'No se pudo registrar la compra'));
    }
  }

  async function handleCancel() {
    try {
      setActionError(null);
      await cancelGoal(id!);
    } catch (err) {
      setActionError(errorMessage(err, 'No se pudo cancelar la meta'));
    } finally {
      setConfirmCancel(false);
    }
  }

  async function handleDelete() {
    try {
      setActionError(null);
      await deleteGoal(id!);
      navigate('/finances/savings');
    } catch (err) {
      setActionError(errorMessage(err, 'No se pudo eliminar la meta'));
      setConfirmDelete(false);
    }
  }

  if (isLoading) return <p className="text-sm text-gray-400 dark:text-gray-500">Cargando…</p>;
  if (isError || !goal) {
    return <p className="text-sm text-red-500 dark:text-red-400">Error al cargar la meta.</p>;
  }

  const isActive = goal.status === 'activa';
  const progress = Math.max(0, Math.min(Number(goal.progressPct), 100));
  const calendar = goal.movements
    .filter((m) => m.savingsMovement === 'aporte' && m.installmentNumber != null)
    .sort((a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0));
  const others = goal.movements.filter((m) => !(m.savingsMovement === 'aporte' && m.installmentNumber != null));

  // Tras completar o cancelar, el saldo final de la meta pasa al fondo.
  const finalBalance = goal.balance;
  const fundNote =
    goal.status === 'completada'
      ? finalBalance > 0
        ? { label: 'Sobrante enviado al fondo', value: finalBalance }
        : finalBalance < 0
          ? { label: 'Cubierto por el fondo', value: Math.abs(finalBalance) }
          : null
      : goal.status === 'cancelada'
        ? { label: 'Saldo devuelto al fondo', value: finalBalance }
        : null;

  const errorBanner = formError && (
    <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300 mb-4">
      {formError}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <button
            onClick={() => navigate('/finances/savings')}
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 mb-2 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
            Ahorros
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{goal.name}</h1>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${GOAL_STATUS_COLORS[goal.status]}`}>
              {GOAL_STATUS_LABELS[goal.status]}
            </span>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {MONTHS[goal.startMonth - 1]} {goal.startYear} · {goal.totalMonths} mes{goal.totalMonths !== 1 ? 'es' : ''}
            {goal.purchase && (
              <>
                {' · Deseo: '}
                <Link to="/finances/purchases" className="text-blue-700 dark:text-blue-400 hover:underline">
                  {goal.purchase.description}
                </Link>
              </>
            )}
          </p>
          {goal.notes && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 whitespace-pre-line">{goal.notes}</p>
          )}
        </div>

        <div className="flex gap-2 flex-wrap">
          {isActive && (
            <>
              <button onClick={() => openModal('edit')} className={btnSecondary}>Editar</button>
              <button
                onClick={() => openModal('purchase')}
                className="px-3 py-2 text-sm font-medium rounded-lg bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-700 transition-colors"
              >
                Registrar compra
              </button>
              <button onClick={() => setConfirmCancel(true)} className={btnSecondary}>Cancelar meta</button>
            </>
          )}
          <button
            onClick={() => setConfirmDelete(true)}
            className="px-3 py-2 text-sm font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            Eliminar
          </button>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300">
          {actionError}
        </div>
      )}

      {fundNote && (
        <div className="p-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/40 text-sm text-gray-700 dark:text-gray-300">
          {fundNote.label}:{' '}
          <span className="font-semibold tabular-nums">{formatMoney(fundNote.value)}</span>
        </div>
      )}

      {/* Progreso */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-600 dark:text-gray-300 tabular-nums">
            <span className="font-semibold text-gray-900 dark:text-white">{formatMoney(goal.balance)}</span>
            {' de '}
            {formatMoney(goal.targetAmount)}
          </span>
          <span className="font-semibold text-gray-900 dark:text-white tabular-nums">{Math.round(progress)}%</span>
        </div>
        <div
          className="h-2 w-full bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden"
          role="progressbar"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Avance de la meta"
        >
          <div
            className={`h-full rounded-full transition-all ${goal.status === 'completada' ? 'bg-green-500' : 'bg-blue-500'}`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Aportes ejecutados: {goal.contributionsExecuted} / {goal.contributionsTotal}
          {isActive && goal.nextContribution && (
            <>
              {' · Próximo: '}
              {MONTHS_SHORT[goal.nextContribution.month - 1]} {goal.nextContribution.year} ({formatMoney(goal.nextContribution.plannedAmount)})
            </>
          )}
          {isActive && goal.isFullyFunded && ' · Objetivo cubierto: puedes registrar la compra'}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Aportado" value={formatMoney(goal.contributedAmount)} />
        <Stat label="Retirado" value={formatMoney(goal.withdrawnAmount)} />
        <Stat label="Saldo" value={formatMoney(goal.balance)} />
        <Stat label="Saldo proyectado" value={formatMoney(goal.projectedBalance)} hint="Incluye lo planeado" />
      </div>

      {/* Calendario de aportes */}
      <section className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Calendario de aportes</h2>
        </div>
        {calendar.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500 px-4 py-6 text-center">
            Esta meta no tiene aportes programados.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-700/50 text-xs text-gray-500 dark:text-gray-400">
                  <th scope="col" className="text-left px-4 py-2 font-medium">#</th>
                  <th scope="col" className="text-left px-4 py-2 font-medium">Mes</th>
                  <th scope="col" className="text-right px-4 py-2 font-medium">Planeado</th>
                  <th scope="col" className="text-right px-4 py-2 font-medium">Real</th>
                  <th scope="col" className="text-left px-4 py-2 font-medium">Fecha</th>
                  <th scope="col" className="text-left px-4 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {calendar.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400 tabular-nums">{m.installmentNumber}</td>
                    <td className="px-4 py-3"><BudgetCell movement={m} /></td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                      {m.plannedAmount != null ? formatMoney(m.plannedAmount) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                      {m.amount != null ? formatMoney(m.amount) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400">{formatDate(m.date)}</td>
                    <td className="px-4 py-3"><ExecutionBadge movement={m} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Otros movimientos (retiros y aportes sueltos) */}
      {others.length > 0 && (
        <section className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Otros movimientos</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Retiros y aportes extra vinculados a la meta</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-700/50 text-xs text-gray-500 dark:text-gray-400">
                  <th scope="col" className="text-left px-4 py-2 font-medium">Descripción</th>
                  <th scope="col" className="text-left px-4 py-2 font-medium">Movimiento</th>
                  <th scope="col" className="text-left px-4 py-2 font-medium">Presupuesto</th>
                  <th scope="col" className="text-right px-4 py-2 font-medium">Planeado</th>
                  <th scope="col" className="text-right px-4 py-2 font-medium">Real</th>
                  <th scope="col" className="text-left px-4 py-2 font-medium">Fecha</th>
                  <th scope="col" className="text-left px-4 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {others.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 text-gray-900 dark:text-white">{m.description}</td>
                    <td className="px-4 py-3"><SavingsMovementBadge movement={m.savingsMovement} /></td>
                    <td className="px-4 py-3"><BudgetCell movement={m} /></td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                      {m.plannedAmount != null ? formatMoney(m.plannedAmount) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                      {m.amount != null ? formatMoney(m.amount) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-500 dark:text-gray-400">{formatDate(m.date)}</td>
                    <td className="px-4 py-3"><ExecutionBadge movement={m} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {modal === 'edit' && (
        <Modal title="Editar meta" onClose={closeModal}>
          {errorBanner}
          <SavingsGoalForm
            mode="edit"
            initial={goal}
            onSubmit={handleUpdate}
            onCancel={closeModal}
            loading={isUpdating}
          />
        </Modal>
      )}

      {modal === 'purchase' && (
        <Modal title="Registrar compra" onClose={closeModal}>
          {errorBanner}
          <SavingsGoalPurchaseForm
            goal={goal}
            onSubmit={handlePurchase}
            onCancel={closeModal}
            loading={isPurchasing}
          />
        </Modal>
      )}

      <ConfirmDialog
        open={confirmCancel}
        title="Cancelar meta"
        message={`¿Cancelar "${goal.name}"? Se eliminan los aportes sin ejecutar del mes en curso en adelante y el saldo ejecutado (${formatMoney(goal.balance)}) vuelve al fondo general. El deseo vinculado no cambia.`}
        confirmLabel="Cancelar meta"
        onConfirm={handleCancel}
        onCancel={() => setConfirmCancel(false)}
        loading={isCancelling}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Eliminar meta"
        message={`¿Eliminar "${goal.name}"? Los aportes futuros se borran de los presupuestos; los aportes del mes en curso y anteriores y los retiros vinculados quedan sin meta y su saldo pasa al fondo general. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
        loading={isDeleting}
      />
    </div>
  );
}
