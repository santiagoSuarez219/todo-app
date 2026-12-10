import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ExpenseType, SavingsMovement, type CreateExpenseDto, type Expense } from '../../types';
import { useCreditCards } from '../../hooks/finances/useCreditCards';
import { useSavingsGoals } from '../../hooks/finances/useSavingsGoals';
import { VehicleSelect } from '../vehicles/VehicleSelect';
import { isMaterializedContribution } from '../../lib/savings';
import { MONTHS, defaultDateForPeriod, isOutsidePeriod, todayDateOnly, type BudgetPeriod } from '../../lib/budgetPeriod';

// spec-035: amount/date dejan de ser obligatorios — un gasto puede nacer
// solo planeado (plannedAmount, sin ejecutar). La consistencia (al menos
// uno de los dos; amount y date siempre juntos) se valida con .refine(),
// espejando las invariantes del backend (CHK_expenses_has_amount,
// CHK_expenses_amount_date_together).
const schema = z
  .object({
    description: z.string().min(1, 'La descripción es requerida').max(255),
    executed: z.boolean(),
    amount: z.coerce.number().positive('El monto debe ser mayor a 0').optional(),
    date: z.string().optional(),
    plannedAmount: z.coerce.number().positive('Debe ser mayor a 0').optional(),
    type: z.nativeEnum(ExpenseType),
    creditCardId: z.union([z.literal(''), z.string().uuid()]).optional(),
    // spec-039: solo aplican con type 'ahorro'; se limpian al cambiar de tipo.
    savingsMovement: z.nativeEnum(SavingsMovement),
    savingsGoalId: z.union([z.literal(''), z.string().uuid()]).optional(),
    // spec-041: no aplica a aportes de ahorro.
    vehicleId: z.union([z.literal(''), z.string().uuid()]).optional(),
  })
  .superRefine((values, ctx) => {
    if (values.executed) {
      if (!values.amount) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'El monto es requerido', path: ['amount'] });
      }
      if (!values.date) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'La fecha es requerida', path: ['date'] });
      }
    } else if (!values.plannedAmount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Indica el monto planeado, o marca el gasto como ya ejecutado',
        path: ['plannedAmount'],
      });
    }
  });

type FormValues = z.output<typeof schema>;

const TYPE_LABELS: Record<ExpenseType, string> = {
  basico: 'Básico',
  lujo: 'Lujo',
  ahorro: 'Ahorro',
  pago_deuda: 'Pago de deuda',
  trabajo: 'Trabajo',
};

const inputCls =
  'w-full border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 transition-colors';

const labelCls = 'block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1';

interface Props {
  initial?: Expense;
  /** spec-040 (T1): presupuesto al que se registra el gasto, mande lo que mande la fecha. */
  budgetId?: string;
  /** Mes de ese presupuesto: precarga la fecha y avisa si cae fuera. */
  period?: BudgetPeriod;
  onSubmit: (dto: CreateExpenseDto) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
}

export default function ExpenseForm({ initial, budgetId, period, onSubmit, onCancel, loading }: Props) {
  const { data: creditCards = [] } = useCreditCards();
  const { data: activeGoals = [] } = useSavingsGoals('activa');
  const [executed, setExecuted] = useState(initial ? initial.amount != null : true);
  const locked = !!initial && isMaterializedContribution(initial);

  const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<z.input<typeof schema>, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      description: initial?.description ?? '',
      executed,
      amount: initial?.amount ?? undefined,
      date: initial?.date ?? (period ? defaultDateForPeriod(period) : todayDateOnly()),
      plannedAmount: initial?.plannedAmount ?? undefined,
      type: initial?.type ?? ExpenseType.BASICO,
      creditCardId: initial?.creditCard?.id ?? '',
      savingsMovement: initial?.savingsMovement ?? SavingsMovement.APORTE,
      savingsGoalId: initial?.savingsGoal?.id ?? '',
      vehicleId: initial?.vehicle?.id ?? '',
    },
  });

  const type = useWatch({ control, name: 'type' });
  const isSavings = type === ExpenseType.AHORRO;
  const savingsMovement = useWatch({ control, name: 'savingsMovement' });
  const isContribution = isSavings && savingsMovement === SavingsMovement.APORTE;
  const date = useWatch({ control, name: 'date' });
  const typeField = register('type');

  const handleFormSubmit = async (values: FormValues) => {
    const dto: CreateExpenseDto = {
      description: values.description,
      type: values.type,
      amount: values.executed ? values.amount : undefined,
      date: values.executed ? values.date : undefined,
      plannedAmount: values.plannedAmount,
      budgetId,
      creditCardId: values.creditCardId || null,
      ...(values.type === ExpenseType.AHORRO
        ? {
            savingsMovement: values.savingsMovement,
            ...(values.savingsGoalId ? { savingsGoalId: values.savingsGoalId } : {}),
          }
        : {}),
      ...(values.vehicleId && !(values.type === ExpenseType.AHORRO && values.savingsMovement === SavingsMovement.APORTE)
        ? { vehicleId: values.vehicleId }
        : {}),
    };
    await onSubmit(dto);
  };

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
      <div>
        <label className={labelCls}>Descripción *</label>
        <input {...register('description')} className={inputCls} placeholder="Ej: Mercado, Netflix..." />
        {errors.description && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.description.message}</p>}
      </div>

      <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
        <input
          type="checkbox"
          {...register('executed')}
          onChange={(e) => setExecuted(e.target.checked)}
          className="rounded border-gray-300 dark:border-gray-600 text-blue-700 focus:ring-blue-200 dark:focus:ring-blue-800"
        />
        Ya se pagó (gasto ejecutado)
      </label>

      {executed ? (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Monto (COP) *</label>
            <input type="number" step="0.01" min="0" {...register('amount')} className={inputCls} placeholder="0" />
            {errors.amount && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.amount.message}</p>}
          </div>
          <div>
            <label className={labelCls}>Fecha *</label>
            <input type="date" {...register('date')} className={inputCls} />
            {errors.date && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.date.message}</p>}
          </div>
        </div>
      ) : (
        <div>
          <label className={labelCls}>Monto planeado (COP) *</label>
          <input type="number" step="0.01" min="0" {...register('plannedAmount')} className={inputCls} placeholder="0" />
          {errors.plannedAmount && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.plannedAmount.message}</p>}
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
            Queda como planeado, sin ejecutar, hasta que registres el pago real.
          </p>
        </div>
      )}

      {executed && period && date && isOutsidePeriod(date, period) && (
        <p role="status" className="text-xs text-yellow-700 dark:text-yellow-400">
          La fecha cae fuera de {MONTHS[period.month - 1]} {period.year}: el gasto quedará igualmente en este presupuesto.
        </p>
      )}

      <div>
        <label className={labelCls}>Tipo *</label>
        <select
          {...typeField}
          onChange={(e) => {
            typeField.onChange(e);
            // Al salir de 'ahorro' se limpian movimiento y meta.
            if (e.target.value !== ExpenseType.AHORRO) {
              setValue('savingsMovement', SavingsMovement.APORTE);
              setValue('savingsGoalId', '');
            }
          }}
          disabled={locked}
          className={`${inputCls} disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {Object.values(ExpenseType).map((t) => (
            <option key={t} value={t}>{TYPE_LABELS[t]}</option>
          ))}
        </select>
        {errors.type && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.type.message}</p>}
      </div>

      {isSavings && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="expense-savings-movement" className={labelCls}>Movimiento *</label>
            <select
              id="expense-savings-movement"
              {...register('savingsMovement')}
              disabled={locked}
              className={`${inputCls} disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <option value="aporte">Aporte (suma a los ahorros)</option>
              <option value="retiro">Retiro (sale de los ahorros)</option>
            </select>
          </div>
          <div>
            <label htmlFor="expense-savings-goal" className={labelCls}>Meta (opcional)</label>
            <select
              id="expense-savings-goal"
              {...register('savingsGoalId')}
              disabled={locked}
              className={`${inputCls} disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <option value="">Fondo general</option>
              {activeGoals.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
          <p className="col-span-2 text-xs text-gray-400 dark:text-gray-500">
            {locked
              ? 'Este aporte lo generó una meta: el tipo, el movimiento y la meta no se pueden cambiar.'
              : 'Un retiro no suma a los totales del presupuesto: esa plata ya se contó al aportar.'}
          </p>
        </div>
      )}

      <div>
        <label className={labelCls}>Tarjeta (opcional)</label>
        <select {...register('creditCardId')} className={inputCls}>
          <option value="">Sin tarjeta</option>
          {creditCards.map((card) => (
            <option key={card.id} value={card.id}>{card.name} ({card.bank})</option>
          ))}
        </select>
        {errors.creditCardId && <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.creditCardId.message}</p>}
      </div>

      {!isContribution && (
        <div>
          <label htmlFor="expense-vehicle" className={labelCls}>Vehículo (opcional)</label>
          <VehicleSelect id="expense-vehicle" current={initial?.vehicle} {...register('vehicleId')} className={inputCls} />
        </div>
      )}

      <div className="flex justify-end gap-3 pt-2 border-t border-gray-100 dark:border-gray-700">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 transition-colors"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}
