import { Fragment, useEffect, useRef, useState } from 'react';
import {
  useCreateExpense,
  useDeleteExpense,
  useDuplicateExpense,
  useUpdateExpense,
} from '../../../hooks/finances/useExpenses';
import { useCreditCards } from '../../../hooks/finances/useCreditCards';
import ExpenseForm from '../../../components/finances/ExpenseForm';
import PlannedExpenseForm from '../../../components/finances/PlannedExpenseForm';
import DuplicateExpenseForm from '../../../components/finances/DuplicateExpenseForm';
import { SavingsMovementBadge } from '../../../components/finances/SavingsMovementBadge';
import Modal from '../../../components/Modal';
import ConfirmDialog from '../../../components/ConfirmDialog';
import { VehicleChip } from '../../../components/vehicles/VehicleChip';
import { VehicleSelect } from '../../../components/vehicles/VehicleSelect';
import { SearchBar } from '../../../components/SearchBar';
import { isMaterializedContribution } from '../../../lib/savings';
import { MONTHS, todayDateOnly } from '../../../lib/budgetPeriod';
import { COP, TYPE_COLORS, TYPE_LABELS } from './expenseDisplay';
import { ExpenseType } from '../../../types';
import type {
  Budget,
  CreateExpenseDto,
  DuplicateExpenseDto,
  Expense,
  SavingsMovement,
  UpdateExpenseDto,
} from '../../../types';

interface EditState {
  description: string;
  plannedAmount: string;
  amount: string;
  date: string;
  paymentDate: string;
  type: ExpenseType;
  creditCardId: string;
  savingsMovement: SavingsMovement;
  vehicleId: string;
}

const EMPTY_EDIT_STATE: EditState = { description: '', plannedAmount: '', amount: '', date: '', paymentDate: '', type: ExpenseType.BASICO, creditCardId: '', savingsMovement: 'aporte', vehicleId: '' };

/** Por qué no se puede guardar la fila en edición; `null` si se puede. */
function editBlockReason({ description, plannedAmount, amount, date }: EditState): string | null {
  if (!description.trim()) return 'La descripción es requerida.';
  if (!!amount !== !!date) return 'El monto real y la fecha de ejecución van juntos: completa o vacía ambos.';
  if (!plannedAmount && !amount) return 'El gasto necesita un monto planeado, o un monto real con su fecha.';
  return null;
}

// Duración del resaltado de la fila recién guardada (spec-038, D5).
const HIGHLIGHT_MS = 1500;

type StatusFilter = 'all' | 'planned' | 'executed';

const selectCls =
  'text-xs bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500';

interface Props {
  budget: Budget;
  /** Fila en edición: vive en la página, que bloquea la navegación entre meses. */
  editingExpenseId: string | null;
  onEditingChange: (id: string | null) => void;
}

export function BudgetExpensesTable({ budget, editingExpenseId, onEditingChange }: Props) {
  const { data: creditCards = [] } = useCreditCards();
  const { mutateAsync: createExpense, isPending: isAddingExpense } = useCreateExpense();
  const { mutateAsync: updateExpense, isPending: isUpdatingExpense } = useUpdateExpense();
  const { mutate: deleteExpense, isPending: isDeletingExpense } = useDeleteExpense();
  const { mutateAsync: duplicateExpense, isPending: isDuplicatingExpense } = useDuplicateExpense();

  const [editState, setEditState] = useState<EditState>(EMPTY_EDIT_STATE);
  const [editError, setEditError] = useState<string | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [toDuplicate, setToDuplicate] = useState<Expense | null>(null);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [duplicateSuccess, setDuplicateSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  function highlightRow(expenseId: string) {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    setHighlightedId(expenseId);
    highlightTimer.current = setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
  }

  function startEditing(expense: Expense) {
    setEditError(null);
    onEditingChange(expense.id);
    setEditState({
      description: expense.description,
      plannedAmount: expense.plannedAmount != null ? String(expense.plannedAmount) : '',
      amount: expense.amount != null ? String(expense.amount) : '',
      date: expense.date ?? '',
      paymentDate: expense.paymentDate ?? '',
      type: expense.type,
      creditCardId: expense.creditCard?.id ?? '',
      savingsMovement: expense.savingsMovement ?? 'aporte',
      vehicleId: expense.vehicle?.id ?? '',
    });
  }

  // Prellenar amount/date con hoy — "Registrar ejecución" de un planeado,
  // sin abandonar la fila de edición.
  function startRegisteringExecution(expense: Expense) {
    setEditError(null);
    onEditingChange(expense.id);
    setEditState({
      description: expense.description,
      plannedAmount: expense.plannedAmount != null ? String(expense.plannedAmount) : '',
      amount: expense.plannedAmount != null ? String(expense.plannedAmount) : '',
      date: todayDateOnly(),
      paymentDate: expense.paymentDate ?? '',
      type: expense.type,
      creditCardId: expense.creditCard?.id ?? '',
      savingsMovement: expense.savingsMovement ?? 'aporte',
      vehicleId: expense.vehicle?.id ?? '',
    });
  }

  function cancelEditing() {
    setEditError(null);
    onEditingChange(null);
  }

  async function saveEditing(expense: Expense) {
    const dto: UpdateExpenseDto = {};
    if (editState.description !== expense.description) dto.description = editState.description;
    // spec-040: vaciar un campo envía `null` explícito.
    const newPlanned = editState.plannedAmount ? Number(editState.plannedAmount) : null;
    if (newPlanned !== (expense.plannedAmount ?? null)) dto.plannedAmount = newPlanned;
    const newAmount = editState.amount ? Number(editState.amount) : null;
    if (newAmount !== (expense.amount ?? null)) dto.amount = newAmount;
    const newDate = editState.date || null;
    if (newDate !== (expense.date ?? null)) dto.date = newDate;
    // spec-038: vaciar el campo envía `null` explícito (borra la fecha de pago).
    const newPaymentDate = editState.paymentDate || null;
    if (newPaymentDate !== (expense.paymentDate ?? null)) dto.paymentDate = newPaymentDate;
    if (editState.type !== expense.type) dto.type = editState.type;
    // spec-039: el movimiento solo aplica con tipo ahorro; si el tipo cambia a
    // ahorro se envía el elegido (el backend usaría aporte por defecto).
    if (
      editState.type === 'ahorro' &&
      (editState.type !== expense.type || editState.savingsMovement !== (expense.savingsMovement ?? 'aporte'))
    ) {
      dto.savingsMovement = editState.savingsMovement;
    }

    if ((editState.creditCardId || null) !== (expense.creditCard?.id ?? null)) {
      dto.creditCardId = editState.creditCardId || null;
    }

    // spec-041: un aporte de ahorro no lleva vehículo. El backend rechaza el
    // cambio en gastos generados por tanqueos, mantenimientos o peajes.
    const isContribution = editState.type === 'ahorro' && editState.savingsMovement === 'aporte';
    const newVehicleId = isContribution ? null : editState.vehicleId || null;
    if (newVehicleId !== (expense.vehicle?.id ?? null)) dto.vehicleId = newVehicleId;

    try {
      setEditError(null);
      if (Object.keys(dto).length > 0) {
        await updateExpense({ id: expense.id, dto });
        highlightRow(expense.id);
      }
      onEditingChange(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Error al guardar el gasto');
    }
  }

  async function handleAddPlannedExpense(dto: CreateExpenseDto) {
    await createExpense(dto);
  }

  async function handleRegister(dto: CreateExpenseDto) {
    try {
      setRegisterError(null);
      await createExpense(dto);
      setRegisterOpen(false);
    } catch (error) {
      setRegisterError(error instanceof Error ? error.message : 'Error al registrar el gasto');
    }
  }

  function openDuplicate(expense: Expense) {
    setToDuplicate(expense);
    setDuplicateError(null);
    setDuplicateSuccess(null);
  }

  function closeDuplicate() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setToDuplicate(null);
  }

  async function handleDuplicate(dto: DuplicateExpenseDto) {
    if (!toDuplicate) return;
    try {
      setDuplicateError(null);
      await duplicateExpense({ id: toDuplicate.id, dto });
      setDuplicateSuccess(`Gasto duplicado a ${MONTHS[dto.month - 1]} ${dto.year}`);
      closeTimer.current = setTimeout(closeDuplicate, 2000);
    } catch (error) {
      setDuplicateError(error instanceof Error ? error.message : 'Error al duplicar el gasto');
    }
  }

  const expenses = budget.expenses ?? [];
  const term = search.trim().toLocaleLowerCase('es');
  const visibleExpenses = expenses.filter(
    (expense) =>
      // La fila en edición no desaparece aunque deje de cumplir el filtro.
      expense.id === editingExpenseId ||
      ((statusFilter === 'all' || (statusFilter === 'executed') === (expense.amount != null)) &&
        expense.description.toLocaleLowerCase('es').includes(term)),
  );
  const isFiltering = statusFilter !== 'all' || term !== '';

  return (
    <>
      {/* Gastos del presupuesto */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Gastos del presupuesto</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {isFiltering ? `${visibleExpenses.length} de ` : ''}{expenses.length} gasto{expenses.length !== 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={() => { setRegisterError(null); setRegisterOpen(true); }}
              className="px-3 py-2 text-sm font-medium rounded-lg bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-700 transition-colors"
            >
              Registrar gasto
            </button>
          </div>
        </div>

        {expenses.length > 0 && (
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex items-center gap-3 flex-wrap">
            <div className="flex-1 min-w-48">
              <SearchBar value={search} onChange={setSearch} placeholder="Buscar por descripción..." onClear={() => setSearch('')} />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filtrar por estado de ejecución"
              className="border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 transition-colors"
            >
              <option value="all">Todos</option>
              <option value="planned">Solo planeados</option>
              <option value="executed">Solo ejecutados</option>
            </select>
          </div>
        )}

        {editError && (
          <p role="alert" className="px-4 py-2 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20">{editError}</p>
        )}

        {expenses.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500 px-4 py-6 text-center">
            No hay gastos. Registra uno ya pagado o agrega uno planeado abajo.
          </p>
        ) : visibleExpenses.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500 px-4 py-6 text-center">Ningún gasto coincide con la búsqueda o el filtro.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-700/50 text-xs text-gray-500 dark:text-gray-400">
                  <th className="text-left px-4 py-2 font-medium">Descripción</th>
                  <th className="text-left px-4 py-2 font-medium">Tipo</th>
                  <th className="text-right px-4 py-2 font-medium">Planeado</th>
                  <th className="text-right px-4 py-2 font-medium">Real</th>
                  <th className="text-left px-4 py-2 font-medium">Fecha de pago</th>
                  <th className="text-left px-4 py-2 font-medium">Fecha ejecución</th>
                  <th className="px-4 py-2 w-32" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {visibleExpenses.map((expense) => {
                  const isEditing = editingExpenseId === expense.id;
                  const isSaving = isUpdatingExpense && isEditing;

                  if (isEditing) {
                    const invalidReason = editBlockReason(editState);
                    return (
                      <Fragment key={expense.id}>
                      <tr className="bg-blue-50 dark:bg-blue-900/10">
                        <td className="px-4 py-2">
                          <input
                            type="text"
                            value={editState.description}
                            onChange={(e) => setEditState((s) => ({ ...s, description: e.target.value }))}
                            className="w-full text-sm bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                            disabled={isSaving}
                            autoFocus
                          />
                          <select
                            value={editState.creditCardId}
                            aria-label="Tarjeta"
                            onChange={(e) => setEditState((s) => ({ ...s, creditCardId: e.target.value }))}
                            className={`${selectCls} w-full mt-1`}
                            disabled={isSaving}
                          >
                            <option value="">Sin tarjeta</option>
                            {creditCards.map((card) => (
                              <option key={card.id} value={card.id}>{card.name}</option>
                            ))}
                          </select>
                          {!(editState.type === ExpenseType.AHORRO && editState.savingsMovement === 'aporte') && (
                            <VehicleSelect
                              current={expense.vehicle}
                              value={editState.vehicleId}
                              onChange={(e) => setEditState((s) => ({ ...s, vehicleId: e.target.value }))}
                              className={`${selectCls} w-full mt-1`}
                              disabled={isSaving || expense.generatedByVehicle}
                            />
                          )}
                          {expense.generatedByVehicle && (
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                              Lo creó un registro del vehículo: no se puede cambiar de vehículo.
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          {(() => {
                            // spec-039 (T3): aporte materializado de una meta → tipo y movimiento bloqueados.
                            const locked = isMaterializedContribution(expense);
                            const lockedTitle = 'Aporte de una meta: no se puede cambiar';
                            return (
                              <div className="flex flex-col gap-1">
                                <select
                                  value={editState.type}
                                  aria-label="Tipo"
                                  onChange={(e) => setEditState((s) => ({ ...s, type: e.target.value as ExpenseType }))}
                                  className="text-xs bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                                  disabled={isSaving || locked}
                                  title={locked ? lockedTitle : undefined}
                                >
                                  {Object.values(ExpenseType).map((t) => (
                                    <option key={t} value={t}>{TYPE_LABELS[t]}</option>
                                  ))}
                                </select>
                                {editState.type === ExpenseType.AHORRO && (
                                  <select
                                    value={editState.savingsMovement}
                                    aria-label="Movimiento de ahorro"
                                    onChange={(e) => setEditState((s) => ({ ...s, savingsMovement: e.target.value as SavingsMovement }))}
                                    className="text-xs bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                                    disabled={isSaving || locked}
                                    title={locked ? lockedTitle : undefined}
                                  >
                                    <option value="aporte">Aporte ↑</option>
                                    <option value="retiro">Retiro ↓</option>
                                  </select>
                                )}
                                {locked && (
                                  <span className="text-[10px] text-gray-400 dark:text-gray-500">
                                    Meta: {expense.savingsGoal?.name}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            value={editState.plannedAmount}
                            onChange={(e) => setEditState((s) => ({ ...s, plannedAmount: e.target.value }))}
                            className="w-24 text-sm bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-right text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                            disabled={isSaving}
                            min={0}
                            placeholder="—"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            value={editState.amount}
                            onChange={(e) => setEditState((s) => ({ ...s, amount: e.target.value }))}
                            className="w-24 text-sm bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-right text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                            disabled={isSaving}
                            min={0}
                            placeholder="—"
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="date"
                            value={editState.paymentDate}
                            onChange={(e) => setEditState((s) => ({ ...s, paymentDate: e.target.value }))}
                            aria-label="Fecha de pago"
                            className="text-sm bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                            disabled={isSaving}
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="date"
                            value={editState.date}
                            aria-label="Fecha de ejecución"
                            onChange={(e) => setEditState((s) => ({ ...s, date: e.target.value }))}
                            className="text-sm bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded px-2 py-1 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                            disabled={isSaving}
                          />
                        </td>
                        <td />
                      </tr>
                      {/* Fija a la izquierda: visible aunque la tabla tenga scroll, sin tapar campos. */}
                      <tr className="bg-blue-50 dark:bg-blue-900/10">
                        <td colSpan={7} className="px-4 pb-2">
                          <div className="sticky left-4 flex w-fit items-center gap-1">
                            <button
                              onClick={() => saveEditing(expense)}
                              disabled={isSaving || invalidReason != null}
                              aria-describedby={invalidReason ? `edit-reason-${expense.id}` : undefined}
                              className="p-1.5 rounded text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-40 transition-colors"
                              title="Guardar"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                              </svg>
                            </button>
                            <button
                              onClick={cancelEditing}
                              disabled={isSaving}
                              className="p-1.5 rounded text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 transition-colors"
                              title="Cancelar"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                              </svg>
                            </button>
                            {invalidReason && (
                              <p id={`edit-reason-${expense.id}`} role="status" className="ml-2 text-xs text-yellow-700 dark:text-yellow-400">
                                {invalidReason}
                              </p>
                            )}
                          </div>
                        </td>
                      </tr>
                      </Fragment>
                    );
                  }

                  const isPlannedOnly = expense.executionStatus === 'planned';

                  return (
                    <tr
                      key={expense.id}
                      className={`transition-colors duration-500 group ${
                        highlightedId === expense.id
                          ? 'bg-green-100 dark:bg-green-900/30'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'
                      }`}
                    >
                      <td className="px-4 py-3 text-gray-900 dark:text-white">
                        <div className="flex items-center gap-2">
                          <span>{expense.description}</span>
                          {expense.debt && (
                            <span
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400"
                              title="Cuota generada automáticamente por una deuda — editable, pero se desincroniza del valor de la deuda hasta la próxima regeneración"
                            >
                              Deuda
                            </span>
                          )}
                          {expense.creditCard && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                              {expense.creditCard.name}
                            </span>
                          )}
                          {expense.vehicle && <VehicleChip name={expense.vehicle.name} />}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${TYPE_COLORS[expense.type]}`}>
                            {TYPE_LABELS[expense.type]}
                          </span>
                          {expense.type === ExpenseType.AHORRO && (
                            <SavingsMovementBadge movement={expense.savingsMovement} />
                          )}
                        </div>
                        {expense.savingsGoal && (
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                            Meta: {expense.savingsGoal.name}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                        {expense.plannedAmount != null ? COP.format(expense.plannedAmount) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                        {expense.amount != null ? COP.format(expense.amount) : '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                        {expense.paymentDate ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-500 dark:text-gray-400">
                        {expense.date ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          {isPlannedOnly && (
                            <button
                              onClick={() => startRegisteringExecution(expense)}
                              disabled={!!editingExpenseId}
                              className="text-gray-400 dark:text-gray-500 hover:text-green-600 dark:hover:text-green-400 p-1 rounded hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-30 transition-colors"
                              title="Registrar ejecución"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                              </svg>
                            </button>
                          )}
                          <button
                            onClick={() => startEditing(expense)}
                            disabled={!!editingExpenseId}
                            className="text-gray-400 dark:text-gray-500 hover:text-blue-600 dark:hover:text-blue-400 p-1 rounded hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-30 transition-colors"
                            title="Editar gasto"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487z" />
                            </svg>
                          </button>
                          <button
                            onClick={() => openDuplicate(expense)}
                            disabled={!!editingExpenseId}
                            className="text-gray-400 dark:text-gray-500 hover:text-blue-600 dark:hover:text-blue-400 p-1 rounded hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-30 transition-colors"
                            title="Duplicar gasto"
                            aria-label="Duplicar gasto"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2m-6 12h8a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2z" />
                            </svg>
                          </button>
                          <button
                            onClick={() => setExpenseToDelete(expense)}
                            disabled={!!editingExpenseId}
                            className="text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-30 transition-colors"
                            title="Eliminar gasto"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 dark:bg-gray-700/50 font-semibold">
                  <td className="px-4 py-3 text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400" colSpan={2}>Total del mes</td>
                  <td className="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{COP.format(budget.plannedTotal ?? 0)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-gray-900 dark:text-white">{COP.format(budget.executedTotal ?? 0)}</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        <div className="px-4 py-4 border-t border-gray-100 dark:border-gray-700">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-3">Agregar gasto planeado</p>
          <PlannedExpenseForm budgetId={budget.id} onSubmit={handleAddPlannedExpense} loading={isAddingExpense} />
        </div>
      </div>

      {registerOpen && (
        <Modal title="Registrar gasto" onClose={() => setRegisterOpen(false)}>
          <div className="space-y-4">
            {registerError && (
              <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300">
                {registerError}
              </div>
            )}
            <ExpenseForm
              budgetId={budget.id}
              period={budget}
              onSubmit={handleRegister}
              onCancel={() => setRegisterOpen(false)}
              loading={isAddingExpense}
            />
          </div>
        </Modal>
      )}

      {toDuplicate && (
        <Modal title="Duplicar gasto" onClose={closeDuplicate}>
          <div className="space-y-4">
            {duplicateSuccess && (
              <div role="status" className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded text-sm text-green-700 dark:text-green-300">
                ✓ {duplicateSuccess}
              </div>
            )}
            {duplicateError && (
              <div role="alert" className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded text-sm text-red-700 dark:text-red-300">
                {duplicateError}
              </div>
            )}
            <DuplicateExpenseForm
              origin={toDuplicate}
              onSubmit={handleDuplicate}
              onCancel={closeDuplicate}
              // Tras el éxito el botón queda inactivo para no duplicar dos veces.
              loading={isDuplicatingExpense || !!duplicateSuccess}
            />
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={!!expenseToDelete}
        title="Eliminar gasto"
        message={`¿Eliminar "${expenseToDelete?.description}"? Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar"
        onConfirm={() =>
          deleteExpense(expenseToDelete!.id, { onSuccess: () => setExpenseToDelete(null) })
        }
        onCancel={() => setExpenseToDelete(null)}
        loading={isDeletingExpense}
      />
    </>
  );
}
