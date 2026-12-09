import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type {
  CreateSavingsGoalDto,
  Purchase,
  SavingsGoal,
  UpdateSavingsGoalDto,
} from '../../types';
import { MONTHS, formatMoney, nextMonthDefault } from '../../lib/savings';

const schema = z.object({
  name: z.string().trim().min(1, 'El nombre es requerido').max(255),
  targetAmount: z.coerce.number().positive('El objetivo debe ser mayor a 0'),
  totalMonths: z.coerce
    .number()
    .int('Debe ser un número entero')
    .min(1, 'Mínimo 1 mes')
    .max(120, 'Máximo 120 meses'),
  startMonth: z.coerce.number().int().min(1).max(12),
  startYear: z.coerce.number().int().min(2000, 'Año inválido'),
  notes: z.string().optional(),
});

type FormValues = z.output<typeof schema>;

const inputCls =
  'w-full border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors';
const labelCls = 'block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1';
const errCls = 'text-red-500 dark:text-red-400 text-xs mt-1';

type Props =
  | {
      mode: 'create';
      /** Deseo pendiente desde el que se crea la meta: precarga nombre y monto. */
      purchase?: Purchase;
      onSubmit: (dto: CreateSavingsGoalDto) => Promise<void>;
      onCancel: () => void;
      loading?: boolean;
    }
  | {
      mode: 'edit';
      initial: SavingsGoal;
      onSubmit: (dto: UpdateSavingsGoalDto) => Promise<void>;
      onCancel: () => void;
      loading?: boolean;
    };

export function SavingsGoalForm(props: Props) {
  const { onCancel, loading } = props;
  const initial = props.mode === 'edit' ? props.initial : undefined;
  const purchase = props.mode === 'create' ? props.purchase : undefined;
  const start = nextMonthDefault();
  const calendarLocked = !!initial && initial.status !== 'activa';

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: initial?.name ?? purchase?.description ?? '',
      targetAmount: initial?.targetAmount ?? purchase?.estimatedPrice ?? undefined,
      totalMonths: initial?.totalMonths ?? undefined,
      startMonth: initial?.startMonth ?? start.month,
      startYear: initial?.startYear ?? start.year,
      notes: initial?.notes ?? '',
    },
  });

  const [targetAmount, totalMonths] = useWatch({ control, name: ['targetAmount', 'totalMonths'] });
  const perMonth =
    Number(targetAmount) > 0 && Number(totalMonths) >= 1
      ? Number(targetAmount) / Number(totalMonths)
      : null;

  async function submit(values: FormValues) {
    const notes = values.notes?.trim() ?? '';
    if (props.mode === 'create') {
      const dto: CreateSavingsGoalDto = {
        name: values.name,
        targetAmount: values.targetAmount,
        totalMonths: values.totalMonths,
        startMonth: values.startMonth,
        startYear: values.startYear,
        ...(notes ? { notes } : {}),
        ...(purchase ? { purchaseId: purchase.id } : {}),
      };
      await props.onSubmit(dto);
      return;
    }
    // Edición: solo los campos que cambiaron — el calendario de una meta no
    // activa no se puede tocar, y redistribuir sin necesidad no tiene sentido.
    const g = props.initial;
    const dto: UpdateSavingsGoalDto = {};
    if (values.name !== g.name) dto.name = values.name;
    if (values.targetAmount !== Number(g.targetAmount)) dto.targetAmount = values.targetAmount;
    if (values.totalMonths !== g.totalMonths) dto.totalMonths = values.totalMonths;
    if (values.startMonth !== g.startMonth) dto.startMonth = values.startMonth;
    if (values.startYear !== g.startYear) dto.startYear = values.startYear;
    if (notes !== (g.notes ?? '')) dto.notes = notes || null;
    await props.onSubmit(dto);
  }

  const calendarChanged =
    !!initial &&
    !calendarLocked &&
    (Number(targetAmount) !== Number(initial.targetAmount) ||
      Number(totalMonths) !== initial.totalMonths);

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      {purchase && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          La meta quedará vinculada al deseo{' '}
          <span className="font-medium text-gray-700 dark:text-gray-300">“{purchase.description}”</span>.
        </p>
      )}

      <div>
        <label htmlFor="goal-name" className={labelCls}>Nombre *</label>
        <input
          id="goal-name"
          {...register('name')}
          className={inputCls}
          placeholder="Ej: Viaje a Cartagena"
        />
        {errors.name && <p className={errCls}>{errors.name.message}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="goal-target" className={labelCls}>Objetivo (COP) *</label>
          <input
            id="goal-target"
            type="number"
            step="0.01"
            min="0"
            {...register('targetAmount')}
            className={inputCls}
            disabled={calendarLocked}
            placeholder="0"
          />
          {errors.targetAmount && <p className={errCls}>{errors.targetAmount.message}</p>}
        </div>
        <div>
          <label htmlFor="goal-months" className={labelCls}>Meses *</label>
          <input
            id="goal-months"
            type="number"
            step="1"
            min="1"
            max="120"
            {...register('totalMonths')}
            className={inputCls}
            disabled={calendarLocked}
            placeholder="12"
          />
          {errors.totalMonths && <p className={errCls}>{errors.totalMonths.message}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="goal-start-month" className={labelCls}>Mes de inicio *</label>
          <select
            id="goal-start-month"
            {...register('startMonth')}
            className={inputCls}
            disabled={calendarLocked}
          >
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>{name}</option>
            ))}
          </select>
          {errors.startMonth && <p className={errCls}>{errors.startMonth.message}</p>}
        </div>
        <div>
          <label htmlFor="goal-start-year" className={labelCls}>Año de inicio *</label>
          <input
            id="goal-start-year"
            type="number"
            step="1"
            {...register('startYear')}
            className={inputCls}
            disabled={calendarLocked}
          />
          {errors.startYear && <p className={errCls}>{errors.startYear.message}</p>}
        </div>
      </div>

      {!initial && perMonth != null && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Aporte aproximado: <span className="font-medium text-gray-700 dark:text-gray-300">{formatMoney(Math.round(perMonth * 100) / 100)}</span> por mes.
        </p>
      )}

      <div>
        <label htmlFor="goal-notes" className={labelCls}>Notas</label>
        <textarea
          id="goal-notes"
          {...register('notes')}
          rows={2}
          className={inputCls}
          placeholder="Opcional"
        />
      </div>

      {!initial && (
        <p className="text-xs text-gray-400 dark:text-gray-500">
          Se creará un aporte planeado por cada mes en su presupuesto, generando el
          presupuesto si no existe. Por defecto, el primer aporte cae el mes siguiente al actual.
        </p>
      )}
      {calendarLocked && (
        <p className="text-xs text-gray-400 dark:text-gray-500">
          Esta meta ya no está activa: el objetivo y el calendario no se pueden editar.
        </p>
      )}
      {calendarChanged && (
        <div className="p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded text-xs text-yellow-700 dark:text-yellow-400">
          Este cambio redistribuye lo que falta entre los aportes de los meses futuros.
          Los aportes del mes en curso y de meses pasados no se modifican.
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
          {loading ? 'Guardando…' : initial ? 'Guardar' : 'Crear meta'}
        </button>
      </div>
    </form>
  );
}
