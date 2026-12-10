import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ConfirmDialog from '../../../components/ConfirmDialog';
import { VehicleForm } from '../../../components/vehicles/VehicleForm';
import { ErrorBanner } from '../../../components/vehicles/formParts';
import { useDeleteVehicle, useUpdateVehicle } from '../../../hooks/vehicles/useVehicles';
import { btnSecondary, cardCls, errorMessage } from '../../../lib/vehicles';
import type { UpdateVehicleDto, Vehicle } from '../../../types';

export function SettingsTab({ vehicle }: { vehicle: Vehicle }) {
  const navigate = useNavigate();
  const update = useUpdateVehicle();
  const remove = useDeleteVehicle();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Remonta el formulario con los datos guardados (o al cancelar).
  const [formKey, setFormKey] = useState(0);

  async function save(dto: UpdateVehicleDto) {
    if (Object.keys(dto).length === 0) return;
    try {
      setError(null);
      setSaved(false);
      await update.mutateAsync({ id: vehicle.id, dto });
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err, 'No se pudo actualizar el vehículo'));
    }
  }

  async function destroy() {
    try {
      setError(null);
      await remove.mutateAsync(vehicle.id);
      navigate('/vehicles');
    } catch (err) {
      setError(errorMessage(err, 'No se pudo eliminar el vehículo'));
      setConfirmDelete(false);
    }
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <ErrorBanner message={error} />
      {saved && <p role="status" className="text-sm text-green-700 dark:text-green-400">Cambios guardados.</p>}
      <section className={`${cardCls} p-4`}>
        <VehicleForm
          key={`${vehicle.updatedAt}-${formKey}`}
          vehicle={vehicle}
          onSubmit={save}
          onCancel={() => { setError(null); setSaved(false); setFormKey((k) => k + 1); }}
          loading={update.isPending}
        />
      </section>
      <section className={`${cardCls} p-4 space-y-3`}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Archivar o eliminar</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Archivar lo oculta de la lista y de los selectores sin perder datos. Eliminar es definitivo.
        </p>
        <div className="flex gap-3 flex-wrap">
          <button type="button" onClick={() => save({ isActive: !vehicle.isActive })} disabled={update.isPending} className={btnSecondary}>
            {vehicle.isActive ? 'Archivar' : 'Reactivar'}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-11 sm:min-h-0 px-4 py-2 text-sm font-medium rounded-lg bg-red-600 dark:bg-red-700 text-white hover:bg-red-700 dark:hover:bg-red-600 transition-colors"
          >
            Eliminar vehículo
          </button>
        </div>
      </section>
      <ConfirmDialog
        open={confirmDelete}
        title="Eliminar vehículo"
        message={`Se eliminan "${vehicle.name}" y sus trayectos, tanqueos, catálogo y mantenimientos. Los gastos siguen en el presupuesto, sin vehículo. Esta acción no se puede deshacer.`}
        onConfirm={destroy}
        onCancel={() => setConfirmDelete(false)}
        loading={remove.isPending}
      />
    </div>
  );
}
