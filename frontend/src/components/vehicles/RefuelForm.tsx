import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ExpenseFields, Field, FormActions } from './formParts';
import { todayIso } from '../../lib/savings';
import { changedFields, inputCls, numberText, toNumber } from '../../lib/vehicles';
import type { CreateRefuelDto, GeneratedExpenseType, UpdateRefuelDto, VehicleRefuel } from '../../types';

const schema = z.object({
  date: z.string().min(1, 'La fecha es requerida'),
  odometer: numberText({ allowZero: true, integer: true }),
  gallons: numberText(),
  totalAmount: numberText(),
  pricePerGallon: numberText({ optional: true }),
  isFullTank: z.boolean(),
  station: z.string().max(120),
  expenseType: z.string(),
  creditCardId: z.string(),
});

type FormValues = z.infer<typeof schema>;

function toValues(r?: VehicleRefuel): FormValues {
  return {
    date: r?.date ?? todayIso(),
    odometer: r ? String(r.odometer) : '',
    gallons: r ? String(r.gallons) : '',
    totalAmount: r ? String(r.totalAmount) : '',
    pricePerGallon: r ? String(r.pricePerGallon) : '',
    isFullTank: r?.isFullTank ?? true,
    station: r?.station ?? '',
    expenseType: '',
    creditCardId: '',
  };
}

function toDto(v: FormValues): CreateRefuelDto {
  return {
    date: v.date,
    odometer: Number(v.odometer),
    gallons: Number(v.gallons),
    totalAmount: Number(v.totalAmount),
    // Sin valor, el backend lo calcula (total ÷ galones).
    pricePerGallon: toNumber(v.pricePerGallon),
    isFullTank: v.isFullTank,
    station: v.station.trim() || null,
  };
}

type Props = { onCancel: () => void; loading?: boolean } & (
  | { refuel?: undefined; onSubmit: (dto: CreateRefuelDto) => Promise<void> }
  | { refuel: VehicleRefuel; onSubmit: (dto: UpdateRefuelDto) => Promise<void> }
);

export function RefuelForm(props: Props) {
  const { refuel, onCancel, loading } = props;
  const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(refuel),
  });

  async function submit(values: FormValues) {
    const dto = toDto(values);
    const expense = {
      ...(values.expenseType ? { expenseType: values.expenseType as GeneratedExpenseType } : {}),
      ...(values.creditCardId ? { creditCardId: values.creditCardId } : {}),
    };
    if (props.refuel) {
      await props.onSubmit({ ...changedFields(dto, toDto(toValues(props.refuel))), ...expense });
    } else {
      await props.onSubmit({ ...dto, ...expense });
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Fecha *" error={errors.date?.message}>
          <input type="date" {...register('date')} className={inputCls} />
        </Field>
        <Field label="Odómetro (km) *" error={errors.odometer?.message}>
          <input type="number" inputMode="numeric" min="0" {...register('odometer')} className={inputCls} />
        </Field>
        <Field label="Galones *" error={errors.gallons?.message}>
          <input type="number" inputMode="decimal" step="0.001" min="0" {...register('gallons')} className={inputCls} />
        </Field>
        <Field label="Total pagado (COP) *" error={errors.totalAmount?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('totalAmount')} className={inputCls} />
        </Field>
        <Field label="Precio por galón (opcional)" error={errors.pricePerGallon?.message} hint="Vacío = total ÷ galones.">
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('pricePerGallon')} className={inputCls} />
        </Field>
        <Field label="Estación" error={errors.station?.message}>
          <input {...register('station')} className={inputCls} />
        </Field>
      </div>
      <label className="flex items-center gap-2 min-h-11 sm:min-h-0 text-sm text-gray-700 dark:text-gray-300">
        <input type="checkbox" {...register('isFullTank')} className="rounded border-gray-300 dark:border-gray-600" />
        Tanque lleno
      </label>
      <ExpenseFields
        expenseType={register('expenseType')}
        creditCardId={register('creditCardId')}
        editing={!!refuel}
      />
      <FormActions onCancel={onCancel} loading={loading} />
    </form>
  );
}
