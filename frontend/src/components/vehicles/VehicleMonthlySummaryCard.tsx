import { formatMoney } from '../../lib/savings';
import { cardCls, formatNumber } from '../../lib/vehicles';
import type { VehicleMonthlySummary } from '../../types';

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'font-semibold pt-2 border-t border-gray-100 dark:border-gray-700' : ''}`}>
      <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="text-right tabular-nums text-gray-900 dark:text-white">{value}</dd>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={`${cardCls} p-4`}>
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">{title}</h3>
      <dl className="space-y-2 text-xs sm:text-sm">{children}</dl>
    </section>
  );
}

export function VehicleMonthlySummaryCard({ summary }: { summary: VehicleMonthlySummary }) {
  const { trips, real, estimatedVsRealVariable: compare } = summary;
  const planned = (p: { plannedTotal: number; executedTotal: number }) =>
    `${formatMoney(p.executedTotal)} (plan ${formatMoney(p.plannedTotal)})`;

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Block title="Estimado (trayectos)">
        <Row label="Trayectos" value={String(trips.count)} />
        <Row label="Distancia" value={`${formatNumber(trips.distanceKm)} km`} />
        <Row label="Combustible" value={formatMoney(trips.estimatedFuelCost)} />
        <Row label="Desgaste" value={formatMoney(trips.estimatedWearCost)} />
        <Row label="Total estimado" value={formatMoney(trips.estimatedCost)} strong />
      </Block>
      <Block title="Real (gastos del presupuesto)">
        <Row label={`Tanqueos (${real.refuels.count} · ${formatNumber(real.refuels.gallons, 3)} gal)`} value={formatMoney(real.refuels.total)} />
        <Row label={`Mantenimiento (${real.maintenance.count})`} value={formatMoney(real.maintenance.total)} />
        <Row label="Peajes y parqueadero" value={formatMoney(real.tripExtras.total)} />
        <Row label="Fijos: ejecutado" value={planned(real.fixed)} />
        <Row label="Cuotas del crédito: ejecutado" value={planned(real.debtInstallments)} />
        <Row label="Total ejecutado" value={formatMoney(real.executedTotal)} strong />
        <Row label="Planeado sin ejecutar" value={formatMoney(real.plannedPendingTotal)} />
      </Block>
      <div className="lg:col-span-2">
        <Block title="Estimado vs real (variable)">
          <Row label="Estimado" value={formatMoney(compare.estimated)} />
          <Row label="Real (tanqueos + mantenimiento + peajes)" value={formatMoney(compare.real)} />
          <Row label="Diferencia (real − estimado)" value={formatMoney(compare.difference)} strong />
          <Row label="Costo variable real por km" value={summary.realVariableCostPerKm != null ? formatMoney(summary.realVariableCostPerKm) : '—'} />
          <Row label="Rendimiento real" value={summary.realKmPerGallon != null ? `${formatNumber(summary.realKmPerGallon)} km/gal` : '—'} />
        </Block>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
          Es normal que difieran: el desgaste estimado se reparte por cada kilómetro recorrido, mientras el
          mantenimiento real llega en pagos grandes y esporádicos, y la gasolina se paga al tanquear, no al
          recorrer. El estimado tampoco incluye peajes ni parqueadero.
        </p>
      </div>
    </div>
  );
}
