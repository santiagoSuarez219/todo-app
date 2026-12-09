import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { PurchaseSavingsGoalDto, SavingsGoal } from '../../types';
import { useCreditCards } from '../../hooks/finances/useCreditCards';
import { formatMoney, todayIso } from '../../lib/savings';

const schema = z.object({
  amount: z.coerce.number().positive('El monto debe ser mayor a 0'),
  date: z.string().min(1, 'La fecha es requerida'),
  description: z.string().max(255).optional(),
  creditCardId: z.union([z.literal(''), z.string().uuid()]).optional(),
});

type FormValues = z.output<typeof schema>;

const inputCls =
  'w-full border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 transition-colors';
const labelCls = 'block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1';
const errCls = 'text-red-500 dark:text-red-400 text-xs mt-1';

interface Props {
  goal: SavingsGoal;
  onSubmit: (dto: PurchaseSavingsGoalDto) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
}

export function SavingsGoalPurchaseForm({ goal, onSubmit, onCancel, loading }: Props) {
  const { data: creditCards = [] } = useCreditCards();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: goal.targetAmount,
      date: todayIso(),
      description: '',
      creditCardId: '',
    },
  });

  const amount = useWatch({ control, name: 'amount' });
  const realAmount = Number(amount);
  // Ajuste estimado al fondo: saldo ejecutado de la meta − monto real.
  const adjustment = realAmount > 0 ? Math.round((goal.balance - realAmount) * 100) / 100 : null;

  async function submit(values: FormValues) {
    await onSubmit({
      amount: values.amount,
      date: values.date,
      ...(values.description?.trim() ? { description: values.description.trim() } : {}),
      ...(values.creditCardId ? { creditCardId: values.creditCardId } : {}),
    });
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/40 p-3 text-sm">
        <p className="text-xs text-gray-500 dark:text-gray-400">Saldo de la meta (aportes ejecutados − retiros)</p>
        <p className="text-base font-semibold text-gray-900 dark:text-white tabular-nums">{formatMoney(goal.balance)}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Objetivo: {formatMoney(goal.targetAmount)}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="purchase-amount" className={labelCls}>Monto real de la compra (COP) *</label>
          <input
            id="purchase-amount"
            type="number"
            step="0.01"
            min="0"
            {...register('amount')}
            className={inputCls}
            placeholder="0"
          />
          {errors.amount && <p className={errCls}>{errors.amount.message}</p>}
        </div>
        <div>
          <label htmlFor="purchase-date" className={labelCls}>Fecha *</label>
          <input id="purchase-date" type="date" {...register('date')} className={inputCls} />
          {errors.date && <p className={errCls}>{errors.date.message}</p>}
        </div>
      </div>

      <div>
        <label htmlFor="purchase-description" className={labelCls}>Descripción del retiro</label>
        <input
          id="purchase-description"
          {...register('description')}
          className={inputCls}
          placeholder={`Compra — ${goal.name}`}
        />
      </div>

      <div>
        <label htmlFor="purchase-card" className={labelCls}>Tarjeta (opcional)</label>
        <select id="purchase-card" {...register('creditCardId')} className={inputCls}>
          <option value="">Sin tarjeta</option>
          {creditCards.map((card) => (
            <option key={card.id} value={card.id}>{card.name} ({card.bank})</option>
          ))}
        </select>
      </div>

      {adjustment != null && (
        <div
          role="status"
          className={`rounded-lg border p-3 text-sm ${
            adjustment < 0
              ? 'border-yellow-200 dark:border-yellow-800 bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-400'
              : 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400'
          }`}
        >
          <p className="font-medium">
            Ajuste estimado al fondo:{' '}
            <span className="tabular-nums">{adjustment > 0 ? '+' : ''}{formatMoney(adjustment)}</span>
          </p>
          <p className="text-xs mt-0.5">
            {adjustment > 0
              ? 'El sobrante de la meta se suma al fondo general.'
              : adjustment < 0
                ? 'El faltante lo cubre el fondo general (su saldo baja).'
                : 'La meta cubre la compra exactamente.'}
          </p>
        </div>
      )}

      <p className="text-xs text-gray-400 dark:text-gray-500">
        Se registrará un retiro ejecutado, se eliminarán los aportes sin ejecutar del
        mes en curso en adelante y la meta quedará completada
        {goal.purchase ? '; el deseo vinculado pasará a “comprado”' : ''}.
      </p>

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
          {loading ? 'Registrando…' : 'Registrar compra'}
        </button>
      </div>
    </form>
  );
}
