# test-040 — Presupuesto unificado: gastos e ingresos del mes en el presupuesto, y eliminación de CDTs

## Datos de prueba
> Recursos creados vía API para ejecutar estos casos. Todas las descripciones
> llevan el prefijo `[TEST-040]` para ubicarlas y detectar restos al limpiar.
> Se usan meses futuros sin presupuesto (2029-03 … 2029-08). Deben eliminarse
> al cerrar la ronda (orden inverso a la creación: ingresos, gastos, tarjeta,
> presupuestos). Se completa al montar los datos.
>
> **Ojo con los presupuestos auto-creados:** varios casos hacen que el backend
> cree presupuestos (`"Presupuesto <Mes> <Año>"`) sin que se pidan por API. Al
> limpiar, consultar `GET /finances/budgets?year=2029` y borrar **todos** los de
> 2029-03 … 2029-08 que no estuvieran antes de la ronda; el borrado arrastra sus
> gastos (cascada) pero **no** los ingresos, que hay que borrar por id.
>
> Antes de empezar: anotar los presupuestos que ya existen en 2029 (deberían ser
> ninguno) y si existe el presupuesto del mes en curso (lo necesita TC-040-002).

| Recurso | Endpoint de creación | Identificador | Eliminado |
|---------|----------------------|---------------|-----------|
| Presupuesto 2029-03 "[TEST-040] Marzo base" (TC-003…008) | `POST /finances/budgets` | `f2ce5716-03ba-4e58-ba66-ba7da474a50d` | ✅ |
| Gasto planeado "[TEST-040] Arriendo" 500000 (TC-005, 006, 008) | `POST /finances/expenses` (`budgetId` 2029-03, `plannedAmount`) | `12306fd5-2576-47fa-b5cd-f70a2e5a3223` | ✅ |
| Gasto ejecutado "[TEST-040] Mercado" 120000 (TC-005, 006) | `POST /finances/expenses` (`budgetId` 2029-03, `amount`, `date` 2029-03-05) | `de1781ed-12cd-4923-a776-999c69c77678` | ✅ |
| Gasto planeado+ejecutado "[TEST-040] Internet" plan 80000 / real 80000 (TC-005) | `POST /finances/expenses` | `081837de-9147-4b53-bff9-9ee745e739fb` | ✅ |
| Tarjeta de crédito "[TEST-040] Tarjeta" (TC-007) | `POST /finances/credit-cards` | `cd082a4e-d4fb-47e1-a2ef-ba9cea70bc91` | ✅ |
| Gasto con tarjeta "[TEST-040] Cena con tarjeta" (TC-007) | `POST /finances/expenses` (`creditCardId`) | `cbbf9075-bbc3-4c14-a0c1-2f61db390970` | ✅ |
| Ingreso "[TEST-040] Sueldo" 3000000, 2029-03-01 (TC-009, 010) | lo crea el usuario en TC-009 | — | ✅ |
| Ingreso "[TEST-040] Freelance" 500000, 2029-03-15 (TC-010) | `POST /finances/incomes` | `6bca784d-36f2-4452-9f01-72232c2995e6` | ✅ |
| Presupuesto 2029-04 "[TEST-040] Abril destino" (TC-013) | `POST /finances/budgets` | `e116b9ba-be46-457a-9ae2-1c03eac7da2a` | ✅ |
| Gasto planeado "[TEST-040] Propio de abril" 30000 en 2029-04 (TC-013) | `POST /finances/expenses` | `3671541f-c53c-4a9d-a914-bf0200bffdd4` | ✅ |
| Presupuesto 2029-08 "[TEST-040] Borrar con ingresos" (TC-014) | `POST /finances/budgets` | `78df6229-04f3-48ff-b5af-5008b6ae3548` | ✅ |
| Ingreso "[TEST-040] Ingreso de agosto" 100000, 2029-08-10 (TC-014) | `POST /finances/incomes` | `f154eb0d-11cd-4383-9e68-702c08dba0e4` | ✅ |
| Meta "[TEST-040] Meta" 400000, 2 cuotas desde 2029-03 (TC-015) | `POST /finances/savings/goals` | `9413a9c5-41d8-44f9-a694-82996db95a1a` | ✅ |
| Presupuestos auto-creados 2029-05, 2029-06, 2029-07 (TC-008, 011, 012) | auto (backend) | se borraron con la rama | ✅ |

**Entorno de pruebas:** backend y frontend locales contra la rama desechable de Neon `spec-040-ronda-manual` (`br-frosty-rice-aqyj3spz`), migrada hasta `...06`. Meses de 2029 porque la copia de producción ya tiene presupuestos en 2027
**Fecha de la ronda:** 2026-12-10

## Casos de prueba

> Ronda del 2026-12-10 ejecutada por Claude en el navegador (Chrome) a petición del usuario, con las
> credenciales de prueba de los e2e.

> Casos de UI (`TC-040-NNN`) cubren AC-1, AC-2, AC-6 (por edición), AC-11,
> AC-12, AC-14 (botón), AC-17 y los avisos de T1. El resto de criterios de
> backend (AC-3 … AC-16) los cubre el e2e
> `backend/test/e2e-040-presupuesto-unificado.e2e-spec.ts` y el unit
> `backend/src/finances/budget-calendar.util.spec.ts`. AC-15 (migración) se
> verifica con el ensayo en una rama de Neon (conteos antes/después). AC-18
> lo cubren los casos `TC-MCP-040-*`.

### TC-040-001 — Sidebar y dashboard sin Gastos, Ingresos ni CDTs (AC-1)
**Precondición:** Sesión iniciada, frontend de spec-040 en marcha.
**Datos de prueba usados:** — (navegación)
**Pasos:**
1. Abrir el menú lateral y revisar la sección de Finanzas.
2. Abrir `/finances` (dashboard) y revisar sus tarjetas.
**Resultado esperado:** El sidebar no tiene enlaces a Gastos, Ingresos ni CDTs; siguen Presupuestos, Ahorros, Deudas, Lista de deseos, Cuentas y Tarjetas. El dashboard no muestra tarjetas de Gastos, Ingresos ni CDTs y las demás siguen funcionando.
**Estado:** ✅ Aprobado
**Hallazgos:** Menú y dashboard sin Gastos, Ingresos ni CDTs; quedan Compras, Cuentas, Tarjetas, Deudas, Ahorros y Presupuestos.

### TC-040-002 — Redirecciones de las rutas retiradas (AC-1, T6)
**Precondición:** Anotar si existe presupuesto del mes en curso. Hacer el caso dos veces si se puede: con y sin ese presupuesto.
**Datos de prueba usados:** presupuesto del mes en curso (real o ninguno)
**Pasos:**
1. Escribir en la barra `/finances/expenses`.
2. Escribir `/finances/incomes`.
3. Escribir `/finances/cdts`.
**Resultado esperado:** Con presupuesto del mes en curso, `/finances/expenses` y `/finances/incomes` llevan a su detalle; sin él, a `/finances/budgets`. `/finances/cdts` lleva a `/finances`. Ninguna muestra pantalla en blanco ni 404 y el botón Atrás no queda atrapado en un bucle.
**Estado:** ✅ Aprobado
**Hallazgos:** Con presupuesto del mes en curso: expenses e incomes llevan a Diciembre 2026; cdts a /finances. La variante sin presupuesto del mes no se ejecutó (habría que borrar uno real de la copia).

### TC-040-003 — Registrar un gasto no planeado desde el detalle (AC-2)
**Precondición:** Presupuesto 2029-03 con "Arriendo" (planeado) y "Mercado" (ejecutado). Anotar `executedTotal` y `unplannedTotal` iniciales.
**Datos de prueba usados:** Presupuesto 2029-03 y sus gastos (IDs en la tabla de datos)
**Pasos:**
1. Abrir el detalle del presupuesto 2029-03.
2. Pulsar "Registrar gasto".
3. Observar los valores por defecto del formulario (fecha precargada, estado ejecutado).
4. Ingresar `[TEST-040] Gasto no planeado`, monto 45000, sin monto planeado, y guardar.
**Resultado esperado:** El formulario abre en modo ejecutado, con fecha precargada (hoy si el presupuesto es del mes en curso; si no, el día 1 del mes del presupuesto). Tras guardar, el gasto aparece en la tabla como no planeado, el ejecutado y el "no planeado" suben 45000 y los porcentajes se recalculan sin recargar.
**Estado:** ✅ Aprobado
**Hallazgos:** Abre en modo ejecutado con fecha 2029-03-01. Ejecutado 260.000→305.000 y no presupuestado 180.000→225.000.

### TC-040-004 — Aviso cuando la fecha cae fuera del mes del presupuesto (T1)
**Precondición:** Presupuesto 2029-03 abierto.
**Datos de prueba usados:** Presupuesto 2029-03
**Pasos:**
1. Pulsar "Registrar gasto".
2. Cambiar la fecha a una de otro mes (ej. 2029-05-10) y observar el formulario.
3. Guardar con esa fecha.
4. Volver la fecha a una del mes (2029-03-20) y observar de nuevo.
**Resultado esperado:** Con la fecha fuera del mes aparece un aviso claro de que el gasto se registra en este presupuesto aunque la fecha sea de otro mes; se puede guardar igual y el gasto queda en el presupuesto 2029-03 (no en el de mayo, que no se crea). Con una fecha dentro del mes el aviso desaparece.
**Estado:** ✅ Aprobado
**Hallazgos:** Aviso visible fuera del mes y oculto dentro; el gasto quedó en marzo y no se creó mayo.

### TC-040-005 — Edición inline: vaciar planeado, ejecutado y fecha (AC-6 por edición, AC-17)
**Precondición:** Presupuesto 2029-03 con "Internet" (plan 80000 + real 80000 con fecha), "Arriendo" (solo plan) y "Mercado" (solo ejecutado).
**Datos de prueba usados:** Gastos "Internet", "Arriendo", "Mercado"
**Pasos:**
1. Editar "Internet" en línea: vaciar el monto ejecutado y la fecha; guardar.
2. Editar "Internet" de nuevo: asignar un monto ejecutado y una fecha; guardar.
3. Editar "Internet": vaciar el monto planeado (conserva ejecución); guardar.
4. Editar "Arriendo" (solo plan): intentar vaciar el monto planeado; guardar.
5. Editar "Mercado" (solo ejecutado): intentar vaciar monto y fecha; guardar.
6. Editar "Internet": cambiar solo la fecha de ejecución a otro mes y guardar.
**Resultado esperado:** Los pasos 1-3 se guardan y la fila cambia de estado (planeado / ejecutado / conciliado) con totales actualizados. Los pasos 4 y 5 se rechazan con un mensaje claro porque el gasto se quedaría sin plan ni ejecución; el gasto no cambia. En el paso 6 el gasto sigue en el mismo presupuesto (cambiar la fecha no lo mueve).
**Estado:** ✅ Aprobado
**Hallazgos:** Pasos 1-3 y 6 correctos. En los pasos 4 y 5 el gasto no cambia porque "Guardar" queda deshabilitado, pero sin mensaje que explique por qué (el tooltip dice solo "Guardar"). **Corregido y repetido el 2026-12-10:** la fila muestra el motivo en cada combinación inválida y al completar los datos vuelve a guardar.

### TC-040-006 — Búsqueda por descripción y filtro Todos/Planeados/Ejecutados (AC-17)
**Precondición:** Presupuesto 2029-03 con gastos planeados, ejecutados y conciliados.
**Datos de prueba usados:** Presupuesto 2029-03 y sus gastos
**Pasos:**
1. Escribir "merc" en la búsqueda.
2. Borrar el texto y elegir el filtro "Planeados".
3. Elegir "Ejecutados".
4. Combinar el filtro "Ejecutados" con una búsqueda sin resultados.
**Resultado esperado:** La búsqueda filtra por descripción sin distinguir mayúsculas. "Planeados" muestra solo los gastos con plan; "Ejecutados" solo los con ejecución; "Todos" los restaura. La combinación sin resultados muestra un estado vacío claro. Los totales del encabezado no cambian con los filtros.
**Estado:** ✅ Aprobado
**Hallazgos:** Búsqueda, filtros, estado vacío y totales correctos. "Solo planeados" significa "sin ejecutar" (un gasto con plan y ejecución aparece en "Solo ejecutados"), no "con plan" como dice el caso.

### TC-040-007 — Chip y selector de tarjeta (AC-17)
**Precondición:** Tarjeta `[TEST-040]` y un gasto con tarjeta en el presupuesto 2029-03.
**Datos de prueba usados:** Tarjeta y gasto "Cena con tarjeta"
**Pasos:**
1. Ubicar el gasto con tarjeta y revisar su chip.
2. Editarlo en línea y cambiar la tarjeta por otra / ninguna; guardar.
3. Editar "Mercado" (sin tarjeta) y asignarle la tarjeta; guardar.
4. Revisar el total por tarjeta del presupuesto.
**Resultado esperado:** El gasto muestra el chip de la tarjeta; el selector de la edición permite cambiarla o quitarla; el total por tarjeta se actualiza sin recargar.
**Estado:** ✅ Aprobado
**Hallazgos:** Chip, cambio y quita de tarjeta, y total por tarjeta se actualizan sin recargar.

### TC-040-008 — Duplicar un gasto a otro mes, incluido uno sin presupuesto (AC-17, AC-8 visible)
**Precondición:** "Arriendo" (planeado) en 2029-03; no existe presupuesto 2029-05 (anotarlo).
**Datos de prueba usados:** Gasto "Arriendo", Presupuesto 2029-03
**Pasos:**
1. Pulsar "Duplicar" en la fila de "Arriendo".
2. Elegir destino mayo de 2029 y confirmar.
3. Ir a `/finances/budgets` y abrir el presupuesto de mayo 2029.
4. Repetir con "Mercado" (ejecutado) hacia abril de 2029 (existe).
**Resultado esperado:** El formulario de duplicar pide mes y año. Tras duplicar a mayo aparece el presupuesto "Presupuesto Mayo 2029" (auto-creado) con la copia dentro, y en el origen el gasto sigue intacto. La copia hacia abril se ve en el presupuesto de abril. Las listas se refrescan sin recargar.
**Estado:** ✅ Aprobado
**Hallazgos:** Mayo 2029 auto-creado con la copia; Mercado copiado a abril; origen intacto.

### TC-040-009 — Sección de ingresos del mes: crear (AC-11)
**Precondición:** Presupuesto 2029-03 abierto. Anotar `totalIncome` inicial.
**Datos de prueba usados:** Presupuesto 2029-03
**Pasos:**
1. Ubicar la sección de ingresos del detalle.
2. Crear `[TEST-040] Sueldo` por 3.000.000 con fecha 2029-03-01.
3. Observar la lista, el total de ingresos y los porcentajes del presupuesto.
**Resultado esperado:** El ingreso aparece en la sección (ordenado por fecha), el total de ingresos coincide con la suma de la lista y los porcentajes (gasto sobre ingreso) se recalculan sin recargar.
**Estado:** ✅ Aprobado
**Hallazgos:** Total 500.000→3.500.000 y porcentajes recalculados sin recargar.

### TC-040-010 — Editar y borrar un ingreso actualiza todo sin recargar (AC-12)
**Precondición:** Ingresos "Sueldo" y "Freelance" en 2029-03.
**Datos de prueba usados:** Ingresos "Sueldo" y "Freelance"
**Pasos:**
1. Editar "Freelance": cambiar el monto a 800000 y guardar.
2. Borrar "Freelance" y confirmar en el diálogo.
3. Revisar lista, total de ingresos y porcentajes tras cada paso.
**Resultado esperado:** Cada operación actualiza la lista, el total y los porcentajes sin recargar la página. El borrado pide confirmación y, al cancelarla, no borra nada.
**Estado:** ✅ Aprobado
**Hallazgos:** Editar y borrar actualizan lista, total y porcentajes; cancelar el borrado no borra.

### TC-040-011 — Aviso cuando la fecha del ingreso cae en otro mes
**Precondición:** Presupuesto 2029-03 abierto; no existe presupuesto 2029-06 (anotarlo).
**Datos de prueba usados:** Presupuesto 2029-03
**Pasos:**
1. Crear un ingreso con fecha 2029-06-10 desde la sección de ingresos de marzo.
2. Observar el formulario antes de guardar y la lista después.
3. Abrir `/finances/budgets` y revisar el presupuesto de junio 2029.
**Resultado esperado:** El formulario avisa de que la fecha pertenece a otro mes y que el ingreso aparecerá en el presupuesto de ese mes, no en este. Tras guardar, la lista de marzo no lo muestra; junio tiene un presupuesto auto-creado que sí lo muestra.
**Estado:** ✅ Aprobado
**Hallazgos:** Aviso correcto; el ingreso no aparece en marzo y sí en Junio 2029 (auto-creado).

### TC-040-012 — Presupuesto auto-creado visible en la lista de presupuestos
**Precondición:** No existe presupuesto 2029-07 (anotarlo).
**Datos de prueba usados:** — (el ingreso/gasto se crea durante el caso)
**Pasos:**
1. Desde el detalle de cualquier presupuesto, registrar un ingreso con fecha 2029-07-12 (acepta el aviso de otro mes). Un gasto no sirve para este caso: se registra con `budgetId` explícito y no crea presupuesto.
2. Abrir `/finances/budgets` y buscar julio de 2029.
3. Abrir ese presupuesto.
**Resultado esperado:** Existe "Presupuesto Julio 2029" sin haberlo creado a mano; al abrirlo se ve el ingreso registrado y el total de ingresos coincide.
**Estado:** ✅ Aprobado
**Hallazgos:** Julio 2029 auto-creado con el ingreso.

### TC-040-013 — Duplicar un presupuesto sobre un mes que ya tiene presupuesto (AC-14)
**Precondición:** Presupuesto 2029-03 con gastos planeados; presupuesto 2029-04 "[TEST-040] Abril destino" con un gasto propio.
**Datos de prueba usados:** Presupuestos 2029-03 y 2029-04
**Pasos:**
1. En `/finances/budgets` pulsar "Duplicar" en 2029-03.
2. Elegir abril de 2029 como destino y confirmar.
3. Abrir el presupuesto de abril.
**Resultado esperado:** No aparece error 409: la copia se hace dentro de abril. El presupuesto conserva su nombre "[TEST-040] Abril destino" y su gasto propio, y suma los gastos planeados de marzo (solo plan, sin monto ejecutado ni fecha). Los ingresos de abril no cambian: no se copian los de marzo.
**Estado:** ✅ Aprobado
**Hallazgos:** Sin 409; abril conserva nombre y gasto propio, suma Arriendo (plan) y no recibe ingresos. El diálogo de éxito y la copia de ingresos a un mes nuevo se comprobaron duplicando a septiembre.

### TC-040-014 — Texto del ConfirmDialog al borrar un presupuesto (BudgetsView)
**Precondición:** Presupuesto 2029-08 con un ingreso `[TEST-040]` en su mes.
**Datos de prueba usados:** Presupuesto 2029-08 e ingreso "Ingreso de agosto"
**Pasos:**
1. En `/finances/budgets` pulsar borrar en 2029-08.
2. Leer el texto del diálogo y cancelar.
3. Repetir y confirmar.
4. Consultar `GET /finances/incomes` y buscar "Ingreso de agosto".
**Resultado esperado:** El diálogo advierte que se borran los gastos del presupuesto y que los ingresos del mes **no** se borran (quedan sin mostrarse hasta recrear el mes). Cancelar no borra; confirmar borra el presupuesto y el ingreso sigue existiendo por API.
**Estado:** ✅ Aprobado
**Hallazgos:** El texto advierte que los ingresos no se borran; cancelar no borra; tras confirmar el ingreso sigue en la base.

### TC-040-015 — Aportes de meta y cuotas de deuda conservan sus bloqueos en la edición inline
**Precondición:** Presupuesto con un aporte materializado de una meta de ahorro `[TEST-040]` (crear meta con inicio en 2029-03 vía API; anotar en la tabla de datos).
**Datos de prueba usados:** Meta `[TEST-040]` y su aporte de 2029-03
**Pasos:**
1. Abrir el presupuesto 2029-03 y editar en línea el aporte materializado.
2. Intentar cambiar el tipo, el movimiento o la meta.
3. Cambiar solo el monto y guardar.
**Resultado esperado:** Tipo, movimiento y meta del aporte no se pueden modificar (control deshabilitado o error claro); el monto sí. Los demás gastos mantienen su edición normal.
**Estado:** ✅ Aprobado
**Hallazgos:** Tipo y movimiento deshabilitados, meta sin control; el monto planeado se guarda (210.000). En ventana de 870 px la columna fija de acciones tapa el campo "Real" durante la edición. **Corregido el 2026-12-10:** las acciones pasaron a una línea propia bajo la fila.

### TC-040-016 — Tema oscuro en el detalle de presupuesto
**Precondición:** Tema oscuro activo; presupuesto 2029-03 con gastos e ingresos.
**Datos de prueba usados:** Presupuesto 2029-03
**Pasos:**
1. Abrir el detalle y recorrer tabla de gastos, sección de ingresos, formulario de "Registrar gasto" y diálogos de confirmación.
2. Revisar los chips (planeado, ejecutado, tarjeta) y los avisos de fecha.
**Resultado esperado:** Todo es legible: contraste correcto, sin fondos blancos ni texto invisible, avisos y chips con colores del tema oscuro.
**Estado:** ✅ Aprobado
**Hallazgos:** Legible en modo oscuro (tabla, ingresos, formulario, avisos y diálogo), sin errores en consola. La barra de scroll horizontal de la tabla se ve blanca.

## Casos de MCP

> Se ejecutan contra el servidor `/mcp` en desarrollo (`Authorization: Bearer
> <MCP_API_KEY>`, JSON-RPC por HTTP). **Rate limit: 10 req/min** en un servidor
> real; agrupar los casos por tandas y esperar un minuto entre ellas (el
> `ThrottlerModule` no se registra con `NODE_ENV=test`, así que un e2e no lo
> sufre). Usar meses de 2029 sin presupuesto y descripciones `[TEST-040]`. Los
> presupuestos auto-creados cuentan como datos de prueba a limpiar.

### TC-MCP-040-001 — tools/list sin las 6 tools de CDT (AC-18)
**Herramienta probada:** `tools/list` en `todo-api`
**Precondición:** Servidor de spec-040 en marcha.
**Input de prueba:** `tools/list`
**Output esperado:** 71 tools en total, 44 financieras. Ninguna se llama `list_cdts`, `get_cdt`, `get_active_cdts`, `create_cdt`, `update_cdt` ni `delete_cdt`.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037. Se comprobó el total de 71 tools y ninguna de CDT.

### TC-MCP-040-002 — Llamar a una tool de CDT eliminada
**Herramienta probada:** `create_cdt` (inexistente) en `todo-api`
**Precondición:** Servidor de spec-040 en marcha.
**Input de prueba:** `tools/call` con `name: "create_cdt"` y argumentos cualesquiera
**Output esperado:** Error de tool desconocida (error JSON-RPC o `isError: true`); no se crea nada.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-003 — create_expense en un mes sin presupuesto lo crea (AC-18)
**Herramienta probada:** `create_expense` y `list_budgets` en `todo-api`
**Precondición:** No existe presupuesto 2029-03 (verificar con `list_budgets`).
**Input de prueba:** `create_expense` con `description: "[TEST-040] MCP gasto"`, `type: "basico"`, `amount: 50000`, `date: "2029-03-10"`, sin `budgetId`
**Output esperado:** El gasto devuelto trae `budget` no nulo. `list_budgets` incluye un presupuesto 03/2029 llamado "Presupuesto Marzo 2029" y su `id` es `budget.id`.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-004 — Segundo gasto del mismo mes reutiliza el presupuesto
**Herramienta probada:** `create_expense` y `list_budgets` en `todo-api`
**Precondición:** TC-MCP-040-003 ejecutado (presupuesto 2029-03 auto-creado).
**Input de prueba:** `create_expense` con `date: "2029-03-20"`, `amount: 20000`, sin `budgetId`
**Output esperado:** Mismo `budget.id` que el gasto anterior; `list_budgets` sigue con un solo presupuesto de 03/2029.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-005 — create_expense con budgetId explícito y sin date
**Herramienta probada:** `create_expense` en `todo-api`
**Precondición:** Presupuesto 2029-03 existente (id conocido).
**Input de prueba:** `create_expense` con `plannedAmount: 30000`, `budgetId` del presupuesto, sin `date` ni `amount`
**Output esperado:** Gasto creado solo con plan, vinculado a ese `budgetId`; no se crea otro presupuesto.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-006 — update_expense asigna date a un gasto sin presupuesto (T3)
**Herramienta probada:** `update_expense` en `todo-api`
**Precondición:** Un gasto sin presupuesto (dato heredado; solo existe si se montó por SQL con autorización del usuario) **o**, alternativamente, verificar T3 con un gasto con presupuesto. No existe forma de crear uno sin presupuesto por API tras spec-040: si no se puede montar, dejar el caso como "cubierto por e2e AC-6".
**Input de prueba:** (a) gasto con presupuesto 2029-03: `update_expense` con `amount` y `date: "2029-05-02"`; (b) gasto heredado sin presupuesto: `update_expense` con `amount` y `date: "2029-05-02"`; (c) `update_expense` con `budgetId: null` sobre un gasto con presupuesto.
**Output esperado:** (a) conserva su `budgetId` y no se crea presupuesto de mayo. (b) queda vinculado a "Presupuesto Mayo 2029", creado si faltaba. (c) error de tool (T2).
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037. La variante (b), gasto heredado sin presupuesto, la cubre el e2e AC-6.

### TC-MCP-040-007 — duplicate_expense a un mes sin presupuesto
**Herramienta probada:** `duplicate_expense` y `list_budgets` en `todo-api`
**Precondición:** Un gasto `[TEST-040]` en 2029-03; no existe presupuesto 2029-06.
**Input de prueba:** `duplicate_expense` con `expenseId` del gasto, `month: 6`, `year: 2029`
**Output esperado:** La copia trae `budget` no nulo; `list_budgets` incluye "Presupuesto Junio 2029" y es el de la copia.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-008 — create_income en un mes sin presupuesto y get_budget con incomes (AC-18)
**Herramienta probada:** `create_income`, `list_budgets` y `get_budget` en `todo-api`
**Precondición:** No existe presupuesto 2029-07.
**Input de prueba:** `create_income` con `description: "[TEST-040] MCP ingreso"`, `type: "sueldo"`, `amount: 2000000`, `date: "2029-07-05"`; luego `get_budget` del presupuesto creado
**Output esperado:** `list_budgets` incluye 07/2029 (auto-creado); el ingreso devuelto no tiene `budgetId`; `get_budget` trae `incomes` con ese ingreso y `totalIncome` igual a su suma.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-009 — create_budget duplicado devuelve error de tool (AC-18)
**Herramienta probada:** `create_budget` en `todo-api`
**Precondición:** Presupuesto 2029-03 existente (cualquier origen).
**Input de prueba:** `create_budget` con `name: "[TEST-040] Duplicado"`, `month: 3`, `year: 2029`
**Output esperado:** `isError: true` con mensaje `Budget already exists for month 3/2029` (409); no se crea un segundo presupuesto.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-010 — list_budgets incluye los auto-creados
**Herramienta probada:** `list_budgets` en `todo-api`
**Precondición:** Casos 003, 007 y 008 ejecutados.
**Input de prueba:** `list_budgets` con `year: 2029`
**Output esperado:** Aparecen 03, 06 y 07 de 2029 con nombre autogenerado `"Presupuesto <Mes> 2029"`, sin duplicados por mes.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-011 — get_monthly_expense_summary de un mes con presupuesto auto-creado
**Herramienta probada:** `get_monthly_expense_summary` en `todo-api`
**Precondición:** Gastos de TC-MCP-040-003/004 en 2029-03.
**Input de prueba:** `get_monthly_expense_summary` con `year: 2029`, `month: 3`
**Output esperado:** `executedTotal` = 70000 (50000 + 20000) y `unplannedTotal` = 70000; `budgetId` no nulo en el resumen (`null` solo en meses sin movimientos).
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

### TC-MCP-040-012 — create_expense sin date ni budgetId es error
**Herramienta probada:** `create_expense` en `todo-api`
**Precondición:** Servidor de spec-040 en marcha.
**Input de prueba:** `create_expense` con `description: "[TEST-040] Sin fecha"`, `type: "basico"`, `plannedAmount: 10000`, sin `date` ni `budgetId`
**Output esperado:** Error de validación (`.refine()` del schema) o `isError: true` (400); no se crea ningún gasto.
**Estado:** ✅ Aprobado
**Hallazgos:** Verificado el 2026-12-10 por Claude con un guion JSON-RPC contra una rama de Neon, usando meses de 2037.

## Resumen de la ronda
- Aprobados: 16 UI — Fallidos: 0 — Pendientes: 0 UI
- Aprobados: 12 MCP (por JSON-RPC con un guion, meses de 2037)
- Hallazgos escalados a `spec/backlog.md`: filtro "Solo planeados", barra de scroll en modo oscuro y variante sin probar de TC-040-002
- Limpieza de datos de prueba: ✅ Completada (se borró la rama de Neon `spec-040-ronda-manual` completa)
