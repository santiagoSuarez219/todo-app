import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { SavingsFund, UpdateSavingsFundDto } from '../../types';

const schema = z.object({
  initialBalance: z.coerce.number().min(0, 'El saldo no puede ser negativo'),
  initialBalanceDate: z.string().optional(),
});

type FormValues = z.output<typeof schema>;

const inputCls =
  'w-full border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-800 transition-colors';
const labelCls = 'block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1';

interface Props {
  fund: SavingsFund;
  onSubmit: (dto: UpdateSavingsFundDto) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
}

export function SavingsFundForm({ fund, onSubmit, onCancel, loading }: Props) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      initialBalance: fund.initialBalance,
      initialBalanceDate: fund.initialBalanceDate?.slice(0, 10) ?? '',
    },
  });

  async function submit(values: FormValues) {
    await onSubmit({
      initialBalance: values.initialBalance,
      initialBalanceDate: values.initialBalanceDate || null,
    });
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        El saldo inicial es lo que ya tenías ahorrado antes de empezar a registrar
        aportes y retiros. Se suma a los movimientos ejecutados para calcular el saldo.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="fund-balance" className={labelCls}>Saldo inicial (COP) *</label>
          <input
            id="fund-balance"
            type="number"
            step="0.01"
            min="0"
            {...register('initialBalance')}
            className={inputCls}
            placeholder="0"
          />
          {errors.initialBalance && (
            <p className="text-red-500 dark:text-red-400 text-xs mt-1">{errors.initialBalance.message}</p>
          )}
        </div>
        <div>
          <label htmlFor="fund-date" className={labelCls}>Fecha del saldo</label>
          <input id="fund-date" type="date" {...register('initialBalanceDate')} className={inputCls} />
        </div>
      </div>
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
