import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Field, FormActions } from './formParts';
import { useDebts } from '../../hooks/finances/useDebts';
import { FUEL_LABELS, changedFields, inputCls, numberText, toNumber } from '../../lib/vehicles';
import { FuelType, type CreateVehicleDto, type UpdateVehicleDto, type Vehicle } from '../../types';

const schema = z
  .object({
    name: z.string().trim().min(1, 'El nombre es requerido').max(100),
    plate: z.string().max(10, 'Máximo 10 caracteres'),
    fuelType: z.enum(FuelType),
    cityKmPerGallon: numberText(),
    highwayKmPerGallon: numberText(),
    congestionSpeedKmh: numberText(),
    freeFlowSpeedKmh: numberText(),
    initialOdometer: numberText({ optional: true, allowZero: true, integer: true }),
    debtId: z.string(),
    notes: z.string(),
  })
  .superRefine((v, ctx) => {
    if (Number(v.freeFlowSpeedKmh) <= Number(v.congestionSpeedKmh)) {
      ctx.addIssue({
        code: 'custom',
        path: ['freeFlowSpeedKmh'],
        message: 'Debe ser mayor que la velocidad de trancón',
      });
    }
  });

type FormValues = z.infer<typeof schema>;

function toValues(v?: Vehicle): FormValues {
  return {
    name: v?.name ?? '',
    plate: v?.plate ?? '',
    fuelType: v?.fuelType ?? FuelType.CORRIENTE,
    cityKmPerGallon: v ? String(v.cityKmPerGallon) : '',
    highwayKmPerGallon: v ? String(v.highwayKmPerGallon) : '',
    congestionSpeedKmh: String(v?.congestionSpeedKmh ?? 15),
    freeFlowSpeedKmh: String(v?.freeFlowSpeedKmh ?? 60),
    initialOdometer: v?.initialOdometer != null ? String(v.initialOdometer) : '',
    debtId: v?.debtId ?? '',
    notes: v?.notes ?? '',
  };
}

function toDto(v: FormValues): CreateVehicleDto {
  return {
    name: v.name.trim(),
    plate: v.plate.trim() || null,
    fuelType: v.fuelType,
    cityKmPerGallon: Number(v.cityKmPerGallon),
    highwayKmPerGallon: Number(v.highwayKmPerGallon),
    congestionSpeedKmh: Number(v.congestionSpeedKmh),
    freeFlowSpeedKmh: Number(v.freeFlowSpeedKmh),
    initialOdometer: toNumber(v.initialOdometer) ?? null,
    debtId: v.debtId || null,
    notes: v.notes.trim() || null,
  };
}

type Props = { onCancel: () => void; loading?: boolean } & (
  | { vehicle?: undefined; onSubmit: (dto: CreateVehicleDto) => Promise<void> }
  | { vehicle: Vehicle; onSubmit: (dto: UpdateVehicleDto) => Promise<void> }
);

export function VehicleForm(props: Props) {
  const { vehicle, onCancel, loading } = props;
  const { data: debts = [] } = useDebts();
  const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(vehicle),
  });

  async function submit(values: FormValues) {
    const dto = toDto(values);
    if (props.vehicle) await props.onSubmit(changedFields(dto, toDto(toValues(props.vehicle))));
    else await props.onSubmit(dto);
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Nombre *" error={errors.name?.message}>
          <input {...register('name')} className={inputCls} />
        </Field>
        <Field label="Placa" error={errors.plate?.message}>
          <input {...register('plate')} className={inputCls} />
        </Field>
        <Field label="Combustible *">
          <select {...register('fuelType')} className={inputCls}>
            {Object.values(FuelType).map((f) => (
              <option key={f} value={f}>{FUEL_LABELS[f]}</option>
            ))}
          </select>
        </Field>
        <Field label="Odómetro inicial (km)" error={errors.initialOdometer?.message}>
          <input type="number" inputMode="numeric" min="0" {...register('initialOdometer')} className={inputCls} />
        </Field>
        <Field label="Rendimiento en trancón (km/gal) *" error={errors.cityKmPerGallon?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('cityKmPerGallon')} className={inputCls} />
        </Field>
        <Field label="Rendimiento fluido (km/gal) *" error={errors.highwayKmPerGallon?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('highwayKmPerGallon')} className={inputCls} />
        </Field>
        <Field label="Velocidad de trancón (km/h) *" error={errors.congestionSpeedKmh?.message}>
          <input type="number" inputMode="decimal" step="0.1" min="0" {...register('congestionSpeedKmh')} className={inputCls} />
        </Field>
        <Field label="Velocidad de flujo libre (km/h) *" error={errors.freeFlowSpeedKmh?.message}>
          <input type="number" inputMode="decimal" step="0.1" min="0" {...register('freeFlowSpeedKmh')} className={inputCls} />
        </Field>
      </div>
      <Field label="Deuda del crédito (opcional)" hint="Sus cuotas se suman al resumen mensual.">
        {/* key: al llegar las deudas el select vuelve a aplicar el valor guardado. */}
        <select key={debts.length} {...register('debtId')} className={inputCls}>
          <option value="">Sin deuda vinculada</option>
          {debts.map((debt) => (
            <option key={debt.id} value={debt.id}>{debt.description}</option>
          ))}
        </select>
      </Field>
      <Field label="Notas">
        <textarea rows={2} {...register('notes')} className={inputCls} />
      </Field>
      <FormActions onCancel={onCancel} loading={loading} />
    </form>
  );
}
