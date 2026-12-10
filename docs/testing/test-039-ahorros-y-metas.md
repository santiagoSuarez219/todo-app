# test-039 — Ahorros: fondo general, aportes/retiros y metas de compra

## Datos de prueba
> Recursos creados vía API para ejecutar estos casos. Todas las descripciones
> llevan el prefijo `[TEST-039]` para ubicarlas y detectar restos al limpiar.
> Deben eliminarse al cerrar la ronda (orden inverso a la creación: gastos,
> metas, presupuestos, deseos). Se completa al montar los datos.
>
> El saldo inicial del fondo es un singleton: anotar su valor original antes de
> la ronda y restaurarlo al final (`PATCH /finances/savings/fund`).

| Recurso | Endpoint de creación | Identificador | Eliminado |
|---------|----------------------|---------------|-----------|
| Presupuesto 6/2028 (TC-003) | `POST /finances/budgets` | `8e3636b5-9fa4-48e1-ae8d-1fb652c797e1` | ✅ |
| Presupuesto 7/2028 (TC-005) | `POST /finances/budgets` | `403430a3-b79c-47f4-b546-d57234fcc1d2` | ✅ |
| Gasto "Aporte suelto" (TC-005) | `POST /finances/expenses` | `a6538227-427b-4c24-9293-d5539151c871` | ✅ |
| Tarjeta de crédito (TC-006) | `POST /finances/credit-cards` | `922268eb-a02c-4fab-804c-abc24e2650cd` | ✅ |
| Presupuesto 8/2028 (TC-006) | `POST /finances/budgets` | `c8b0bee5-c59f-4804-8721-d05e6e046b16` | ✅ |
| Gasto "Aporte planeado" (TC-006) | `POST /finances/expenses` | `fe309354-c01d-4f84-a765-93ed6ac67814` | ✅ |
| Gasto "Retiro planeado" (TC-006) | `POST /finances/expenses` | `68595ad1-0f34-4b59-984e-7455b5bc665a` | ✅ |
| Gasto "Retiro con tarjeta" (TC-006) | `POST /finances/expenses` | `8daa213c-f009-450b-9ae9-04d15a955507` | ✅ |
| Meta "Retiros" (TC-004) | `POST /finances/savings/goals` | `a93d9836-4f2c-45fd-858c-5d5be90f2798` | ✅ |
| Deseo "Deseo para crear meta" (TC-008) | `POST /finances/purchases` | `6d396be3-c015-4159-9434-126fb6236214` | ✅ |
| Meta "Detalle y edicion" (TC-009/010/015/016) | `POST /finances/savings/goals` | `365c298e-06dd-4e90-87bc-d0f6a48ada71` | ✅ |
| Meta "Sin meses futuros" (TC-010) | `POST /finances/savings/goals` | `f9df9f79-dc2b-4226-9fdb-1ad9b097aabb` | ✅ |
| Deseo "Compra con sobrante" (TC-011) | `POST /finances/purchases` | `cf051c46-09fc-4691-b13e-3f25f5897ba5` | ✅ |
| Meta "Sobrante" (TC-011) | `POST /finances/savings/goals` | `596ef16c-0cae-4d70-a85f-a513c3204d9d` | ✅ |
| Meta "Faltante" (TC-012) | `POST /finances/savings/goals` | `b6f19a64-738c-4d78-accb-47a3e1da6cf9` | ✅ |
| Deseo "Meta a cancelar" (TC-013) | `POST /finances/purchases` | `70c6a814-eeb2-406d-8748-89028e699a18` | ✅ |
| Meta "Cancelar" (TC-013) | `POST /finances/savings/goals` | `da9e8157-3266-4c23-9f0c-c2ed16cfe0a1` | ✅ |
| Meta "Eliminar" (TC-014) | `POST /finances/savings/goals` | `11ab2154-6111-47fb-aafb-988edc62c507` | ✅ |
| Gasto "Retiro de meta a eliminar" (TC-014) | `POST /finances/expenses` | `2b680be1-f85b-40c8-8ffa-9de7bf038c00` | ✅ |

**Saldo inicial original del fondo:** `0` (fecha `null`)
**Entorno de pruebas:** backend local en `:3003` contra la rama de Neon `spec-039-manual-tests` (`br-quiet-dawn-aqqx7lcv`); al cerrar la ronda se borra la rama
**Fecha de la ronda:** 2026-12-09

## Casos de prueba

> Casos de UI (`TC-039-NNN`) cubren AC-4 (vista), AC-5 y AC-17 y los flujos
> visibles; el resto de criterios (AC-1…AC-16, AC-18) los cubre el e2e
> `backend/test/e2e-039-ahorros-y-metas.e2e-spec.ts`.

### TC-039-001 — Navegar a Ahorros desde el sidebar y el dashboard (AC-17)
**Precondición:** Migración y backend de spec-039 en marcha; sesión iniciada.
**Datos de prueba usados:** — (navegación)
**Pasos:**
1. Abrir `/finances` (dashboard de finanzas).
2. Ubicar la tarjeta de Ahorros y pulsarla.
3. Volver y pulsar el enlace "Ahorros" del sidebar.
**Resultado esperado:** Ambos caminos llevan a `/finances/savings`. El enlace del sidebar queda resaltado como activo. La página muestra saldo total, fondo general, apartado en metas y proyectado, sin errores en consola.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. La tarjeta y el enlace del menú llevan a /finances/savings y el enlace queda resaltado. Sin errores en consola. El enlace queda bajo el pliegue del menú lateral (hay que desplazarlo).

### TC-039-002 — Registrar y editar el saldo inicial del fondo general (AC-5)
**Precondición:** Entrar a `/finances/savings`. Anotar el saldo inicial actual para restaurarlo al final.
**Datos de prueba usados:** saldo inicial del fondo
**Pasos:**
1. Abrir el editor del saldo inicial.
2. Ingresar un valor (ej. 1.000.000) y una fecha y guardar.
3. Recargar la página.
4. Editar de nuevo con otro valor y guardar.
5. Intentar guardar un valor negativo.
**Resultado esperado:** El saldo y la fecha se guardan y se reflejan en el fondo general y el saldo total; sobreviven a la recarga; la edición posterior actualiza los valores; el valor negativo muestra un error de validación y no se guarda.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Guarda 1.000.000 con fecha, persiste al recargar, permite editar a 500.000 y rechaza -5 con "El saldo no puede ser negativo".

### TC-039-003 — Registrar un aporte desde el formulario de gasto
**Precondición:** Presupuesto `[TEST-039]` de un mes lejano existente.
**Datos de prueba usados:** Presupuesto 6/2028 (IDs en la tabla de datos)
**Pasos:**
1. Abrir el formulario de gasto (o gasto planeado) y elegir el tipo `ahorro`.
2. Observar el selector Aporte/Retiro y el selector de meta.
3. Guardar sin tocar el selector, con un monto.
4. Cambiar el tipo a otro (ej. básico) antes de guardar un segundo gasto.
**Resultado esperado:** Con tipo `ahorro` aparece el selector Aporte/Retiro con Aporte por defecto y la meta opcional (solo metas activas). El gasto queda como aporte con chip verde y ↑. Al cambiar de tipo el selector y la meta desaparecen y se limpian.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Con tipo ahorro aparecen Aporte (por defecto) y meta (solo activas). Al cambiar de tipo desaparecen y al volver quedan reiniciados.

### TC-039-004 — Registrar un retiro desde el formulario de gasto, con y sin meta
**Precondición:** Una meta activa y su saldo conocidos.
**Datos de prueba usados:** Meta "Retiros" (IDs en la tabla de datos)
**Pasos:**
1. Crear un gasto tipo `ahorro`, movimiento Retiro, sin meta, con monto ejecutado.
2. Crear otro gasto `ahorro` Retiro vinculado a la meta activa.
3. Revisar `/finances/savings` y el detalle de la meta.
**Resultado esperado:** Los retiros muestran chip neutro con borde y ↓. El retiro sin meta baja el fondo general; el vinculado baja el saldo de la meta. El saldo total baja en ambos casos.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Retiro sin meta de 20.000 y de la meta "Retiros" de 30.000: total, fondo y saldo de la meta cuadran (meta 270.000).

### TC-039-005 — Cambiar aporte/retiro desde la edición inline del presupuesto
**Precondición:** Presupuesto `[TEST-039]` con un gasto `ahorro` suelto.
**Datos de prueba usados:** Presupuesto 7/2028 y gasto "Aporte suelto" (IDs en la tabla de datos)
**Pasos:**
1. Abrir el detalle del presupuesto y pulsar "Editar gasto" en el gasto `ahorro`.
2. Cambiar el movimiento de Aporte a Retiro y guardar.
3. Volver a cambiarlo a Aporte.
**Resultado esperado:** El selector aparece en edición inline; el badge de la fila cambia con el movimiento; los totales del presupuesto se actualizan (un retiro sale de los totales y un aporte vuelve a sumar).
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Cambiar a Retiro saca el gasto de los totales y muestra el bloque; volver a Aporte lo reintegra. A 1048 px la tabla en edición tiene scroll horizontal y el botón Guardar queda fuera de vista.

### TC-039-006 — Bloque "A sacar de ahorros este mes" y totales sin retiros (AC-4, AC-17)
**Precondición:** Presupuesto `[TEST-039]` con un aporte planeado de 100000, un retiro planeado de 300000 y otro retiro ejecutado (uno con tarjeta si es posible).
**Datos de prueba usados:** Presupuesto 8/2028, sus gastos y la tarjeta (IDs en la tabla de datos)
**Pasos:**
1. Abrir el detalle del presupuesto.
2. Revisar el bloque "A sacar de ahorros este mes" (planeado, ejecutado, pendiente).
3. Revisar los totales planeado/ejecutado/variación y el desglose por tipo.
4. Ejecutar el retiro planeado.
5. Eliminar los retiros y observar el bloque.
**Resultado esperado:** El bloque aparece solo si hay retiros y muestra planeado/ejecutado/pendiente correctos. Los totales y el desglose por tipo no incluyen los retiros (`ahorro` solo cuenta aportes). Ejecutar el retiro sube "ejecutado" del bloque sin mover el ejecutado del presupuesto. Sin retiros, el bloque desaparece. El retiro con tarjeta suma al total de esa tarjeta.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Bloque con 300.000 planeado / 80.000 ejecutado; al ejecutar el retiro sube a 380.000 sin mover el ejecutado del presupuesto; total por tarjeta 80.000; sin retiros el bloque desaparece. "Registrar ejecución" propone la fecha de hoy aunque el presupuesto sea de 2028.

### TC-039-007 — Crear una meta suelta
**Precondición:** Saldo y presupuestos del rango conocidos.
**Datos de prueba usados:** meta "TC007 meta", creada durante el caso (IDs en la tabla de datos)
**Pasos:**
1. En `/finances/savings` pulsar crear meta.
2. Ingresar nombre, objetivo 1.000.000, 3 meses y mes/año de inicio futuros.
3. Guardar.
4. Abrir el presupuesto de cada uno de los 3 meses.
**Resultado esperado:** La meta aparece como activa con 0% de avance. Cada mes tiene un aporte planeado `Aporte k/3 — <nombre>` (333.333,33 / 333.333,33 / 333.333,34, suma exacta). Si algún presupuesto no existía, se creó con nombre autogenerado. Los campos obligatorios y los rangos (1–120 meses, objetivo > 0) validan en el formulario.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Valida objetivo > 0 y máximo 120 meses. 333.333,33 / 333.333,33 / 333.333,34 y se crearon los presupuestos de enero a marzo de 2029.

### TC-039-008 — Crear una meta desde un deseo (AC-15, AC-17)
**Precondición:** Deseo `[TEST-039]` pendiente en la lista de deseos.
**Datos de prueba usados:** Deseo "Deseo para crear meta" (IDs en la tabla de datos)
**Pasos:**
1. Ir a la lista de deseos y pulsar "Crear meta" en el deseo.
2. Verificar nombre y objetivo precargados; ajustar meses e inicio y guardar.
3. Volver a la lista de deseos.
**Resultado esperado:** El formulario llega precargado con nombre y precio estimado. Tras guardar, el deseo muestra el chip "Meta: <nombre>" y ya no ofrece "Crear meta". Los deseos no pendientes no ofrecen la acción.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Nombre y objetivo precargados; chip "Meta: …" y desaparece "Crear meta". El deseo comprado tampoco la ofrece.

### TC-039-009 — Detalle de meta: progreso, calendario y acciones
**Precondición:** Meta con 1 aporte ejecutado y 2 planeados.
**Datos de prueba usados:** Meta "Detalle y edicion" (IDs en la tabla de datos)
**Pasos:**
1. Abrir la meta desde `/finances/savings`.
2. Revisar el progreso, el calendario de aportes y los movimientos.
3. Identificar las acciones disponibles.
**Resultado esperado:** Muestra barra de progreso con el porcentaje del saldo ejecutado, el calendario con cada aporte y su estado (ejecutado/planeado), los movimientos y las acciones Editar, Registrar compra, Cancelar y Eliminar.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Progreso, stats, calendario y acciones Editar, Registrar compra, Cancelar y Eliminar.

### TC-039-010 — Editar una meta: objetivo, calendario y nombre (AC-9)
**Precondición:** Meta activa con el aporte del mes en curso y varios meses futuros.
**Datos de prueba usados:** Metas "Detalle y edicion" y "Sin meses futuros" (IDs en la tabla de datos)
**Pasos:**
1. Editar el objetivo a un valor mayor y guardar.
2. Revisar el calendario.
3. Cambiar el nombre y guardar.
4. En una meta sin meses futuros intentar cambiar el objetivo.
**Resultado esperado:** Solo se redistribuyen los aportes futuros y la suma sigue igual al objetivo; el aporte del mes en curso y los pasados no cambian. El nombre se actualiza en la descripción de todos los aportes. Sin meses futuros se muestra el error del backend.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Objetivo 1.200.000: futuros 450.000 y el mes en curso no cambia; el nombre se actualiza. Sin meses futuros muestra el error del backend. Observación: en ese formulario "Aporte aproximado … por mes" divide objetivo/meses y no refleja la redistribución.

### TC-039-011 — Registrar compra con sobrante (AC-12, AC-13)
**Precondición:** Meta activa con saldo ejecutado 300000 y un deseo vinculado.
**Datos de prueba usados:** Meta "Sobrante" y su deseo (IDs en la tabla de datos)
**Pasos:**
1. En el detalle pulsar "Registrar compra".
2. Observar el saldo de la meta y el ajuste estimado al fondo.
3. Ingresar un monto real menor (ej. 250000) y confirmar.
**Resultado esperado:** El formulario muestra el saldo de la meta y el ajuste estimado (+50.000). Tras confirmar: meta completada, aparece "Sobrante enviado al fondo: 50.000", el fondo sube 50.000, los aportes sin ejecutar desaparecen del presupuesto, hay un retiro ejecutado vinculado y el deseo pasa a comprado.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Ajuste estimado +50.000, meta completada, "Sobrante enviado al fondo", fondo +50.000, deseo comprado. El campo de descripción sugiere "Compra — …" y se guarda "Compra: …".

### TC-039-012 — Registrar compra con faltante (AC-12, AC-13)
**Precondición:** Meta activa con saldo ejecutado 300000.
**Datos de prueba usados:** Meta "Faltante" (IDs en la tabla de datos)
**Pasos:**
1. Registrar la compra con un monto real mayor (ej. 400000).
**Resultado esperado:** El ajuste estimado muestra -100.000; tras confirmar aparece "Cubierto por el fondo: 100.000" y el fondo general baja 100.000.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Ajuste -100.000, "Cubierto por el fondo: 100.000" y el fondo baja 100.000.

### TC-039-013 — Cancelar una meta (AC-14)
**Precondición:** Meta activa con 1 aporte ejecutado y un deseo vinculado.
**Datos de prueba usados:** Meta "Cancelar" y su deseo (IDs en la tabla de datos)
**Pasos:**
1. En el detalle pulsar "Cancelar" y confirmar.
2. Revisar el presupuesto, `/finances/savings` y el deseo.
**Resultado esperado:** La meta pasa a canceladas (colapsable); se eliminan los aportes sin ejecutar del mes actual en adelante; el saldo ejecutado vuelve al fondo (el saldo total no cambia); el deseo sigue pendiente.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Meta cancelada, aportes sin ejecutar eliminados, saldo total sin cambios, fondo +300.000 y deseo pendiente. Observación: el deseo conserva el chip "Meta: …" de la meta cancelada, con el mismo estilo que una activa.

### TC-039-014 — Eliminar una meta con ConfirmDialog (AC-11)
**Precondición:** Meta con aporte del mes en curso, aportes futuros y un retiro vinculado.
**Datos de prueba usados:** Meta "Eliminar" y su retiro (IDs en la tabla de datos)
**Pasos:**
1. Pulsar "Eliminar" y leer el diálogo.
2. Cancelar el diálogo y verificar que no pasa nada.
3. Eliminar y confirmar.
4. Revisar el presupuesto actual y el fondo.
**Resultado esperado:** El diálogo advierte el efecto. Al confirmar la meta desaparece; los aportes futuros se borran; el aporte del mes en curso y el retiro quedan sin meta y su saldo pasa al fondo.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. El diálogo explica el efecto; "Cancelar" no cambia nada; al eliminar, total sin cambios, fondo -50.000 y apartado +50.000.

### TC-039-015 — Aporte materializado: tipo bloqueado en la edición inline (AC-10)
**Precondición:** Presupuesto con un aporte de meta materializado.
**Datos de prueba usados:** Presupuesto Enero 2027, meta "Detalle y edicion" (IDs en la tabla de datos)
**Pasos:**
1. Abrir el presupuesto y pulsar "Editar gasto" en el aporte de la meta.
2. Revisar los campos tipo, movimiento y meta.
3. Cambiar el monto planeado y guardar.
4. Ejecutar el aporte (monto y fecha).
**Resultado esperado:** Tipo, movimiento y meta están bloqueados (deshabilitados o con indicación). El monto planeado y la ejecución se editan y se reflejan en el saldo de la meta.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Tipo y movimiento deshabilitados con tooltip; monto planeado 460.000 y ejecución se guardan y suben el saldo de la meta.

### TC-039-016 — Borrar un presupuesto advierte sobre los aportes de meta
**Precondición:** Presupuesto con aportes de meta.
**Datos de prueba usados:** Presupuesto Enero 2027 (IDs en la tabla de datos)
**Pasos:**
1. Pulsar eliminar presupuesto y leer la advertencia.
2. Cancelar.
**Resultado esperado:** La advertencia menciona que se borran también los aportes de meta del mes y baja el saldo de la meta. Cancelar no borra nada.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. La advertencia menciona los aportes de meta y la baja del saldo; se canceló. No indica cuántos aportes de meta hay (hallazgo ya conocido de la revisión).

### TC-039-017 — Chips de movimiento y de meta en las tarjetas de gasto
**Precondición:** Un aporte, un retiro y un gasto vinculado a una meta.
**Datos de prueba usados:** gastos creados para TC-003 a TC-014 (IDs en la tabla de datos)
**Pasos:**
1. Revisar la lista de gastos y el presupuesto.
**Resultado esperado:** El aporte usa el chip verde de `ahorro` con ↑, el retiro un chip neutro con borde y ↓, y los vinculados muestran el nombre de la meta. Contraste legible.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Los chips y colores son correctos, pero en la lista de gastos a 1048 px la descripción queda con ancho 0 en las tarjetas con meta, la fecha se parte en cinco líneas y los botones se salen de la tarjeta (ExpenseCard.tsx: el bloque de chips no se encoge). Corregido y reverificado el mismo día (ancho del contenido limitado a 750 px): descripción visible, chips y botones saltan de línea sin salirse.

### TC-039-018 — Modo oscuro en Ahorros, detalle de meta y formularios
**Precondición:** Tema oscuro activado.
**Datos de prueba usados:** los de los casos anteriores (IDs en la tabla de datos)
**Pasos:**
1. Recorrer `/finances/savings`, el detalle de meta, los formularios de meta/compra/saldo, el bloque "A sacar de ahorros" y los chips.
**Resultado esperado:** Todos los elementos son legibles, con contraste suficiente y sin colores rotos; los botones deshabilitados se distinguen.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (2026-12-09, ventana de 1048 px, tema oscuro) a petición del usuario. Página, detalle, formularios, bloque y chips legibles en tema oscuro; los selectores bloqueados se distinguen.

## Casos MCP

> Se ejecutan contra `todo-api` en desarrollo con datos de prueba creados y
> limpiados vía API. Rate limit de 10 req/min: agrupar los casos por tandas.
> Orden recomendado: 001–008, 009–015, 016–017, 018–022, 023–026.

### TC-MCP-039-001 — get_savings_summary
**Herramienta probada:** `get_savings_summary` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{}`
**Output esperado:** Contiene `fund`, `earmarkedBalance`, `totalBalance`, `projectedTotalBalance`, `activeGoalsCount`; cumple `totalBalance = fund.balance + earmarkedBalance`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-002 — update_savings_fund
**Herramienta probada:** `update_savings_fund` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ initialBalance: 500000, initialBalanceDate: "2026-12-01" }` y luego `get_savings_summary`
**Output esperado:** Devuelve el shape de `fund` con 500000; el resumen refleja el nuevo `fund.initialBalance` y `totalBalance`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-003 — update_savings_fund
**Herramienta probada:** `update_savings_fund` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ initialBalance: -1 }` y `{}`
**Output esperado:** Ambas con `isError: true` (validación Zod); saldo sin cambios.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-004 — create_savings_goal
**Herramienta probada:** `create_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ name: "Viaje", targetAmount: 1000000, totalMonths: 3, startMonth: <mes siguiente>, startYear }`
**Output esperado:** Meta `activa` con `progressPct: 0`; `list_expenses { savingsGoalId }` devuelve 3 aportes `ahorro`/`aporte`, descripciones `Aporte k/3 — Viaje`, suma exactamente 1000000 (333333.33 + 333333.33 + 333333.34), `amount` null.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-005 — create_savings_goal (con `purchaseId`)
**Herramienta probada:** `create_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Deseo `pendiente` creado antes; luego repetir con el mismo deseo; luego con un deseo `comprado`; luego con un `purchaseId` inexistente
**Output esperado:** 1.ª: meta vinculada, `get_savings_goal.purchase` con el deseo; 2.ª: `isError` (409); 3.ª: `isError` (400); inexistente: `isError` (404).
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-006 — create_savings_goal
**Herramienta probada:** `create_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ ..., foo: 1 }` o `totalMonths: 0` / `121` / `targetAmount: 0`
**Output esperado:** `isError: true`; no se crea meta ni aportes.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-007 — list_savings_goals
**Herramienta probada:** `list_savings_goals` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{}`, `{ status: "activa" }`, `{ status: "completada" }`, `{ status: "x" }`
**Output esperado:** Lista con derivados; filtro correcto por estado; el valor inválido devuelve `isError`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-008 — get_savings_goal
**Herramienta probada:** `get_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ id }` de la meta del 004; luego tras ejecutar un aporte con `update_expense { id, amount, date }`
**Output esperado:** `movements` con 3 aportes; tras ejecutar uno: `contributedAmount`, `balance` y `contributionsExecuted` suben, `nextContribution` avanza; un `id` inexistente da `isError` (404).
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-009 — create_expense
**Herramienta probada:** `create_expense` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ description, type: "ahorro", amount: 100000, date }` (sin `savingsMovement`)
**Output esperado:** Gasto con `savingsMovement: "aporte"`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-010 — create_expense
**Herramienta probada:** `create_expense` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ type: "ahorro", savingsMovement: "retiro", amount: 200000, date, savingsGoalId }`
**Output esperado:** Retiro vinculado: `savingsGoal: {id,name}`; el `balance` de la meta baja 200000.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-011 — create_expense
**Herramienta probada:** `create_expense` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ type: "basico", savingsMovement: "aporte", ... }` y `{ type: "basico", savingsGoalId, ... }`
**Output esperado:** Ambas `isError` (400); no se crea el gasto.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-012 — create_expense
**Herramienta probada:** `create_expense` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `savingsGoalId` de una meta `cancelada`/`completada`
**Output esperado:** `isError` (400).
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-013 — update_expense
**Herramienta probada:** `update_expense` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Sobre un aporte materializado: `{ id, type: "lujo" }`, `{ id, savingsMovement: "retiro" }`, `{ id, savingsGoalId: null }`; luego `{ id, plannedAmount: 123456 }` y `{ id, amount, date }`
**Output esperado:** Las tres primeras `isError` (400, T3). Las dos últimas: OK.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-014 — update_expense
**Herramienta probada:** `update_expense` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Sobre un gasto `ahorro` suelto: `{ id, type: "basico" }`; y `{ id, savingsGoalId: null }` sobre uno vinculado
**Output esperado:** El primero deja `savingsMovement` y `savingsGoal` en null; el segundo desvincula (el saldo pasa al fondo).
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-015 — list_expenses
**Herramienta probada:** `list_expenses` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ type: "ahorro" }`, `{ savingsMovement: "retiro" }`, `{ savingsGoalId }`, `{ savingsMovement: "x" }`
**Output esperado:** Filtros correctos y combinables; cada fila trae `savingsMovement` y `savingsGoal`; el valor inválido da `isError`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-016 — get_monthly_expense_summary
**Herramienta probada:** `get_monthly_expense_summary` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ year, month }` del mes con un retiro planeado de 300000 y un aporte de 100000
**Output esperado:** `plannedTotal`/`byType.ahorro` incluyen solo el aporte; `savingsWithdrawals { planned: 300000, executed: 0, pending: 300000, count: 1 }`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-017 — get_budget
**Herramienta probada:** `get_budget` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ id }` del presupuesto del 016; luego ejecutar el retiro con `update_expense`
**Output esperado:** `expenses` incluye la fila de retiro pero los totales no; tras ejecutarla `savingsWithdrawals.executed` sube y `executedTotal` no cambia; un retiro con `creditCardId` aparece en `cardTotals`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-018 — update_savings_goal
**Herramienta probada:** `update_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ id, targetAmount: 1500000 }` con 1 aporte ejecutado y 2 futuros; luego `{ id, name: "Viaje 2027" }`; luego un `id` inexistente
**Output esperado:** Suma de aportes sigue igual al objetivo; solo cambian los aportes futuros (D9); el nombre actualiza la descripción de todos los aportes; el `id` inexistente da `isError`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-019 — update_savings_goal
**Herramienta probada:** `update_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Meta cuyo calendario ya terminó (sin meses futuros) con `{ id, targetAmount }`; y una meta `completada` con `{ id, totalMonths }`
**Output esperado:** Ambas `isError` (400).
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-020 — purchase_savings_goal
**Herramienta probada:** `purchase_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ id, amount: <real>, date: <hoy> }` sobre una meta con deseo vinculado y saldo distinto del monto
**Output esperado:** `{ goal, expenseId, contributionsRemoved, fundAdjustment }`; meta `completada`; retiro ejecutado vinculado; aportes sin ejecutar del mes en curso en adelante eliminados; deseo `comprado`; `get_savings_summary` refleja `fundAdjustment` (sobrante suma, faltante resta).
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-021 — purchase_savings_goal
**Herramienta probada:** `purchase_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Repetir sobre la misma meta; y con `amount: 0`
**Output esperado:** `isError` (400) en ambos; sin retiro duplicado.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-022 — cancel_savings_goal
**Herramienta probada:** `cancel_savings_goal` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `{ id }` de una meta activa con 1 aporte ejecutado
**Output esperado:** Meta `cancelada`; aportes sin ejecutar del mes actual en adelante eliminados; el saldo ejecutado pasa al fondo (`totalBalance` sin cambios); el deseo vinculado no cambia; repetirlo da `isError` (400).
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-023 — duplicate_budget
**Herramienta probada:** `duplicate_budget` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Origen con aportes de meta y un gasto `ahorro`/`retiro` sin meta
**Output esperado:** El destino no tiene los aportes de meta y el retiro conserva `savingsMovement: "retiro"`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-024 — duplicate_expense
**Herramienta probada:** `duplicate_expense` en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Sobre un retiro vinculado a una meta
**Output esperado:** La copia conserva `savingsMovement` y tiene `savingsGoal: null`.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-025 — tools/list
**Herramienta probada:** `tools/list` y tools de lectura en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** Listar tools
**Output esperado:** Existen las 8 tools nuevas; **no** existe `delete_savings_goal`; los inputs de `create_expense`/`update_expense`/`list_expenses` incluyen los campos nuevos.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

### TC-MCP-039-026 — Paridad MCP/REST (AC-18)
**Herramienta probada:** `tools/list` y tools de lectura en `todo-api`
**Precondición:** datos de prueba `[TEST-039]` creados vía API/MCP en desarrollo; rate limit de 10 req/min (agrupar por tandas).
**Input de prueba:** `get_savings_summary` y `list_savings_goals` frente a `GET /finances/savings/summary` y `/goals`
**Output esperado:** Mismos valores.
**Estado:** ✅ Aprobado
**Hallazgos:** Cubierto por el caso del mismo nombre en el e2e de la 039 (suite 94/94 contra una rama de Neon, 2026-12-09); no se ejecutó a mano.

## Resumen de la ronda
- UI: 18 aprobados (TC-039-017 falló y se corrigió en la ronda), 0 fallidos, 0 pendientes. MCP: 26 aprobados vía e2e.
- Observaciones de TC-005/010/011/013/016 corregidas tras la ronda (Guardar fijo a la derecha, texto de aporte aproximado solo al crear, "Compra: …", chip de meta no activa en gris, conteo de aportes al borrar presupuesto); de ellas solo TC-005 se reverificó en pantalla.
- Hallazgos escalados a `spec/backlog.md`: ninguno todavía (pendiente de decidir si se corrigen en este spec).
- Datos creados durante la ronda (gastos de TC-003/004, metas de TC-007/008, retiros de compra) viven solo en la rama de Neon.
- Limpieza de datos de prueba: ✅ Completada (rama de Neon `spec-039-manual-tests` borrada).
