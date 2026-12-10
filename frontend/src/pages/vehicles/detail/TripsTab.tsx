import { RecordList } from './RecordList';
import { TripForm } from '../../../components/vehicles/TripForm';
import { useTripMutations, useTrips } from '../../../hooks/vehicles/useVehicleRecords';
import { formatDate, formatMoney } from '../../../lib/savings';
import { formatNumber } from '../../../lib/vehicles';
import type { Period } from './period';

export function TripsTab({ vehicleId, period, onSaved }: { vehicleId: string; period: Period; onSaved: (date: string) => void }) {
  const { data = [], isLoading, isError } = useTrips(vehicleId, period.year, period.month);
  const { create, update, remove } = useTripMutations(vehicleId);

  return (
    <RecordList
      title="Trayectos del mes"
      addLabel="Registrar trayecto"
      noun="trayecto"
      emptyMessage="No hay trayectos en este mes."
      items={data}
      isLoading={isLoading}
      isError={isError}
      itemName={(t) => t.description}
      renderItem={(t) => {
        const extras = (t.tollsAmount ?? 0) + (t.parkingAmount ?? 0);
        return (
          <>
            <p className="text-sm text-gray-900 dark:text-white">{t.description}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {formatDate(t.date)} · {formatNumber(t.distanceKm)} km
              {t.durationMinutes != null ? ` · ${t.durationMinutes} min` : ' · sin duración'}
              {t.origin || t.destination ? ` · ${t.origin ?? '—'} → ${t.destination ?? '—'}` : ''}
            </p>
            <p className="text-sm tabular-nums text-gray-900 dark:text-white mt-1">
              {formatMoney(t.estimatedCost)}
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {' '}estimado (combustible {formatMoney(t.fuelCost)} + desgaste {formatMoney(t.wearCost)})
              </span>
            </p>
            {extras > 0 && (
              <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">Peajes y parqueadero: {formatMoney(extras)}</p>
            )}
          </>
        );
      }}
      renderForm={(trip, { close, run }) =>
        trip ? (
          <TripForm
            trip={trip}
            onCancel={close}
            loading={update.isPending}
            onSubmit={(dto) =>
              run(async () => {
                if (Object.keys(dto).length === 0) return;
                await update.mutateAsync({ id: trip.id, dto });
                onSaved(dto.date ?? trip.date);
              })
            }
          />
        ) : (
          <TripForm
            onCancel={close}
            loading={create.isPending}
            onSubmit={(dto) =>
              run(async () => {
                await create.mutateAsync(dto);
                onSaved(dto.date);
              })
            }
          />
        )
      }
      onDelete={(id) => remove.mutateAsync(id)}
      deleteMessage="Si tiene gasto de peajes y parqueadero, también se elimina."
      deleting={remove.isPending}
    />
  );
}
