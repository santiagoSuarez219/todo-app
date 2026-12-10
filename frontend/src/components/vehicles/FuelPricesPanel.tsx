import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Modal from '../Modal';
import { ErrorBanner, Field, FormActions } from './formParts';
import { useFuelPrices, useUpsertFuelPrice } from '../../hooks/vehicles/useFuelPrices';
import { formatDate, formatMoney, todayIso } from '../../lib/savings';
import {
  FUEL_LABELS,
  FUEL_SOURCE_LABELS,
  btnLink,
  cardCls,
  errorMessage,
  inputCls,
  numberText,
} from '../../lib/vehicles';
import { FuelType, type UpsertFuelPriceDto } from '../../types';

const schema = z.object({ pricePerGallon: numberText(), effectiveDate: z.string() });
type FormValues = z.infer<typeof schema>;

function PriceForm({
  price,
  onSubmit,
  onCancel,
  loading,
}: {
  price?: number;
  onSubmit: (dto: UpsertFuelPriceDto) => Promise<void>;
  onCancel: () => void;
  loading: boolean;
}) {
  const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { pricePerGallon: price ? String(price) : '', effectiveDate: todayIso() },
  });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((v) =>
        onSubmit({ pricePerGallon: Number(v.pricePerGallon), effectiveDate: v.effectiveDate || undefined }),
      )}
    >
      <Field label="Precio por galón (COP) *" error={errors.pricePerGallon?.message}>
        <input type="number" inputMode="decimal" step="0.01" min="0" {...register('pricePerGallon')} className={inputCls} />
      </Field>
      <Field label="Vigente desde" hint="Vacío = hoy.">
        <input type="date" {...register('effectiveDate')} className={inputCls} />
      </Field>
      <FormActions onCancel={onCancel} loading={loading} />
    </form>
  );
}

export function FuelPricesPanel() {
  const { data: prices = [], isLoading, isError } = useFuelPrices();
  const { mutateAsync: upsert, isPending } = useUpsertFuelPrice();
  const [editing, setEditing] = useState<FuelType | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(dto: UpsertFuelPriceDto) {
    try {
      setError(null);
      await upsert({ fuelType: editing!, dto });
      setEditing(null);
    } catch (err) {
      setError(errorMessage(err, 'No se pudo guardar el precio'));
    }
  }

  return (
    <section className={`${cardCls} p-4`}>
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Precios de combustible (por galón)</h2>
      {isError && <p className="text-sm text-red-600 dark:text-red-400 mt-2">Error al cargar los precios.</p>}
      <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-700">
        {Object.values(FuelType).map((type) => {
          const price = prices.find((p) => p.fuelType === type);
          return (
            <li key={type} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-gray-900 dark:text-white">{FUEL_LABELS[type]}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {price
                    ? `Desde ${formatDate(price.effectiveDate)} · ${FUEL_SOURCE_LABELS[price.source]}`
                    : isLoading ? 'Cargando…' : 'Sin precio'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm tabular-nums text-gray-900 dark:text-white">
                  {price ? formatMoney(price.pricePerGallon) : '—'}
                </span>
                <button
                  type="button"
                  onClick={() => { setError(null); setEditing(type); }}
                  disabled={isLoading}
                  aria-label={`Editar precio de ${FUEL_LABELS[type]}`}
                  className={btnLink}
                >
                  Editar
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {editing && (
        <Modal title={`Precio de ${FUEL_LABELS[editing]}`} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            <ErrorBanner message={error} />
            <PriceForm
              price={prices.find((p) => p.fuelType === editing)?.pricePerGallon}
              onSubmit={save}
              onCancel={() => setEditing(null)}
              loading={isPending}
            />
          </div>
        </Modal>
      )}
    </section>
  );
}
