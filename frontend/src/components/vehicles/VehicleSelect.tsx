import type { SelectHTMLAttributes, Ref } from 'react';
import { useVehicles } from '../../hooks/vehicles/useVehicles';

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  ref?: Ref<HTMLSelectElement>;
  /** Asignación actual: se muestra aunque el vehículo esté archivado. */
  current?: { id: string; name: string } | null;
}

/** Selector "Vehículo" de los formularios de gasto (solo vehículos activos). */
export function VehicleSelect({ current, ...props }: Props) {
  const { data: vehicles = [] } = useVehicles();
  const missing = current && !vehicles.some((v) => v.id === current.id) ? current : null;
  return (
    <select aria-label="Vehículo" {...props}>
      <option value="">Sin vehículo</option>
      {missing && <option value={missing.id}>{missing.name}</option>}
      {vehicles.map((v) => (
        <option key={v.id} value={v.id}>{v.name}</option>
      ))}
    </select>
  );
}
