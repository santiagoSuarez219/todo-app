import { Link } from 'react-router-dom';
import { formatMoney } from '../../lib/savings';
import { FUEL_LABELS, cardCls, formatNumber } from '../../lib/vehicles';
import type { Vehicle, VehicleMonthlySummary } from '../../types';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="text-right tabular-nums text-gray-900 dark:text-white">{value}</dd>
    </div>
  );
}

export function VehicleCard({ vehicle, summary }: { vehicle: Vehicle; summary?: VehicleMonthlySummary }) {
  return (
    <Link
      to={`/vehicles/${vehicle.id}`}
      className={`${cardCls} block p-5 hover:shadow-md hover:border-blue-300 dark:hover:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-300 transition-all`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white break-words">{vehicle.name}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {vehicle.plate ? `${vehicle.plate} · ` : ''}{FUEL_LABELS[vehicle.fuelType]}
          </p>
        </div>
        {!vehicle.isActive && (
          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
            Archivado
          </span>
        )}
      </div>

      <dl className="mt-3 space-y-1 text-xs">
        <Row label="Trancón / flujo libre" value={`${formatNumber(vehicle.cityKmPerGallon)} / ${formatNumber(vehicle.highwayKmPerGallon)} km/gal`} />
        <Row label="Odómetro actual" value={vehicle.currentOdometer != null ? `${formatNumber(vehicle.currentOdometer, 0)} km` : '—'} />
        <Row label="Desgaste por km" value={formatMoney(vehicle.wearCostPerKm)} />
      </dl>

      {summary && (
        <dl className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 space-y-1 text-xs">
          <Row label={`Trayectos del mes (${summary.trips.count})`} value={`${formatNumber(summary.trips.distanceKm)} km`} />
          <Row label="Estimado (trayectos)" value={formatMoney(summary.trips.estimatedCost)} />
          <Row label="Real ejecutado" value={formatMoney(summary.real.executedTotal)} />
          <Row label="Pendiente planeado" value={formatMoney(summary.real.plannedPendingTotal)} />
        </dl>
      )}
    </Link>
  );
}
