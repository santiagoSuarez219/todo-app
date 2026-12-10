import { RecordList } from './RecordList';
import { ErrorBanner } from '../../../components/vehicles/formParts';
import { MaintenanceItemForm } from '../../../components/vehicles/MaintenanceItemForm';
import { MaintenanceRecordForm } from '../../../components/vehicles/MaintenanceRecordForm';
import {
  useMaintenanceItemMutations,
  useMaintenanceItems,
  useMaintenanceRecordMutations,
  useMaintenanceRecords,
} from '../../../hooks/vehicles/useVehicleRecords';
import { formatDate, formatMoney } from '../../../lib/savings';
import { btnLink, errorMessage, formatNumber } from '../../../lib/vehicles';
import type { Vehicle } from '../../../types';
import type { Period } from './period';

export function MaintenanceTab({ vehicle, period, onSaved }: { vehicle: Vehicle; period: Period; onSaved: (date: string) => void }) {
  const items = useMaintenanceItems(vehicle.id);
  const records = useMaintenanceRecords(vehicle.id, period.year, period.month);
  const itemMutations = useMaintenanceItemMutations(vehicle.id);
  const recordMutations = useMaintenanceRecordMutations(vehicle.id);
  const catalog = items.data ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-700 dark:text-gray-300">
        Desgaste por km: <strong className="tabular-nums text-gray-900 dark:text-white">{formatMoney(vehicle.wearCostPerKm)}</strong>
      </p>
      {itemMutations.update.error && (
        <ErrorBanner message={errorMessage(itemMutations.update.error, 'No se pudo actualizar el ítem')} />
      )}

      <RecordList
        title="Catálogo de mantenimiento"
        addLabel="Agregar ítem"
        noun="ítem"
        emptyMessage="Sin ítems: el desgaste estimado es $0."
        items={catalog}
        isLoading={items.isLoading}
        isError={items.isError}
        itemName={(i) => i.name}
        renderItem={(i) => (
          <div className={i.isActive ? '' : 'opacity-60'}>
            <p className="text-sm text-gray-900 dark:text-white">{i.name}{i.isActive ? '' : ' (inactivo)'}</p>
            <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
              {formatMoney(i.price)} cada {formatNumber(i.intervalKm, 0)} km · {formatMoney(i.price / i.intervalKm)}/km
            </p>
          </div>
        )}
        extraActions={(i) => (
          <button
            type="button"
            onClick={() => itemMutations.update.mutate({ id: i.id, dto: { isActive: !i.isActive } })}
            disabled={itemMutations.update.isPending}
            aria-label={`${i.isActive ? 'Desactivar' : 'Activar'} ${i.name}`}
            className={btnLink}
          >
            {i.isActive ? 'Desactivar' : 'Activar'}
          </button>
        )}
        renderForm={(item, { close, run }) =>
          item ? (
            <MaintenanceItemForm
              item={item}
              onCancel={close}
              loading={itemMutations.update.isPending}
              onSubmit={(dto) =>
                run(async () => {
                  if (Object.keys(dto).length > 0) await itemMutations.update.mutateAsync({ id: item.id, dto });
                })
              }
            />
          ) : (
            <MaintenanceItemForm
              onCancel={close}
              loading={itemMutations.create.isPending}
              onSubmit={(dto) => run(() => itemMutations.create.mutateAsync(dto))}
            />
          )
        }
        onDelete={(id) => itemMutations.remove.mutateAsync(id)}
        deleteMessage="Los mantenimientos ya registrados se conservan."
        deleting={itemMutations.remove.isPending}
      />

      <RecordList
        title="Mantenimientos realizados en el mes"
        addLabel="Registrar mantenimiento"
        noun="mantenimiento"
        emptyMessage="No hay mantenimientos en este mes."
        items={records.data ?? []}
        isLoading={records.isLoading}
        isError={records.isError}
        itemName={(r) => r.description}
        renderItem={(r) => (
          <>
            <p className="text-sm text-gray-900 dark:text-white">{r.description}</p>
            <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
              {formatDate(r.date)} · {formatMoney(r.amount)}
              {r.odometer != null ? ` · ${formatNumber(r.odometer, 0)} km` : ''}
              {!r.expenseId && ' · sin gasto vinculado'}
            </p>
          </>
        )}
        renderForm={(record, { close, run }) =>
          record ? (
            <MaintenanceRecordForm
              record={record}
              items={catalog}
              onCancel={close}
              loading={recordMutations.update.isPending}
              onSubmit={(dto) =>
                run(async () => {
                  if (Object.keys(dto).length === 0) return;
                  await recordMutations.update.mutateAsync({ id: record.id, dto });
                  onSaved(dto.date ?? record.date);
                })
              }
            />
          ) : (
            <MaintenanceRecordForm
              items={catalog}
              onCancel={close}
              loading={recordMutations.create.isPending}
              onSubmit={(dto) =>
                run(async () => {
                  await recordMutations.create.mutateAsync(dto);
                  onSaved(dto.date);
                })
              }
            />
          )
        }
        onDelete={(id) => recordMutations.remove.mutateAsync(id)}
        deleteMessage="También se elimina su gasto del presupuesto."
        deleting={recordMutations.remove.isPending}
      />
    </div>
  );
}
