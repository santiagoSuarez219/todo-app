import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ExpenseFields, Field, FormActions } from './formParts';
import { todayIso } from '../../lib/savings';
import { changedFields, inputCls, numberText, toNumber } from '../../lib/vehicles';
import type { CreateTripDto, GeneratedExpenseType, UpdateTripDto, VehicleTrip } from '../../types';

const schema = z.object({
  date: z.string().min(1, 'La fecha es requerida'),
  description: z.string().trim().min(1, 'La descripción es requerida').max(255),
  distanceKm: numberText(),
  durationMinutes: numberText({ optional: true, allowZero: true, integer: true }),
  origin: z.string().max(120),
  destination: z.string().max(120),
  tollsAmount: numberText({ optional: true, allowZero: true }),
  parkingAmount: numberText({ optional: true, allowZero: true }),
  expenseType: z.string(),
  creditCardId: z.string(),
  recalculate: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

export interface TripDefaults {
  distanceKm?: number;
  durationMinutes?: number;
}

function toValues(trip?: VehicleTrip, defaults?: TripDefaults): FormValues {
  const text = (n: number | null | undefined) => (n != null ? String(n) : '');
  return {
    date: trip?.date ?? todayIso(),
    description: trip?.description ?? '',
    distanceKm: text(trip?.distanceKm ?? defaults?.distanceKm),
    durationMinutes: text(trip ? trip.durationMinutes : defaults?.durationMinutes),
    origin: trip?.origin ?? '',
    destination: trip?.destination ?? '',
    tollsAmount: text(trip?.tollsAmount),
    parkingAmount: text(trip?.parkingAmount),
    expenseType: '',
    creditCardId: '',
    recalculate: false,
  };
}

function toDto(v: FormValues): CreateTripDto {
  return {
    date: v.date,
    description: v.description.trim(),
    distanceKm: Number(v.distanceKm),
    durationMinutes: toNumber(v.durationMinutes) ?? null,
    origin: v.origin.trim() || null,
    destination: v.destination.trim() || null,
    tollsAmount: toNumber(v.tollsAmount) ?? null,
    parkingAmount: toNumber(v.parkingAmount) ?? null,
  };
}

type Props = { onCancel: () => void; loading?: boolean } & (
  | { trip?: undefined; defaults?: TripDefaults; onSubmit: (dto: CreateTripDto) => Promise<void> }
  | { trip: VehicleTrip; defaults?: undefined; onSubmit: (dto: UpdateTripDto) => Promise<void> }
);

export function TripForm(props: Props) {
  const { trip, defaults, onCancel, loading } = props;
  const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(trip, defaults),
  });

  async function submit(values: FormValues) {
    const dto = toDto(values);
    const expense = {
      ...(values.expenseType ? { expenseType: values.expenseType as GeneratedExpenseType } : {}),
      ...(values.creditCardId ? { creditCardId: values.creditCardId } : {}),
    };
    if (props.trip) {
      await props.onSubmit({
        ...changedFields(dto, toDto(toValues(props.trip))),
        ...expense,
        ...(values.recalculate ? { recalculateWithCurrentPrices: true } : {}),
      });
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
        <Field label="Descripción *" error={errors.description?.message}>
          <input {...register('description')} className={inputCls} />
        </Field>
        <Field label="Distancia (km) *" error={errors.distanceKm?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('distanceKm')} className={inputCls} />
        </Field>
        <Field label="Duración (minutos)" error={errors.durationMinutes?.message} hint="Vacío = se asume trancón.">
          <input type="number" inputMode="numeric" min="0" {...register('durationMinutes')} className={inputCls} />
        </Field>
        <Field label="Origen" error={errors.origin?.message}>
          <input {...register('origin')} className={inputCls} />
        </Field>
        <Field label="Destino" error={errors.destination?.message}>
          <input {...register('destination')} className={inputCls} />
        </Field>
        <Field label="Peajes (COP)" error={errors.tollsAmount?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('tollsAmount')} className={inputCls} />
        </Field>
        <Field label="Parqueadero (COP)" error={errors.parkingAmount?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('parkingAmount')} className={inputCls} />
        </Field>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        El costo del trayecto es un estimado y no crea gasto. Peajes y parqueadero sí crean un gasto real.
      </p>
      <ExpenseFields
        expenseType={register('expenseType')}
        creditCardId={register('creditCardId')}
        editing={!!trip}
      />
      {trip && (
        <label className="flex items-center gap-2 min-h-11 sm:min-h-0 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" {...register('recalculate')} className="rounded border-gray-300 dark:border-gray-600" />
          Recalcular con precios actuales
        </label>
      )}
      <FormActions onCancel={onCancel} loading={loading} />
    </form>
  );
}
