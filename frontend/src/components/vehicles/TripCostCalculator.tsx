import { useState } from 'react';
import Modal from '../Modal';
import { ErrorBanner, Field } from './formParts';
import { TripForm } from './TripForm';
import { useDebounce } from '../../hooks/useDebounce';
import { useTripEstimate } from '../../hooks/vehicles/useVehicles';
import { useUpsertFuelPrice } from '../../hooks/vehicles/useFuelPrices';
import { useTripMutations } from '../../hooks/vehicles/useVehicleRecords';
import { formatMoney } from '../../lib/savings';
import { btnPrimary, btnSecondary, cardCls, errorMessage, formatNumber, inputCls } from '../../lib/vehicles';
import type { CreateTripDto, SpeedBand, TripEstimateDto, TripWarning, Vehicle } from '../../types';

const BAND_LABELS: Record<SpeedBand, string> = {
  congested: 'Trancón (rendimiento de ciudad)',
  mixed: 'Tráfico mixto',
  free_flow: 'Flujo libre (rendimiento de carretera)',
  unknown: 'Desconocida',
};

const WARNING_LABELS: Record<TripWarning, string> = {
  NO_DURATION: 'Falta la duración: se asume trancón.',
  EMPTY_MAINTENANCE_CATALOG: 'El catálogo de mantenimiento está vacío: el desgaste es $0.',
  NO_FUEL_PRICE: 'No hay precio para este combustible: escribe uno para calcular el costo.',
};

function buildInput(km: string, minutes: string, price: string): TripEstimateDto | null {
  const distanceKm = Number(km);
  const duration = minutes === '' ? undefined : Number(minutes);
  if (!(distanceKm > 0)) return null;
  if (duration !== undefined && !(Number.isInteger(duration) && duration >= 0)) return null;
  return {
    distanceKm,
    ...(duration !== undefined ? { durationMinutes: duration } : {}),
    ...(Number(price) > 0 ? { fuelPricePerGallon: Number(price) } : {}),
  };
}

function Result({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className={`tabular-nums text-gray-900 dark:text-white ${strong ? 'text-lg font-semibold' : 'text-sm'}`}>{value}</dd>
    </div>
  );
}

export function TripCostCalculator({ vehicle, onSaved }: { vehicle: Vehicle; onSaved: (date: string) => void }) {
  const [km, setKm] = useState('');
  const [minutes, setMinutes] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Trayecto en espera de que se confirme el precio escrito a mano.
  const [pending, setPending] = useState<{ dto: CreateTripDto; price: number } | null>(null);
  const upsertPrice = useUpsertFuelPrice();
  const debouncedKm = useDebounce(km);
  const debouncedMinutes = useDebounce(minutes);
  const debouncedPrice = useDebounce(price);

  // El precio manual solo aplica cuando el vehículo no tiene precio vigente.
  const needsPrice = vehicle.currentFuelPrice == null;
  const input = buildInput(debouncedKm, debouncedMinutes, needsPrice ? debouncedPrice : '');
  const { data, error } = useTripEstimate(vehicle.id, input);
  const estimate = input ? data : undefined;
  const { create } = useTripMutations(vehicle.id);

  const kmError = km !== '' && !(Number(km) > 0) ? 'Los kilómetros deben ser mayores que 0.' : undefined;
  const minutesError =
    minutes !== '' && !(Number.isInteger(Number(minutes)) && Number(minutes) >= 0)
      ? 'Los minutos deben ser un entero desde 0.'
      : undefined;
  const money = (n: number | null) => (n == null ? '—' : formatMoney(n));

  const manualPrice = needsPrice && Number(price) > 0 ? Number(price) : null;

  async function save(dto: CreateTripDto) {
    if (manualPrice != null) {
      setPending({ dto, price: manualPrice });
      return;
    }
    await createTrip(dto);
  }

  async function registerPriceAndSave() {
    if (!pending) return;
    try {
      setSaveError(null);
      await upsertPrice.mutateAsync({ fuelType: vehicle.fuelType, dto: { pricePerGallon: pending.price } });
    } catch (err) {
      setSaveError(errorMessage(err, 'No se pudo registrar el precio'));
      return;
    }
    await createTrip(pending.dto);
    setPending(null);
  }

  async function createTrip(dto: CreateTripDto) {
    try {
      setSaveError(null);
      await create.mutateAsync(dto);
      setSaving(false);
      setSaved(true);
      onSaved(dto.date);
    } catch (err) {
      setSaveError(errorMessage(err, 'No se pudo guardar el trayecto'));
    }
  }

  return (
    <section className={`${cardCls} p-4 space-y-3`}>
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Calculadora de costo</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Field label="Distancia (km)" error={kmError}>
          <input type="number" inputMode="decimal" step="0.01" min="0" value={km} onChange={(e) => { setKm(e.target.value); setSaved(false); }} className={inputCls} />
        </Field>
        <Field label="Duración (min)" error={minutesError}>
          <input type="number" inputMode="numeric" min="0" value={minutes} onChange={(e) => { setMinutes(e.target.value); setSaved(false); }} className={inputCls} />
        </Field>
        {needsPrice && (
          <Field label="Precio por galón" hint="Solo para este cálculo.">
            <input type="number" inputMode="decimal" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
          </Field>
        )}
      </div>

      {error && input && <ErrorBanner message={errorMessage(error, 'No se pudo calcular')} />}

      <div aria-live="polite">
        {estimate ? (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Result label="Costo estimado" value={money(estimate.estimatedCost)} strong />
              <Result label="Combustible" value={money(estimate.fuelCost)} />
              <Result label="Desgaste" value={money(estimate.wearCost)} />
              <Result label="Costo por km" value={money(estimate.costPerKm)} />
              <Result label="Velocidad promedio" value={estimate.avgSpeedKmh != null ? `${formatNumber(estimate.avgSpeedKmh)} km/h` : '—'} />
              <Result label="Rendimiento efectivo" value={`${formatNumber(estimate.effectiveKmPerGallon)} km/gal`} />
              <Result label="Galones" value={formatNumber(estimate.gallons, 3)} />
              <Result label="Banda" value={BAND_LABELS[estimate.speedBand]} />
            </dl>
            {estimate.warnings.length > 0 && (
              <ul className="text-xs text-yellow-700 dark:text-yellow-400 space-y-1">
                {estimate.warnings.map((w) => <li key={w}>{WARNING_LABELS[w]}</li>)}
              </ul>
            )}
          </div>
        ) : (
          <p className="text-xs text-gray-500 dark:text-gray-400">Escribe la distancia para ver el costo. No se guarda nada.</p>
        )}
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button type="button" onClick={() => { setSaveError(null); setPending(null); setSaving(true); }} disabled={!estimate || (needsPrice && manualPrice == null)} className={btnPrimary}>
          Guardar como trayecto
        </button>
        {needsPrice && manualPrice == null && (
          <p className="text-xs text-gray-500 dark:text-gray-400">Para guardar, escribe el precio por galón.</p>
        )}
        {saved && <p role="status" className="text-xs text-green-700 dark:text-green-400">Trayecto guardado.</p>}
      </div>

      {saving && input && (
        <Modal title="Guardar trayecto" onClose={() => setSaving(false)}>
          <div className="space-y-4">
            <ErrorBanner message={saveError} />
            {pending && (
              <div className="space-y-3">
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  No hay precio registrado para {vehicle.fuelType}. ¿Registrar {formatMoney(pending.price)} por galón como precio vigente y guardar el trayecto? El precio aplica a todos los vehículos de ese combustible.
                </p>
                <div className="flex justify-end gap-3">
                  <button type="button" onClick={() => setPending(null)} className={btnSecondary}>Volver</button>
                  <button type="button" onClick={registerPriceAndSave} disabled={upsertPrice.isPending || create.isPending} className={btnPrimary}>
                    Registrar y guardar
                  </button>
                </div>
              </div>
            )}
            {/* Oculto (no desmontado) para no perder lo escrito. */}
            <div className={pending ? 'hidden' : undefined}>
              <TripForm defaults={input} onSubmit={save} onCancel={() => setSaving(false)} loading={create.isPending} />
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
