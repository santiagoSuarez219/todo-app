import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Field, FormActions } from './formParts';
import { changedFields, inputCls, numberText } from '../../lib/vehicles';
import type { CreateMaintenanceItemDto, MaintenanceItem, UpdateMaintenanceItemDto } from '../../types';

const schema = z.object({
  name: z.string().trim().min(1, 'El nombre es requerido').max(120),
  intervalKm: numberText({ integer: true }),
  price: numberText({ allowZero: true }),
  notes: z.string(),
});

type FormValues = z.infer<typeof schema>;

function toValues(item?: MaintenanceItem): FormValues {
  return {
    name: item?.name ?? '',
    intervalKm: item ? String(item.intervalKm) : '',
    price: item ? String(item.price) : '',
    notes: item?.notes ?? '',
  };
}

function toDto(v: FormValues): CreateMaintenanceItemDto {
  return {
    name: v.name.trim(),
    intervalKm: Number(v.intervalKm),
    price: Number(v.price),
    notes: v.notes.trim() || null,
  };
}

type Props = { onCancel: () => void; loading?: boolean } & (
  | { item?: undefined; onSubmit: (dto: CreateMaintenanceItemDto) => Promise<void> }
  | { item: MaintenanceItem; onSubmit: (dto: UpdateMaintenanceItemDto) => Promise<void> }
);

export function MaintenanceItemForm(props: Props) {
  const { item, onCancel, loading } = props;
  const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(item),
  });

  async function submit(values: FormValues) {
    const dto = toDto(values);
    if (props.item) await props.onSubmit(changedFields(dto, toDto(toValues(props.item))));
    else await props.onSubmit(dto);
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <Field label="Ítem *" error={errors.name?.message}>
        <input {...register('name')} className={inputCls} placeholder="Ej: Cambio de aceite" />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Cada cuántos km *" error={errors.intervalKm?.message}>
          <input type="number" inputMode="numeric" min="0" {...register('intervalKm')} className={inputCls} />
        </Field>
        <Field label="Precio (COP) *" error={errors.price?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('price')} className={inputCls} />
        </Field>
      </div>
      <Field label="Notas">
        <textarea rows={2} {...register('notes')} className={inputCls} />
      </Field>
      <FormActions onCancel={onCancel} loading={loading} />
    </form>
  );
}
