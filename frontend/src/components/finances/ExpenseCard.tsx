import type { CreditCard, Expense, ExpenseType, SavingsMovement } from '../../types';
import { ExpenseType as ExpenseTypeEnum } from '../../types';
import { SavingsMovementBadge } from './SavingsMovementBadge';
import { isMaterializedContribution } from '../../lib/savings';

const TYPE_LABELS: Record<ExpenseType, string> = {
  basico: 'Básico',
  lujo: 'Lujo',
  ahorro: 'Ahorro',
  pago_deuda: 'Pago de deuda',
  trabajo: 'Trabajo',
};

const TYPE_COLORS: Record<ExpenseType, string> = {
  basico: 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300',
  lujo: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300',
  ahorro: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
  pago_deuda: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300',
  trabajo: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300',
};

const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 });

function fmt(dateStr: string | null) {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function EditIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
    </svg>
  );
}

function DuplicateIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2m-6 12h8a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2z" />
    </svg>
  );
}

// spec-035: un gasto vive en tres estados posibles según qué campos tiene
// seteados — ver "Semántica derivada" del spec.
function statusBadge(expense: Expense) {
  if (expense.executionStatus === 'planned') {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400">
        Planeado
      </span>
    );
  }
  if (expense.executionStatus === 'executed' && !expense.plannedAmount) {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400">
        Sin presupuesto
      </span>
    );
  }
  return null;
}

interface EditState {
  description: string;
  plannedAmount: string;
  amount: string;
  date: string;
  type: ExpenseType;
  creditCardId: string;
  /** spec-039: solo aplica con type 'ahorro'. */
  savingsMovement: SavingsMovement;
}

interface Props {
  expense: Expense;
  isEditing: boolean;
  editDisabled: boolean;
  creditCards: CreditCard[];
  editState: EditState;
  onEditStateChange: (patch: Partial<EditState>) => void;
  onStartEdit: (expense: Expense) => void;
  onSaveEdit: (expense: Expense) => void;
  onCancelEdit: () => void;
  onDelete: (expense: Expense) => void;
  onDuplicate: (expense: Expense) => void;
  isSaving: boolean;
}

const inputCls =
  'w-full border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 transition-colors';

export default function ExpenseCard({
  expense,
  isEditing,
  editDisabled,
  creditCards,
  editState,
  onEditStateChange,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onDuplicate,
  isSaving,
}: Props) {
  // spec-039 (T3): en un aporte materializado de una meta no se puede cambiar
  // el tipo ni el movimiento.
  const locked = isMaterializedContribution(expense);

  if (isEditing) {
    // Ejecutado si amount+date tienen valor; planeado en caso contrario.
    // Registrar la ejecución de un planeado es simplemente llenar esos dos
    // campos y guardar.
    const canSave =
      editState.description.trim() &&
      (Number(editState.plannedAmount) > 0 ||
        (Number(editState.amount) > 0 && !!editState.date)) &&
      (!editState.amount || (Number(editState.amount) > 0 && !!editState.date)) &&
      (!editState.date || Number(editState.amount) > 0);

    return (
      <div className="bg-blue-50 dark:bg-blue-900/10 rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-3">
        <div>
          <input
            type="text"
            value={editState.description}
            onChange={(e) => onEditStateChange({ description: e.target.value })}
            className={inputCls}
            placeholder="Descripción"
            disabled={isSaving}
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div>
            <label className="block text-[10px] text-gray-400 dark:text-gray-500 mb-0.5">Planeado</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={editState.plannedAmount}
              onChange={(e) => onEditStateChange({ plannedAmount: e.target.value })}
              className={inputCls}
              placeholder="—"
              disabled={isSaving}
            />
          </div>
          <div>
            <label className="block text-[10px] text-gray-400 dark:text-gray-500 mb-0.5">Real</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={editState.amount}
              onChange={(e) => onEditStateChange({ amount: e.target.value })}
              className={inputCls}
              placeholder="—"
              disabled={isSaving}
            />
          </div>
          <div>
            <label className="block text-[10px] text-gray-400 dark:text-gray-500 mb-0.5">Fecha</label>
            <input
              type="date"
              value={editState.date}
              onChange={(e) => onEditStateChange({ date: e.target.value })}
              className={inputCls}
              disabled={isSaving}
            />
          </div>
          <div>
            <label className="block text-[10px] text-gray-400 dark:text-gray-500 mb-0.5">Tipo</label>
            <select
              value={editState.type}
              onChange={(e) => onEditStateChange({ type: e.target.value as ExpenseType })}
              className={`${inputCls} disabled:opacity-50 disabled:cursor-not-allowed`}
              disabled={isSaving || locked}
              title={locked ? 'Aporte de una meta: el tipo no se puede cambiar' : undefined}
            >
              {Object.values(ExpenseTypeEnum).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          {editState.type === ExpenseTypeEnum.AHORRO && (
            <div>
              <label className="block text-[10px] text-gray-400 dark:text-gray-500 mb-0.5">Movimiento</label>
              <select
                value={editState.savingsMovement}
                onChange={(e) => onEditStateChange({ savingsMovement: e.target.value as SavingsMovement })}
                className={`${inputCls} disabled:opacity-50 disabled:cursor-not-allowed`}
                disabled={isSaving || locked}
                title={locked ? 'Aporte de una meta: el movimiento no se puede cambiar' : undefined}
              >
                <option value="aporte">Aporte ↑</option>
                <option value="retiro">Retiro ↓</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-[10px] text-gray-400 dark:text-gray-500 mb-0.5">Tarjeta</label>
            <select
              value={editState.creditCardId}
              onChange={(e) => onEditStateChange({ creditCardId: e.target.value })}
              className={inputCls}
              disabled={isSaving}
            >
              <option value="">Sin tarjeta</option>
              {creditCards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={() => onSaveEdit(expense)}
            disabled={isSaving || !canSave}
            className="p-1.5 rounded text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-40 transition-colors"
            title="Guardar"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
            </svg>
          </button>
          <button
            onClick={onCancelEdit}
            disabled={isSaving}
            className="p-1.5 rounded text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 transition-colors"
            title="Cancelar"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  const formattedDate = fmt(expense.date);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 hover:shadow-md transition-shadow">
      <div className="flex items-center gap-3 flex-1 min-w-48">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{expense.description}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {formattedDate ?? 'Sin ejecutar'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 ml-auto">
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TYPE_COLORS[expense.type]}`}>
          {TYPE_LABELS[expense.type]}
        </span>
        {expense.type === ExpenseTypeEnum.AHORRO && <SavingsMovementBadge movement={expense.savingsMovement} />}
        {expense.savingsGoal && (
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
            Meta: {expense.savingsGoal.name}
          </span>
        )}
        {statusBadge(expense)}
        {expense.creditCard && (
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">
            {expense.creditCard.name}
          </span>
        )}
        <span className="text-sm font-semibold text-red-600 dark:text-red-400 tabular-nums">
          {expense.amount != null ? COP.format(expense.amount) : `Plan: ${COP.format(expense.plannedAmount ?? 0)}`}
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onStartEdit(expense)}
            disabled={editDisabled}
            title="Editar"
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-blue-700 dark:hover:text-blue-400 px-1.5 py-1 rounded hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-30 transition-colors"
          >
            <EditIcon />
            <span>Editar</span>
          </button>
          <button
            onClick={() => onDuplicate(expense)}
            disabled={editDisabled}
            title="Duplicar"
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-green-700 dark:hover:text-green-400 px-1.5 py-1 rounded hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-30 transition-colors"
          >
            <DuplicateIcon />
            <span>Duplicar</span>
          </button>
          <button
            onClick={() => onDelete(expense)}
            disabled={editDisabled}
            title="Eliminar"
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 px-1.5 py-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-30 transition-colors"
          >
            <TrashIcon />
            <span>Eliminar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
