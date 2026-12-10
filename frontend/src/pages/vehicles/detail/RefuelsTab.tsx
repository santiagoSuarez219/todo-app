import { RecordList } from './RecordList';
import { RefuelForm } from '../../../components/vehicles/RefuelForm';
import { useRefuelMutations, useRefuels } from '../../../hooks/vehicles/useVehicleRecords';
import { formatDate, formatMoney } from '../../../lib/savings';
import { formatNumber } from '../../../lib/vehicles';
import type { Period } from './period';

export function RefuelsTab({ vehicleId, period, onSaved }: { vehicleId: string; period: Period; onSaved: (date: string) => void }) {
  const { data = [], isLoading, isError } = useRefuels(vehicleId, period.year, period.month);
  const { create, update, remove } = useRefuelMutations(vehicleId);

  return (
    <RecordList
      title="Tanqueos del mes"
      addLabel="Registrar tanqueo"
      noun="tanqueo"
      emptyMessage="No hay tanqueos en este mes."
      items={data}
      isLoading={isLoading}
      isError={isError}
      itemName={(r) => `tanqueo del ${formatDate(r.date)}`}
      renderItem={(r) => (
        <>
          <p className="text-sm tabular-nums text-gray-900 dark:text-white">
            {formatMoney(r.totalAmount)} · {formatNumber(r.gallons, 3)} gal
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {formatDate(r.date)} · {formatNumber(r.odometer, 0)} km · {formatMoney(r.pricePerGallon)}/gal
            {r.isFullTank ? ' · lleno' : ' · parcial'}
            {r.station ? ` · ${r.station}` : ''}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Rendimiento real: {r.realKmPerGallon != null ? `${formatNumber(r.realKmPerGallon)} km/gal` : '—'}
            {!r.expenseId && ' · sin gasto vinculado'}
          </p>
        </>
      )}
      renderForm={(refuel, { close, run }) =>
        refuel ? (
          <RefuelForm
            refuel={refuel}
            onCancel={close}
            loading={update.isPending}
            onSubmit={(dto) =>
              run(async () => {
                if (Object.keys(dto).length === 0) return;
                await update.mutateAsync({ id: refuel.id, dto });
                onSaved(dto.date ?? refuel.date);
              })
            }
          />
        ) : (
          <RefuelForm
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
      deleteMessage="También se elimina su gasto del presupuesto."
      deleting={remove.isPending}
    />
  );
}
