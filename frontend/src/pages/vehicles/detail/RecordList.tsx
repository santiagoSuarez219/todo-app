import { useState, type ReactNode } from 'react';
import Modal from '../../../components/Modal';
import ConfirmDialog from '../../../components/ConfirmDialog';
import { ErrorBanner } from '../../../components/vehicles/formParts';
import { btnDanger, btnLink, btnPrimary, cardCls, errorMessage } from '../../../lib/vehicles';

interface FormHelpers {
  close: () => void;
  /** Ejecuta la mutación: cierra el modal si sale bien o muestra el error. */
  run: (action: () => Promise<unknown>) => Promise<void>;
}

interface Props<T extends { id: string }> {
  title: string;
  addLabel: string;
  noun: string;
  emptyMessage: string;
  items: T[];
  isLoading: boolean;
  isError: boolean;
  /** Texto accesible del registro (botones y confirmación). */
  itemName: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  renderForm: (item: T | undefined, helpers: FormHelpers) => ReactNode;
  extraActions?: (item: T) => ReactNode;
  onDelete: (id: string) => Promise<unknown>;
  deleteMessage: string;
  deleting: boolean;
}

/** Lista apilada (sin tabla, sin scroll horizontal) con alta, edición y borrado. */
export function RecordList<T extends { id: string }>(props: Props<T>) {
  const { items, noun } = props;
  const [form, setForm] = useState<{ item?: T } | null>(null);
  const [toDelete, setToDelete] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function open(item?: T) {
    setError(null);
    setForm({ item });
  }

  async function run(action: () => Promise<unknown>) {
    try {
      setError(null);
      await action();
      setForm(null);
    } catch (err) {
      setError(errorMessage(err, `No se pudo guardar el ${noun}`));
    }
  }

  async function confirmDelete() {
    try {
      setDeleteError(null);
      await props.onDelete(toDelete!.id);
    } catch (err) {
      setDeleteError(errorMessage(err, `No se pudo eliminar el ${noun}`));
    } finally {
      setToDelete(null);
    }
  }

  return (
    <section className={cardCls}>
      <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{props.title}</h2>
        <button type="button" onClick={() => open()} className={btnPrimary}>{props.addLabel}</button>
      </div>
      {deleteError && <div className="px-4 pt-3"><ErrorBanner message={deleteError} /></div>}
      {props.isLoading ? (
        <p className="px-4 py-6 text-sm text-center text-gray-400 dark:text-gray-500">Cargando…</p>
      ) : props.isError ? (
        <p className="px-4 py-6 text-sm text-center text-red-600 dark:text-red-400">Error al cargar.</p>
      ) : items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-center text-gray-400 dark:text-gray-500">{props.emptyMessage}</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
          {items.map((item) => (
            <li key={item.id} className="px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1 break-words">{props.renderItem(item)}</div>
              <div className="flex items-center gap-1 justify-end shrink-0">
                {props.extraActions?.(item)}
                <button type="button" onClick={() => open(item)} aria-label={`Editar ${props.itemName(item)}`} className={btnLink}>
                  Editar
                </button>
                <button type="button" onClick={() => setToDelete(item)} aria-label={`Eliminar ${props.itemName(item)}`} className={btnDanger}>
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <Modal title={form.item ? `Editar ${noun}` : `Nuevo ${noun}`} onClose={() => setForm(null)}>
          <div className="space-y-4">
            <ErrorBanner message={error} />
            {props.renderForm(form.item, { close: () => setForm(null), run })}
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title={`Eliminar ${noun}`}
        message={toDelete ? `¿Eliminar "${props.itemName(toDelete)}"? ${props.deleteMessage}` : ''}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
        loading={props.deleting}
      />
    </section>
  );
}
