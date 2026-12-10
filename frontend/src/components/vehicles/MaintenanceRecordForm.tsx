import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ExpenseFields, Field, FormActions } from './formParts';
import { todayIso } from '../../lib/savings';
import { changedFields, inputCls, numberText, toNumber } from '../../lib/vehicles';
import type {
  CreateMaintenanceRecordDto,
  GeneratedExpenseType,
  MaintenanceItem,
  MaintenanceRecord,
  UpdateMaintenanceRecordDto,
} from '../../types';

const schema = z.object({
  date: z.string().min(1, 'La fecha es requerida'),
  itemId: z.string(),
  description: z.string().trim().min(1, 'La descripción es requerida').max(255),
  amount: numberText(),
  odometer: numberText({ optional: true, allowZero: true, integer: true }),
  notes: z.string(),
  updateCatalogPrice: z.boolean(),
  expenseType: z.string(),
  creditCardId: z.string(),
});

type FormValues = z.infer<typeof schema>;

function toValues(r?: MaintenanceRecord): FormValues {
  return {
    date: r?.date ?? todayIso(),
    itemId: r?.itemId ?? '',
    description: r?.description ?? '',
    amount: r ? String(r.amount) : '',
    odometer: r?.odometer != null ? String(r.odometer) : '',
    notes: r?.notes ?? '',
    updateCatalogPrice: true,
    expenseType: '',
    creditCardId: '',
  };
}

function toDto(v: FormValues): CreateMaintenanceRecordDto {
  return {
    date: v.date,
    itemId: v.itemId || null,
    description: v.description.trim(),
    amount: Number(v.amount),
    odometer: toNumber(v.odometer) ?? null,
    notes: v.notes.trim() || null,
  };
}

type Props = { items: MaintenanceItem[]; onCancel: () => void; loading?: boolean } & (
  | { record?: undefined; onSubmit: (dto: CreateMaintenanceRecordDto) => Promise<void> }
  | { record: MaintenanceRecord; onSubmit: (dto: UpdateMaintenanceRecordDto) => Promise<void> }
);

export function MaintenanceRecordForm(props: Props) {
  const { record, items, onCancel, loading } = props;
  const { register, handleSubmit, control, getValues, setValue, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(record),
  });
  const itemId = useWatch({ control, name: 'itemId' });

  async function submit(values: FormValues) {
    const dto = toDto(values);
    const expense = {
      ...(values.expenseType ? { expenseType: values.expenseType as GeneratedExpenseType } : {}),
      ...(values.creditCardId ? { creditCardId: values.creditCardId } : {}),
    };
    if (props.record) {
      await props.onSubmit({ ...changedFields(dto, toDto(toValues(props.record))), ...expense });
    } else {
      await props.onSubmit({
        ...dto,
        ...expense,
        ...(values.itemId && values.updateCatalogPrice ? { updateCatalogPrice: true } : {}),
      });
    }
  }

  const itemField = register('itemId', {
    // Precarga descripción y monto del catálogo sin pisar lo ya escrito.
    onChange: (e) => {
      const item = items.find((i) => i.id === e.target.value);
      if (!item) return;
      if (!getValues('description')) setValue('description', item.name);
      if (!getValues('amount')) setValue('amount', String(item.price));
    },
  });

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <Field label="Ítem del catálogo (opcional)">
        <select {...itemField} className={inputCls}>
          <option value="">Sin ítem</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>{item.name}{item.isActive ? '' : ' (inactivo)'}</option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Fecha *" error={errors.date?.message}>
          <input type="date" {...register('date')} className={inputCls} />
        </Field>
        <Field label="Monto pagado (COP) *" error={errors.amount?.message}>
          <input type="number" inputMode="decimal" step="0.01" min="0" {...register('amount')} className={inputCls} />
        </Field>
        <Field label="Descripción *" error={errors.description?.message}>
          <input {...register('description')} className={inputCls} />
        </Field>
        <Field label="Odómetro (km)" error={errors.odometer?.message}>
          <input type="number" inputMode="numeric" min="0" {...register('odometer')} className={inputCls} />
        </Field>
      </div>
      {!record && itemId && (
        <label className="flex items-center gap-2 min-h-11 sm:min-h-0 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" {...register('updateCatalogPrice')} className="rounded border-gray-300 dark:border-gray-600" />
          Actualizar precio del catálogo
        </label>
      )}
      <Field label="Notas">
        <textarea rows={2} {...register('notes')} className={inputCls} />
      </Field>
      <ExpenseFields
        expenseType={register('expenseType')}
        creditCardId={register('creditCardId')}
        editing={!!record}
      />
      <FormActions onCancel={onCancel} loading={loading} />
    </form>
  );
}
