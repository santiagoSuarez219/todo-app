import { useState } from 'react';
import Modal from '../../components/Modal';
import EmptyState from '../../components/EmptyState';
import MonthNavigator from '../../components/schedule/MonthNavigator';
import { FuelPricesPanel } from '../../components/vehicles/FuelPricesPanel';
import { VehicleCard } from '../../components/vehicles/VehicleCard';
import { VehicleForm } from '../../components/vehicles/VehicleForm';
import { ErrorBanner } from '../../components/vehicles/formParts';
import { useCreateVehicle, useVehicles, useVehicleSummaries } from '../../hooks/vehicles/useVehicles';
import { btnPrimary, errorMessage } from '../../lib/vehicles';
import type { CreateVehicleDto } from '../../types';

export default function VehiclesView() {
  const [period, setPeriod] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [includeInactive, setIncludeInactive] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: vehicles = [], isLoading, isError } = useVehicles(includeInactive);
  const { data: summaries = [] } = useVehicleSummaries(period.year, period.month);
  const { mutateAsync: createVehicle, isPending } = useCreateVehicle();

  async function create(dto: CreateVehicleDto) {
    try {
      setError(null);
      await createVehicle(dto);
      setCreating(false);
    } catch (err) {
      setError(errorMessage(err, 'No se pudo crear el vehículo'));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Vehículos</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Costo estimado de tus trayectos y gasto real.</p>
        </div>
        <button type="button" onClick={() => { setError(null); setCreating(true); }} className={btnPrimary}>
          Nuevo vehículo
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <MonthNavigator year={period.year} month={period.month} onChange={(year, month) => setPeriod({ year, month })} />
        <label className="flex items-center gap-2 min-h-11 sm:min-h-0 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} className="rounded border-gray-300 dark:border-gray-600" />
          Mostrar archivados
        </label>
      </div>

      {isLoading && <p className="text-sm text-gray-400 dark:text-gray-500">Cargando…</p>}
      {isError && <p className="text-sm text-red-600 dark:text-red-400">Error al cargar los vehículos.</p>}
      {!isLoading && !isError && vehicles.length === 0 && <EmptyState message="Aún no tienes vehículos." />}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {vehicles.map((vehicle) => (
          <VehicleCard key={vehicle.id} vehicle={vehicle} summary={summaries.find((s) => s.vehicle.id === vehicle.id)} />
        ))}
      </div>

      <FuelPricesPanel />

      {creating && (
        <Modal title="Nuevo vehículo" onClose={() => setCreating(false)}>
          <div className="space-y-4">
            <ErrorBanner message={error} />
            <VehicleForm onSubmit={create} onCancel={() => setCreating(false)} loading={isPending} />
          </div>
        </Modal>
      )}
    </div>
  );
}
