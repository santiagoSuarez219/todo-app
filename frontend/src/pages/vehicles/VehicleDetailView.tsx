import { useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import MonthNavigator from '../../components/schedule/MonthNavigator';
import { TripCostCalculator } from '../../components/vehicles/TripCostCalculator';
import { VehicleMonthlySummaryCard } from '../../components/vehicles/VehicleMonthlySummaryCard';
import { useVehicle, useVehicleSummary } from '../../hooks/vehicles/useVehicles';
import { FUEL_LABELS } from '../../lib/vehicles';
import { MaintenanceTab } from './detail/MaintenanceTab';
import { RefuelsTab } from './detail/RefuelsTab';
import { SettingsTab } from './detail/SettingsTab';
import { TripsTab } from './detail/TripsTab';
import type { Period } from './detail/period';

const TABS = [
  { id: 'summary', label: 'Resumen' },
  { id: 'trips', label: 'Trayectos' },
  { id: 'refuels', label: 'Tanqueos' },
  { id: 'maintenance', label: 'Mantenimiento' },
  { id: 'settings', label: 'Configuración' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function Summary({ vehicleId, period }: { vehicleId: string; period: Period }) {
  const { data, isLoading, isError } = useVehicleSummary(vehicleId, period.year, period.month);
  if (isLoading) return <p className="text-sm text-gray-400 dark:text-gray-500">Cargando resumen…</p>;
  if (isError || !data) return <p className="text-sm text-red-600 dark:text-red-400">Error al cargar el resumen.</p>;
  return <VehicleMonthlySummaryCard summary={data} />;
}

export default function VehicleDetailView() {
  const { id } = useParams<{ id: string }>();
  const { data: vehicle, isLoading, isError } = useVehicle(id!);
  const [tab, setTab] = useState<TabId>('summary');
  const [period, setPeriod] = useState<Period>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  /** Salta al mes del registro guardado para que quede a la vista. */
  function showDate(date: string) {
    const [year, month] = date.split('-').map(Number);
    setPeriod({ year, month });
  }

  function onTabKey(e: KeyboardEvent) {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const index = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(index + delta + TABS.length) % TABS.length].id;
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  if (isLoading) return <p className="text-sm text-gray-400 dark:text-gray-500">Cargando…</p>;
  if (isError || !vehicle) {
    return (
      <p className="text-sm text-red-600 dark:text-red-400">
        Error al cargar el vehículo. <Link to="/vehicles" className="underline">Volver</Link>
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to="/vehicles" className="inline-block py-1 text-xs text-blue-700 dark:text-blue-400 hover:underline">← Vehículos</Link>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white break-words">{vehicle.name}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {vehicle.plate ? `${vehicle.plate} · ` : ''}{FUEL_LABELS[vehicle.fuelType]}
          {vehicle.isActive ? '' : ' · Archivado'}
        </p>
      </div>

      <div role="tablist" aria-label="Secciones del vehículo" onKeyDown={onTabKey} className="flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-700">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls="vehicle-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={`min-h-11 sm:min-h-0 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.id
                ? 'border-blue-700 dark:border-blue-500 text-blue-700 dark:text-blue-400'
                : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id="vehicle-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="space-y-4">
        {tab === 'summary' && <TripCostCalculator vehicle={vehicle} onSaved={showDate} />}
        {tab !== 'settings' && (
          <MonthNavigator year={period.year} month={period.month} onChange={(year, month) => setPeriod({ year, month })} />
        )}
        {tab === 'summary' && <Summary vehicleId={vehicle.id} period={period} />}
        {tab === 'trips' && <TripsTab vehicleId={vehicle.id} period={period} onSaved={showDate} />}
        {tab === 'refuels' && <RefuelsTab vehicleId={vehicle.id} period={period} onSaved={showDate} />}
        {tab === 'maintenance' && <MaintenanceTab vehicle={vehicle} period={period} onSaved={showDate} />}
        {tab === 'settings' && <SettingsTab vehicle={vehicle} />}
      </div>
    </div>
  );
}
