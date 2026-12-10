# test-041 — Vehículos: trayectos, calculadora de costo y precios variables

## Datos de prueba
> Recursos creados vía API para ejecutar estos casos. Todo lleva el prefijo
> `[TEST-041]` (nombres y descripciones) para ubicarlos y detectar restos al
> limpiar. Se usan fechas en **2035** (sin datos reales) salvo donde el caso
> indique "mes en curso". Se completa al montar los datos; la tabla va vacía
> hasta entonces. Eliminar al cerrar la ronda en orden inverso: gastos, vehículos
> (borra trayectos, tanqueos, catálogo y registros), deuda, presupuestos.
>
> **Precios de combustible (`fuel_prices`) son GLOBALES por tipo** y no tienen
> endpoint de borrado: antes de empezar, anotar el precio vigente de
> `corriente`, `extra` y `diesel` (`GET /fuel-prices`) y, al limpiar, volver a
> dejarlos con esos valores desde la UI/`PUT /fuel-prices/:fuelType`. Si un tipo
> no tenía precio, anotarlo como "sin precio" (no se puede borrar por API:
> reportarlo al usuario, nunca borrarlo directo en BD sin confirmación). Usar
> `diesel` para las pruebas (y `extra` como tipo "sin precio" si lo estaba).
>
> **Ojo con los presupuestos auto-creados:** tanqueos, mantenimientos y peajes
> crean el presupuesto del mes si falta. Al limpiar, consultar
> `GET /finances/budgets?year=2035` y borrar **todos** los que no existían
> antes de la ronda; el borrado arrastra sus gastos.
>
> Antes de empezar: anotar los presupuestos de 2035 que ya existen (deberían ser
> ninguno) y los precios iniciales de combustible.

| Recurso | Endpoint de creación | Identificador | Eliminado |
|---------|----------------------|---------------|-----------|
| Precios iniciales de `corriente` / `extra` / `diesel` (a restaurar) | `GET /fuel-prices` | — | ✅ (rama borrada) |
| Vehículo base "[TEST-041] Carro" diesel, Ec 30, Eh 50 (TC-002…018) | `POST /vehicles` | — | ✅ (rama borrada) |
| Catálogo del vehículo base: Aceite 200.000/10.000 km y Llantas 1.600.000/40.000 km (TC-005…) | `POST /vehicles/:id/maintenance-items` | — | ✅ (rama borrada) |
| Vehículo "[TEST-041] Sin catálogo" (TC-008) | `POST /vehicles` | — | ✅ (rama borrada) |
| Vehículo "[TEST-041] Para borrar" con trayecto, tanqueo y mantenimiento (TC-019) | `POST /vehicles` y sub-recursos | — | ✅ (rama borrada) |
| Deuda "[TEST-041] Crédito vehículo" 2 cuotas de 400.000 desde 2035-03 (TC-018) | `POST /finances/debts` | — | ✅ (rama borrada) |
| Gasto fijo "[TEST-041] Seguro" planeado 50.000 con `vehicleId` (TC-018) | `POST /finances/expenses` | — | ✅ (rama borrada) |
| Presupuestos de 2035 creados o auto-creados durante la ronda | `POST /finances/budgets` / auto (backend) | — | ✅ (rama borrada) |

**Entorno de pruebas:** backend (`:3003`) y frontend (`:5173`) locales contra la rama de Neon `test-spec-041` (copia de producción, desechable).
**Fecha de la ronda:** 2026-12-10

**Estado inicial:** sin vehículos; sin presupuestos 2033-2035; diésel $16.000 (manual, 2026-12-10); `corriente` y `extra` sin precio. Los datos de cada caso se crean justo antes de ejecutarlo.

## Casos de prueba

> Casos de UI (`TC-041-NNN`) cubren AC-17, AC-18 y los flujos de usuario de
> AC-1…AC-16 visibles en la UI. Los criterios de backend (AC-1 … AC-16) los
> cubren además
> `backend/test/e2e-041-vehiculos-trayectos-y-costos.e2e-spec.ts` y los unit
> `backend/src/vehicles/trip-cost.util.spec.ts` y
> `backend/src/vehicles/refuel-efficiency.util.spec.ts`. AC-19 lo cubren los
> casos `TC-MCP-041-*`.

### TC-041-001 — Entrada "Vehículos" en Sidebar y FinancesDashboard (AC-18)
**Precondición:** Sesión iniciada, spec-041 en marcha.
**Datos de prueba usados:** — (navegación)
**Pasos:**
1. Abrir el menú lateral y revisar el bloque Finanzas.
2. Abrir `/finances` y revisar las tarjetas.
3. Hacer clic en "Vehículos" desde cada lugar.
4. En móvil (ancho ~360px), tocar "Vehículos" en el Tabbar y revisar que el botón + sigue centrado y que ningún rótulo se corta.
**Resultado esperado:** "Vehículos" aparece en el Sidebar (bloque Finanzas) y como tarjeta del dashboard; ambos llevan a `/vehicles`, que se muestra fuera del layout de Finanzas. El Tabbar móvil tiene la entrada "Vehículos", que lleva a `/vehicles`.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Falló al primer intento: en 360 px se montaban los rótulos Backlog/Proyectos/Vehículos del Tabbar. Corregido (Backlog pasó a la mitad izquierda) y aprobado al repetir. El ancho móvil se simuló con un marco de 360 px.

### TC-041-002 — Lista de vehículos y creación de un vehículo (AC-1, AC-17)
**Precondición:** Sin vehículos [TEST-041].
**Datos de prueba usados:** vehículo base
**Pasos:**
1. Abrir `/vehicles`.
2. Pulsar "Nuevo vehículo" y completar nombre `[TEST-041] Carro`, combustible diesel, rendimiento en trancón 30, fluido 50 (dejar umbrales por defecto).
3. Guardar.
**Resultado esperado:** El formulario muestra los umbrales por defecto 15 y 60 km/h. Tras guardar aparece la tarjeta con nombre, combustible, rendimientos, odómetro actual y costo de desgaste por km. Se ven los precios de combustible y el resumen del mes.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Sin observaciones. Detalle menor: cuando un rótulo del formulario ocupa dos líneas, los dos campos de la fila quedan desalineados.

### TC-041-003 — Validaciones del formulario de vehículo (AC-1)
**Precondición:** Vehículo base creado.
**Datos de prueba usados:** vehículo base
**Pasos:**
1. Editar el vehículo: poner velocidad de flujo libre igual o menor que la de trancón.
2. Poner un rendimiento en 0.
3. Corregir los valores y guardar.
**Resultado esperado:** El formulario impide guardar con un mensaje claro en los dos primeros casos (sin petición exitosa); con valores válidos guarda y refleja los cambios.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Mensajes: "Debe ser mayor que la velocidad de trancón" y "Debe ser mayor a 0".

### TC-041-004 — Editar precios de combustible (AC-2)
**Precondición:** Vehículo base (diesel) creado.
**Datos de prueba usados:** precio diesel de prueba 16.000
**Pasos:**
1. En `/vehicles`, abrir el panel de precios.
2. Cambiar el precio de diésel a 16.000 y guardar.
3. Abrir la calculadora del vehículo base.
4. Cambiar luego el precio a 17.000 y revisar de nuevo la calculadora.
**Resultado esperado:** El panel muestra precio, fecha vigente y origen (manual/tanqueo) por tipo. La calculadora usa el precio nuevo de inmediato en todos los vehículos de ese combustible.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Con 17.000 la calculadora pasó de $13.090,91 a $13.909,09.

### TC-041-005 — Catálogo de mantenimiento y desgaste por km (AC-3)
**Precondición:** Vehículo base creado.
**Datos de prueba usados:** Aceite 200.000/10.000 km; Llantas 1.600.000/40.000 km
**Pasos:**
1. En el detalle del vehículo, pestaña Mantenimiento, agregar Aceite (200.000, cada 10.000 km).
2. Agregar Llantas (1.600.000, cada 40.000 km).
3. Editar el precio de un ítem y volverlo a su valor.
4. Desactivar y reactivar un ítem.
**Resultado esperado:** El desgaste por km muestra 60 COP/km con ambos ítems activos; baja a 20 si Llantas está inactivo; editar precio e intervalo se refleja de inmediato.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** 60 / 20 / 70 COP/km según el caso.

### TC-041-006 — Calculadora en vivo: ejemplo canónico (AC-4, AC-17)
**Precondición:** Vehículo base con catálogo y diésel a 16.000.
**Datos de prueba usados:** 30 km, 60 min
**Pasos:**
1. Abrir el detalle del vehículo, pestaña Resumen/Calculadora.
2. Ingresar 30 km y 60 minutos.
**Resultado esperado:** Sin pulsar guardar, la calculadora muestra velocidad 30 km/h, rendimiento efectivo ≈ 36,67 km/gal, galones ≈ 0,818, combustible ≈ $13.090,91, desgaste $1.800 y costo estimado ≈ $14.890,91. No se crea ningún trayecto ni gasto.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** $14.890,91; no se creó trayecto ni gasto.

### TC-041-007 — Calculadora: detección de trancón y sin minutos (AC-5)
**Precondición:** Igual que TC-041-006.
**Datos de prueba usados:** 10 km/60 min; 100 km/60 min; 30 km sin minutos
**Pasos:**
1. Ingresar 10 km y 60 min.
2. Ingresar 100 km y 60 min.
3. Ingresar 30 km y dejar minutos vacíos (o 0).
4. Ingresar 0 km.
**Resultado esperado:** 10 km/60 min indica trancón (rendimiento de ciudad); 100 km/60 min indica flujo libre (rendimiento de carretera); sin minutos asume trancón y muestra el aviso de que falta la duración (la banda queda desconocida); con 0 km no se calcula y se señala el error.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Trancón, flujo libre, sin minutos y 0 km como se esperaba.

### TC-041-008 — Calculadora: avisos de catálogo vacío y sin precio (AC-5)
**Precondición:** Vehículo "[TEST-041] Sin catálogo" sin ítems; un combustible sin precio (si existe, p. ej. `extra`).
**Datos de prueba usados:** 30 km/60 min
**Pasos:**
1. Calcular con el vehículo sin catálogo.
2. Calcular con un vehículo cuyo combustible no tiene precio.
3. En ese caso, escribir un precio manual en la calculadora.
**Resultado esperado:** Sin catálogo: desgaste $0 y aviso de catálogo vacío. Sin precio: se muestran los galones, los costos aparecen vacíos y un aviso pide el precio; al escribir un precio manual en la calculadora se calcula el costo sin guardar ese precio en el panel de precios.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** El texto "Solo para este cálculo" bajo el precio manual queda desactualizado: al guardar el trayecto se ofrece registrarlo.

### TC-041-009 — Guardar como trayecto (AC-6)
**Precondición:** TC-041-006 hecho; diésel con precio.
**Datos de prueba usados:** 30 km/60 min, fecha 2035-03-10, descripción `[TEST-041] Casa-Oficina`
**Pasos:**
1. Con 30 km y 60 min en la calculadora, pulsar "Guardar como trayecto".
2. Completar fecha y descripción y confirmar.
3. Probar el mismo guardado con un vehículo archivado o sin precio (si es posible).
**Resultado esperado:** El trayecto aparece en la lista del mes con su costo estimado (≈ $14.890,91). No aparece ningún gasto nuevo en el presupuesto de ese mes. Con vehículo archivado o sin precio se muestra un error comprensible y no se guarda.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Probado con vehículo archivado: muestra el error y no guarda.

### TC-041-010 — Trayectos por mes, edición y snapshot de precios (AC-7)
**Precondición:** Trayecto de TC-041-009 guardado.
**Datos de prueba usados:** trayecto 2035-03-10
**Pasos:**
1. Navegar entre meses en la pestaña Trayectos.
2. Cambiar el precio del diésel a 20.000 en el panel de precios.
3. Volver al trayecto: el costo estimado no debe cambiar.
4. Editar km a 60 y minutos a 120 sin marcar nada más.
5. Editar de nuevo marcando "recalcular con precios actuales".
**Resultado esperado:** La navegación por mes muestra solo los trayectos del mes. El costo guardado no cambia al subir el precio. Al editar km/minutos se recalcula con el precio y el catálogo guardados (≈ $29.781,82); con "recalcular con precios actuales" usa 20.000 y el catálogo vigente.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** $14.890,91 se mantuvo al subir el precio; $29.781,82 con snapshot; $36.327,27 al recalcular.

### TC-041-011 — Peajes y parqueadero crean un gasto real (AC-8)
**Precondición:** Vehículo base; 2035-06 sin presupuesto.
**Datos de prueba usados:** peajes 8.000 + parqueadero 4.000, fecha 2035-06-15
**Pasos:**
1. Crear un trayecto con peajes 8.000 y parqueadero 4.000.
2. Abrir el presupuesto de 2035-06.
3. Editar el trayecto y poner ambos en 0.
4. Crear otro trayecto con peajes y luego borrarlo.
**Resultado esperado:** Se crea (si faltaba) el presupuesto de junio 2035 con un único gasto ejecutado de $12.000 con el chip del vehículo. Con ambos en 0, el gasto desaparece. Al borrar el trayecto desaparece su gasto.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** El filtro de año de la lista de presupuestos solo llega a 2029 (anterior a este spec); se abrió junio 2035 por URL.

### TC-041-012 — Tanqueo: gasto, precio y rendimiento real (AC-9, AC-11)
**Precondición:** Vehículo base; diésel a 11.000 vigente desde 2034-01-01.
**Datos de prueba usados:** L1 10.000 km, 10 gal; parcial 10.200 km, 3 gal; L2 10.500 km, 7 gal (2034-07)
**Pasos:**
1. Registrar L1 (lleno, 10.000 km, 10 gal, total 110.000).
2. Registrar el parcial (10.200 km, 3 gal, "tanque lleno" desmarcado).
3. Registrar L2 (lleno, 10.500 km, 7 gal, total 77.000).
4. Revisar la tabla de tanqueos, el panel de precios y el presupuesto de 2034-07.
**Resultado esperado:** Cada tanqueo crea un gasto ejecutado en el presupuesto de su mes con el chip del vehículo. L2 muestra rendimiento real 50 km/gal; L1 y el parcial no muestran rendimiento. Si la fecha del tanqueo es igual o posterior a la vigencia del precio, el precio del diésel pasa al del tanqueo (origen "tanqueo"); con un tanqueo de fecha anterior el precio no cambia. El rendimiento real se muestra como comparación y no modifica los rendimientos configurados.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** 50 km/gal en L2; precio 11.000 con origen tanqueo; un tanqueo anterior no cambió el precio.

### TC-041-013 — Tanqueo con odómetro inconsistente (AC-10)
**Precondición:** Tanqueos de TC-041-012.
**Datos de prueba usados:** odómetro 9.000 con fecha 2034-08-01
**Pasos:**
1. Registrar un tanqueo con fecha posterior a L2 pero odómetro menor (9.000).
2. Registrar uno con fecha anterior a L1 pero odómetro mayor que L2.
**Resultado esperado:** Ambos se rechazan con un mensaje claro sobre el odómetro y no se crea gasto alguno.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** "El odómetro no es coherente con los tanqueos de otras fechas."

### TC-041-014 — Mantenimiento realizado con actualización de precio del catálogo (AC-12)
**Precondición:** Vehículo base con catálogo.
**Datos de prueba usados:** Aceite, 250.000, 2034-08-10
**Pasos:**
1. Registrar un mantenimiento: seleccionar el ítem Aceite, monto 250.000.
2. Comprobar que "Actualizar precio del catálogo" aparece marcado por defecto; guardar.
3. Revisar el catálogo y el presupuesto de 2034-08.
4. Registrar otro desmarcando la casilla con monto 300.000.
**Resultado esperado:** Se crea un gasto ejecutado de 250.000 con el chip del vehículo. El precio del Aceite pasa a 250.000 y el desgaste por km se actualiza. Con la casilla desmarcada, el precio del catálogo no cambia.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** La casilla viene marcada; desgaste 60 → 65 COP/km.

### TC-041-015 — Editar y borrar tanqueos/mantenimientos propaga al gasto (AC-13)
**Precondición:** Un tanqueo y un mantenimiento del vehículo base.
**Datos de prueba usados:** registros de TC-041-012/014
**Pasos:**
1. Editar el monto y la fecha del tanqueo (a otro mes).
2. Abrir el presupuesto original y comprobar el gasto.
3. Editar desde el presupuesto el gasto del mantenimiento (monto distinto) y volver a la pestaña de mantenimiento.
4. Borrar el gasto de un tanqueo desde el presupuesto y volver al tanqueo.
5. Borrar un tanqueo desde la pestaña Tanqueos.
**Resultado esperado:** El gasto se actualiza (monto y fecha) pero sigue en el presupuesto de origen. Editar el gasto en el presupuesto no cambia el registro del vehículo. Si se borra el gasto, el tanqueo sigue existiendo sin error. Si se borra el tanqueo, desaparece su gasto.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** El gasto siguió en julio con la nueva fecha; editar el gasto no cambió el registro; el tanqueo sin gasto dice "sin gasto vinculado".

### TC-041-016 — Selector de vehículo al crear un gasto y chip en el presupuesto (AC-14, AC-18)
**Precondición:** Vehículo base; presupuesto 2035-03.
**Datos de prueba usados:** gasto "[TEST-041] Seguro" 50.000
**Pasos:**
1. En el presupuesto de 2035-03, crear un gasto planeado (PlannedExpenseForm) y elegir el vehículo en el selector "Vehículo".
2. Repetir creando un gasto ejecutado desde ExpenseForm.
3. Intentar asociar un vehículo a un aporte de ahorro, tanto al crearlo como al editarlo.
**Resultado esperado:** El gasto muestra el chip con el nombre del vehículo. El selector lista solo vehículos activos y permite quitar la asignación. En un aporte de ahorro el selector no se ofrece o el guardado se rechaza con un mensaje.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** El selector se oculta en aportes de ahorro al crear y al editar.

### TC-041-017 — Edición inline del vehículo en la tabla del presupuesto (AC-18)
**Precondición:** Gasto de TC-041-016 sin vehículo y otro con vehículo.
**Datos de prueba usados:** gastos del presupuesto 2035-03
**Pasos:**
1. En BudgetExpensesTable, editar en línea un gasto sin vehículo y asignarle uno.
2. Editar uno con vehículo y quitarlo.
3. Duplicar el gasto con vehículo y duplicar el presupuesto completo.
4. Con un gasto generado por un tanqueo, un mantenimiento o los peajes de un trayecto, intentar cambiar o quitar su vehículo en la edición inline; luego editar su monto.
**Resultado esperado:** La asignación y el retiro se guardan y el chip aparece o desaparece sin recargar. Los duplicados (gasto y presupuesto) conservan el vehículo. En los gastos generados por tanqueo, mantenimiento o peajes el vehículo no se puede cambiar ni quitar (el selector aparece bloqueado o el guardado se rechaza con un mensaje claro) para que no salgan del resumen del vehículo; su monto y fecha sí se pueden editar.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Asignar, quitar y duplicar (gasto y presupuesto) conservan lo esperado.

### TC-041-018 — Resumen mensual del vehículo: estimado vs real, sin doble conteo (AC-15)
**Precondición:** Datos de 2035-03: deuda vinculada al vehículo, dos trayectos (30 km/60 min con peajes 10.000 + parqueadero 5.000, y 10 km sin minutos), dos tanqueos llenos (80.000 y 85.000; 5 gal c/u; 150 km), un mantenimiento 200.000, un gasto fijo planeado 50.000 y uno real 100.000.
**Datos de prueba usados:** vehículo base, mes 2035-03
**Pasos:**
1. Abrir el detalle del vehículo en el mes 2035-03, pestaña Resumen.
2. Revisar el bloque estimado (trayectos) y el bloque real.
3. Revisar la explicación de la diferencia entre estimado y real.
4. Cambiar de mes y volver.
**Resultado esperado:** Estimado: 2 trayectos, 40 km, combustible ≈ $18.424, desgaste $2.400. Real: tanqueos $165.000 (10 gal), mantenimiento $200.000, extras de trayecto $15.000, fijos real $100.000 / plan $50.000, cuotas del crédito plan $400.000. Los gastos de tanqueos, mantenimiento y extras no se repiten dentro de "fijos" (total ejecutado $480.000). Rendimiento real 30 km/gal. La UI explica por qué el desgaste estimado y el mantenimiento real difieren en un mes.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Todas las cifras coinciden. Se montó en un vehículo aparte "[TEST-041] Resumen": el vehículo base ya tenía tanqueos que alteraban el rendimiento.

### TC-041-019 — Archivar y borrar un vehículo (AC-1, AC-16)
**Precondición:** Vehículo "[TEST-041] Para borrar" con trayecto, tanqueo, ítem de catálogo, mantenimiento y un gasto fijo con vehículo.
**Datos de prueba usados:** vehículo para borrar
**Pasos:**
1. Archivar el vehículo y comprobar que sale de la lista principal y de los selectores del presupuesto.
2. Reactivarlo.
3. Borrarlo desde Configuración, confirmando la advertencia.
4. Abrir el presupuesto donde estaban sus gastos.
**Resultado esperado:** Archivar lo oculta sin perder datos; reactivar lo restaura. Al borrar, la UI advierte que se eliminan trayectos, tanqueos, catálogo y mantenimientos; los gastos siguen en el presupuesto sin chip de vehículo.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Los gastos quedan en el presupuesto sin chip.

### TC-041-020 — Uso en móvil de `/vehicles` (AC-17)
**Precondición:** Datos de los casos anteriores; navegador en ancho móvil (≈ 375 px).
**Datos de prueba usados:** — (responsive)
**Pasos:**
1. Abrir `/vehicles` en ancho móvil sin el layout de Finanzas.
2. Abrir un vehículo, usar la calculadora, guardar un trayecto y registrar un tanqueo.
3. Recorrer las pestañas y la navegación por mes con el teclado en pantalla abierto.
**Resultado esperado:** Sin scroll horizontal ni controles cortados; los formularios caben en pantalla; la calculadora, las tablas y las pestañas son utilizables con el pulgar; los objetivos táctiles son cómodos.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Sin scroll horizontal; el formulario largo se desplaza. Detalles: las flechas de mes miden 28 px y "← Vehículos" 24 px; las pestañas pasan a dos filas; no se pudo probar con teclado en pantalla (ancho simulado con un marco).

### TC-MCP-041-001 — Crear un vehículo (AC-1, AC-19)
**Herramienta probada:** `create_vehicle` en `todo-api`
**Precondición:** Servidor con MCP key válida.
**Input de prueba:** `name: "[TEST-041] MCP"`, `fuelType: "diesel"`, `cityKmPerGallon: 30`, `highwayKmPerGallon: 50`
**Output esperado:** Vehículo creado con umbrales por defecto 15/60 e `id`. Con `freeFlowSpeedKmh <= congestionSpeedKmh` o un rendimiento en 0 responde `isError: true`.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Umbrales 15/60; los dos inválidos devuelven isError.

### TC-MCP-041-002 — Editar y archivar un vehículo (AC-1, AC-19)
**Herramienta probada:** `update_vehicle` en `todo-api`
**Precondición:** Vehículo de TC-MCP-041-001.
**Input de prueba:** `isActive: false`; luego `freeFlowSpeedKmh: 10` en otro vehículo activo
**Output esperado:** Archiva correctamente; el cambio de umbral inválido responde `isError: true` y no modifica el vehículo.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Sin observaciones.

### TC-MCP-041-003 — Actualizar precio del combustible (AC-2, AC-19)
**Herramienta probada:** `update_fuel_price / list_fuel_prices` en `todo-api`
**Precondición:** Precio previo de diésel anotado.
**Input de prueba:** `update_fuel_price` con `fuelType: diesel`, `pricePerGallon: 16000`; luego `list_fuel_prices`
**Output esperado:** El precio de diésel queda en 16.000 (origen manual) y lo ve `list_fuel_prices`; `pricePerGallon: 0` o tipo inválido responde `isError: true`.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Sin observaciones.

### TC-MCP-041-004 — Catálogo de mantenimiento (AC-3, AC-19)
**Herramienta probada:** `create_maintenance_item / update_maintenance_item / list_maintenance_items` en `todo-api`
**Precondición:** Vehículo MCP creado.
**Input de prueba:** Aceite 200.000/10.000 y Llantas 1.600.000/40.000; luego `update_maintenance_item` del precio del aceite
**Output esperado:** El catálogo lista ambos ítems (desgaste 60 COP/km); el precio editado se refleja; `intervalKm: 0` responde `isError: true`.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** 60 COP/km; precio editado reflejado.

### TC-MCP-041-005 — Estimar el costo de un trayecto (AC-4, AC-5, AC-19)
**Herramienta probada:** `estimate_trip_cost` en `todo-api`
**Precondición:** Vehículo MCP con catálogo y diésel a 16.000.
**Input de prueba:** `distanceKm: 30`, `durationMinutes: 60`; luego sin minutos; luego `distanceKm: 0`
**Output esperado:** Primer caso: estimado ≈ 14.890,91 (combustible 13.090,91 + desgaste 1.800). Sin minutos: aviso `NO_DURATION`. `distanceKm: 0` responde `isError: true`. No se crea trayecto ni gasto.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** 14.890,91; NO_DURATION; no persiste.

### TC-MCP-041-006 — Crear un trayecto (AC-6, AC-7, AC-8, AC-19)
**Herramienta probada:** `create_vehicle_trip / list_vehicle_trips / update_vehicle_trip` en `todo-api`
**Precondición:** Vehículo MCP con catálogo; diésel con precio.
**Input de prueba:** `create_vehicle_trip` 30 km/60 min fecha 2035-06-15 con `tollsAmount: 8000`, `parkingAmount: 4000`; luego `update_vehicle_trip` con `recalculateWithCurrentPrices`
**Output esperado:** Se guarda el trayecto con snapshot y costo estimado y se crea un gasto de 12.000 con el vehículo. Sin precio de combustible o con vehículo archivado responde `isError: true`. `list_vehicle_trips` lo lista por mes.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Gasto de 12.000; recálculo a 20.000; errores sin precio y archivado.

### TC-MCP-041-007 — Registrar un tanqueo (AC-9, AC-10, AC-11, AC-19)
**Herramienta probada:** `create_vehicle_refuel / list_vehicle_refuels / update_vehicle_refuel` en `todo-api`
**Precondición:** Vehículo MCP.
**Input de prueba:** Tres tanqueos de TC-041-012; luego uno con odómetro menor y fecha posterior
**Output esperado:** Se crean los gastos reales, L2 muestra `realKmPerGallon` = 50 y el precio de diésel se actualiza según la fecha. El tanqueo inconsistente responde `isError: true`.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** L2 = 50 km/gal; precio 11.000 origen tanqueo.

### TC-MCP-041-008 — Registrar un mantenimiento realizado (AC-12, AC-13, AC-19)
**Herramienta probada:** `create_maintenance_record / list_maintenance_records / update_maintenance_record` en `todo-api`
**Precondición:** Vehículo MCP con catálogo.
**Input de prueba:** `create_maintenance_record` con `itemId` de Aceite, `amount: 250000`, `updateCatalogPrice: true`; luego `update_maintenance_record` cambiando monto
**Output esperado:** Se crea el gasto ejecutado y el precio del ítem pasa a 250.000. Editar el monto actualiza el gasto sin cambiarlo de presupuesto. `amount: 0` responde `isError: true`.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Precio del ítem 250.000; el gasto se actualiza sin cambiar de presupuesto.

### TC-MCP-041-009 — Resumen mensual (AC-15, AC-19)
**Herramienta probada:** `get_vehicle_monthly_summary` en `todo-api`
**Precondición:** Datos de 2035-03 de TC-041-018.
**Input de prueba:** Con `vehicleId` y `year: 2035`, `month: 3`; luego sin `vehicleId`
**Output esperado:** Con `vehicleId`, los totales de TC-041-018 sin doble conteo; sin `vehicleId`, una entrada por cada vehículo activo (el archivado no aparece).
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Cifras iguales a TC-041-018.

### TC-MCP-041-010 — create_expense / update_expense / list_expenses con vehicleId (AC-14, AC-19)
**Herramienta probada:** `create_expense, update_expense, list_expenses` en `todo-api`
**Precondición:** Vehículo MCP.
**Input de prueba:** `create_expense` con `vehicleId`; `update_expense` con `vehicleId: null`; `list_expenses` con `vehicleId`; `create_expense` ahorro/aporte con `vehicleId`
**Output esperado:** El gasto queda vinculado; `null` lo desvincula; el filtro devuelve solo los del vehículo; vehículo inexistente, aporte de ahorro con `vehicleId`, o cambiar/quitar el `vehicleId` de un gasto generado por tanqueo, mantenimiento o extras (con `update_expense`) responden `isError: true`; en ese gasto generado `update_expense` del monto sí funciona.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** En el gasto generado, update_expense del monto exige enviar también `date` (regla anterior a este spec); con ambos funciona.

### TC-MCP-041-011 — Lectura de vehículos y registros (AC-1, AC-19)
**Herramienta probada:** `list_vehicles / get_vehicle` en `todo-api`
**Precondición:** Vehículos creados.
**Input de prueba:** `list_vehicles` (con y sin inactivos); `get_vehicle` por id
**Output esperado:** Aparecen los derivados `currentOdometer`, `wearCostPerKm`, `currentFuelPrice` y `realKmPerGallon`; un id inexistente responde `isError: true`.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Sin observaciones.

### TC-MCP-041-012 — No existen tools de borrado (AC-19)
**Herramienta probada:** `tools/list` en `todo-api`
**Precondición:** Servidor MCP activo.
**Input de prueba:** `tools/list` y buscar nombres con `delete`/`remove` relacionados con vehículos
**Output esperado:** No existe ninguna tool de borrado de vehículos, ítems de catálogo, trayectos, tanqueos ni mantenimientos (ni `delete_vehicle*`); el listado incluye las tools de la Evaluación MCP del spec.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** 91 tools, ninguna de borrado.

### TC-MCP-041-013 — Errores con isError: true (AC-19)
**Herramienta probada:** `Cualquiera de las anteriores` en `todo-api`
**Precondición:** Servidor MCP activo.
**Input de prueba:** Un `vehicleId` inexistente en `create_vehicle_trip`, y un payload inválido en `create_vehicle`
**Output esperado:** La respuesta llega como resultado MCP con `isError: true` y un mensaje legible en español/inglés del servicio, sin romper la conexión ni lanzar un error de protocolo.
**Estado:** ✅ Aprobado (ejecutado por Claude contra el servidor local, 2026-12-10)
**Hallazgos:** Los errores llegan como isError; el de validación trae el texto técnico del SDK (-32602).

### TC-041-021 — Vehículo bloqueado en un gasto generado
**Precondición:** un tanqueo registrado en el mes del presupuesto.
**Pasos:**
1. Abrir ese presupuesto y editar el gasto "Tanqueo …".
**Resultado esperado:** el selector "Vehículo" aparece desactivado con la explicación; el monto se puede editar y guardar.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** Selector desactivado con la explicación; el monto se guardó (111.000).

### TC-041-022 — Guardar un trayecto sin precio registrado
**Precondición:** un vehículo cuyo combustible no tiene precio.
**Pasos:**
1. En la calculadora, escribir km, minutos y un precio por galón.
2. Tocar "Guardar como trayecto", completar el formulario y enviarlo.
3. Confirmar "Registrar y guardar".
**Resultado esperado:** pide confirmación; al aceptar quedan registrados el precio y el trayecto. Sin precio escrito, el botón de guardar está desactivado.
**Estado:** ✅ Aprobado (ejecutado por Claude en el navegador, 2026-12-10)
**Hallazgos:** El mensaje de confirmación dice "extra" en minúscula.

## Resumen de la ronda
- Aprobados: 35 — Fallidos: 0 — Pendientes: 0. Ejecutados por Claude a petición del usuario; ronda confirmada por el usuario el 2026-12-10.
- Un fallo corregido durante la ronda: rótulos montados en el Tabbar a 360 px (TC-041-001).
- Hallazgos escalados a `spec/backlog.md`: texto "Solo para este cálculo", "extra" en minúscula, campos desalineados con rótulos de dos líneas, filtro de año de presupuestos hasta 2029.
- Limpieza de datos de prueba: ✅ Completada (2026-12-10): se borró la rama de Neon `test-spec-041`, donde vivían todos los datos y los precios de prueba. Producción no se tocó.
