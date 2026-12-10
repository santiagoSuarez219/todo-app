import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ExpenseType, SavingsMovement } from '../../types';
import type { CreateExpenseDto } from '../../types';
import { useSavingsGoals } from '../../hooks/finances/useSavingsGoals';
import { VehicleSelect } from '../vehicles/VehicleSelect';

// spec-035: reemplaza a BudgetItemForm — agregar un ítem al presupuesto es
// ahora crear un Expense con `plannedAmount` + `budgetId`, sin `amount`/
// `date` (queda "planned" hasta que se registre su ejecución).
const EXPENSE_TYPE_LABELS: Record<ExpenseType, string> = {
  basico: 'Básico',
  lujo: 'Lujo',
  ahorro: 'Ahorro',
  pago_deuda: 'Pago deuda',
  trabajo: 'Trabajo',
};

const schema = z.object({
  description: z.string().min(1, 'La descripción es requerida').max(255),
  plannedAmount: z.coerce.number().positive('Debe ser mayor a 0'),
  type: z.enum(['basico', 'lujo', 'ahorro', 'pago_deuda', 'trabajo'] as const),
  // spec-038: opcional; '' nunca se envía (se convierte a undefined).
  paymentDate: z.string().optional(),
  // spec-039: solo aplican con type 'ahorro'; se limpian al cambiar de tipo.
  savingsMovement: z.nativeEnum(SavingsMovement),
  savingsGoalId: z.union([z.literal(''), z.string().uuid()]).optional(),
  // spec-041: no aplica a aportes de ahorro.
  vehicleId: z.union([z.literal(''), z.string().uuid()]).optional(),
});

type FormValues = z.output<typeof schema>;

const inputCls =
  'border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 transition-colors';

interface Props {
  budgetId: string;
  onSubmit: (dto: CreateExpenseDto) => Promise<void>;
  loading?: boolean;
}

export default function PlannedExpenseForm({ budgetId, onSubmit, loading }: Props) {
  const { data: activeGoals = [] } = useSavingsGoals('activa');
  const { register, handleSubmit, reset, control, setValue, formState: { errors } } = useForm<z.input<typeof schema>, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      description: '',
      plannedAmount: undefined,
      type: 'basico',
      paymentDate: '',
      savingsMovement: SavingsMovement.APORTE,
      savingsGoalId: '',
      vehicleId: '',
    },
  });
  const type = useWatch({ control, name: 'type' });
  const isSavings = type === 'ahorro';
  const movement = useWatch({ control, name: 'savingsMovement' });
  const isContribution = isSavings && movement === SavingsMovement.APORTE;
  const typeField = register('type');

  async function handleAdd(values: FormValues) {
    const { savingsMovement, savingsGoalId, vehicleId, ...rest } = values;
    const contributes = values.type === 'ahorro' && savingsMovement === SavingsMovement.APORTE;
    await onSubmit({
      ...rest,
      paymentDate: values.paymentDate || undefined,
      budgetId,
      type: values.type,
      ...(values.type === 'ahorro'
        ? { savingsMovement, ...(savingsGoalId ? { savingsGoalId } : {}) }
        : {}),
      ...(vehicleId && !contributes ? { vehicleId } : {}),
    });
    reset();
  }

  return (
    <form onSubmit={handleSubmit(handleAdd)} className="flex items-start gap-2 flex-wrap">
      <div className="flex-1 min-w-0" style={{ minWidth: '160px' }}>
        <input
          {...register('description')}
          className={`${inputCls} w-full`}
          placeholder="Descripción del gasto planeado"
        />
        {errors.description && (
          <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.description.message}</p>
        )}
      </div>
      <div className="w-36 shrink-0">
        <input
          type="number"
          step="0.01"
          min="0"
          {...register('plannedAmount')}
          className={`${inputCls} w-full`}
          placeholder="Monto planeado"
        />
        {errors.plannedAmount && (
          <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.plannedAmount.message}</p>
        )}
      </div>
      <div className="w-36 shrink-0">
        <select
          {...typeField}
          onChange={(e) => {
            typeField.onChange(e);
            // Al salir de 'ahorro' se limpian movimiento y meta.
            if (e.target.value !== 'ahorro') {
              setValue('savingsMovement', SavingsMovement.APORTE);
              setValue('savingsGoalId', '');
            }
          }}
          aria-label="Tipo"
          className={`${inputCls} w-full`}
        >
          {Object.entries(EXPENSE_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        {errors.type && (
          <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.type.message}</p>
        )}
      </div>
      <div className="w-40 shrink-0">
        <input
          type="date"
          {...register('paymentDate')}
          aria-label="Fecha de pago (opcional)"
          title="Fecha de pago (opcional)"
          className={`${inputCls} w-full`}
        />
      </div>
      {isSavings && (
        <>
          <div className="w-40 shrink-0">
            <select
              {...register('savingsMovement')}
              aria-label="Movimiento de ahorro"
              className={`${inputCls} w-full`}
            >
              <option value="aporte">Aporte ↑</option>
              <option value="retiro">Retiro ↓</option>
            </select>
          </div>
          <div className="w-44 shrink-0">
            <select
              {...register('savingsGoalId')}
              aria-label="Meta de ahorro (opcional)"
              title="Meta de ahorro (opcional)"
              className={`${inputCls} w-full`}
            >
              <option value="">Fondo general</option>
              {activeGoals.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
        </>
      )}
      {!isContribution && (
        <div className="w-44 shrink-0">
          <VehicleSelect {...register('vehicleId')} title="Vehículo (opcional)" className={`${inputCls} w-full`} />
        </div>
      )}
      <button
        type="submit"
        disabled={loading}
        className="px-3 py-2 text-sm font-medium rounded-lg bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0"
      >
        {loading ? '…' : 'Agregar'}
      </button>
    </form>
  );
}
