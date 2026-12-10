# Backlog — deuda técnica y hallazgos diferidos

> Registro de deuda técnica detectada durante la implementación o revisión de
> specs, y de hallazgos de rondas de pruebas manuales que no se corrigen en la
> sesión donde se detectan. Cada entrada referencia el spec que la originó.

## spec-024 — Completar subtareas automáticamente al completar la tarea padre

- **Cascada no atómica.** `ActivitiesService.completeSubtaskTree()`
  (`backend/src/activities/activities.service.ts`) ejecuta un `save()` del
  padre y luego un `UPDATE` por nivel del árbol de subtareas, todos como
  statements independientes, sin transacción. Si un nivel intermedio falla,
  el padre queda persistido como `completed` pero el árbol de subtareas queda
  parcialmente completado, y el cliente recibe un 500 pese a que el padre sí
  se guardó. Para el volumen actual de la app es tolerable, pero envolver la
  operación completa en `manager.transaction(...)` (o resolverla con un CTE
  recursivo en un solo statement) eliminaría el estado inconsistente.
  Detectado en revisión de código previa a `[DONE]`.

- **Test unitario superficial del recorrido recursivo.**
  `backend/src/activities/activities.service.spec.ts` (describe
  `completeSubtaskTree() recursive traversal`) verifica que `find` se llama 3
  veces y que `set` recibe `status: COMPLETED`, pero no asserta los
  `parentIds` pasados a cada `find` ni los `ids` del `where('id IN (:...ids)')`
  por nivel, ni ejercita explícitamente la guarda anti-ciclo (`visited`). El
  test pasaría igual si la implementación solo actualizara el primer nivel.
  La recursión real queda cubierta por el caso e2e `TC-024-02`
  (`backend/test/e2e-024-completar-subtareas-con-tarea-padre.e2e-spec.ts`),
  por eso no bloqueó el `[DONE]`, pero conviene reforzar el unitario con
  asserts explícitos en una próxima pasada por el módulo de actividades.

- **`visited` no incluye `rootId`.** En `completeSubtaskTree()`, si existiera
  un ciclo hipotético en la relación auto-referencial `parent`, el propio
  `rootId` podría reaparecer como "hijo" y recibir un `UPDATE` redundante a
  `completed`. Es inocuo (la terminación está garantizada porque `visited`
  crece monótonamente y el bucle corta cuando `childIds.length === 0`), pero
  `visited.add(rootId)` al inicio del método lo dejaría cerrado del todo.

- **`take(500)` silencioso en `findByMonth()` (Cronograma, spec-025).**
  `ActivitiesService.findByMonth()` (`backend/src/activities/activities.service.ts`)
  aplica un `take(500)` de seguridad sobre el rango visible de la grilla
  mensual, sin paginar. Si un mes acumulara más de 500 actividades de nivel
  superior, la respuesta se trunca en silencio — ni la UI (`ScheduleView`) ni
  el agente vía `get_activities_by_month` reciben ninguna señal de que el
  set está incompleto; ambos ven un array "completo" que no lo es. Para el
  volumen actual de la app (uso personal) es un límite muy lejano, pero si
  se vuelve relevante, agregar un indicador de truncamiento en la respuesta
  (ej. un campo `truncated: boolean` o un total aparte) evitaría el
  silencio. Detectado en revisión de código de spec-025, no bloqueó el
  `[DONE]`.

## spec-027 — Limpieza del modelo de Activity: eliminar `notionUrl`, `isRecurring` y `type`

- **Aviso "tiene instancias generadas" no comprueba el conteo real.**
  `ActivityForm.tsx` (`hasInstances = initial?.isTemplate && initial?.id`)
  muestra el aviso "Este template tiene instancias generadas. Los cambios
  afectarán las instancias futuras pendientes." con solo comprobar que la
  actividad es plantilla (`isTemplate`) y tiene `id` — no consulta
  `GET /activities/:id/instances` ni ningún conteo real. El aviso aparece
  igual aunque la plantilla no tenga ninguna instancia generada todavía
  (por ejemplo, recién creada, antes de que corra el cron de medianoche).
  No es un bug introducido por spec-027 (el componente ya existía así antes),
  detectado durante la ronda manual de `test-027` (TC-027-006). Corregirlo
  requeriría cargar el conteo de instancias al abrir el modal de edición —
  bajo impacto, no bloquea nada.

## spec-030 — Diferir actividades: `deferUntil`

- **`findWithoutProject()` (Backlog) no excluye plantillas (`isTemplate = true`).**
  A diferencia de `findToday()`, `findThisWeek()`, `findTomorrow()` y
  `findOverdue()` (que sí filtran `activity.isTemplate = false`),
  `findWithoutProject()` (`backend/src/activities/activities.service.ts`) no
  tiene ese filtro — una plantilla recurrente sin proyecto aparece en el
  Backlog junto con actividades normales. Es un comportamiento preexistente,
  ajeno al alcance de `deferUntil` (spec-030 solo agregó el filtro de
  diferidas a esta consulta, sin tocar su lógica de `isTemplate`). Detectado
  al redactar spec-030 (ver "Decisiones ya resueltas", punto 2). Corregirlo
  implicaría agregar `.andWhere('activity.isTemplate = false')` a
  `findWithoutProject()` — bajo riesgo, pero cambia qué se ve hoy en Backlog,
  por lo que requiere confirmación del usuario antes de aplicarlo.

- **El `EmptyState` de Hoy/Semana/Vencidas/Backlog no distingue "vacío de
  verdad" de "todo diferido".** Cuando todas las actividades que
  corresponderían a una vista quedan ocultas por `deferUntil`, la vista
  muestra el mismo mensaje genérico que cuando no hay datos en absoluto (ej.
  Backlog: "El backlog está vacío. Agrega tu primera tarea."), sin ningún
  matiz que indique que hay actividades diferidas. Detectado en la ronda
  manual de `test-030` (TC-030-011), vaciando temporalmente el Backlog real
  (con autorización explícita del usuario, datos restaurados de inmediato
  tras la verificación). Es un hallazgo de copy/UX, no de lógica — el
  filtrado de `deferUntil` funciona correctamente. Corregirlo requeriría que
  `EmptyState` (o las vistas que lo consumen) sepa distinguir "sin datos" de
  "datos ocultos por diferimiento", fuera del scope de spec-030.

- **`create_activity`/`create_recurring_activity` corregidas — el resto de
  tools de escritura del servidor MCP puede tener el mismo gap latente, sin
  confirmar.** Se detectó (rondas manuales de `test-030`/`test-031`,
  `TC-MCP-030-004` y `TC-MCP-031-003`) que ninguna tool MCP rechazaba claves
  no declaradas en su input — las descartaba silenciosamente en vez de dar
  un error de validación:
  - `create_recurring_activity` no rechazaba `deferUntil` (`TC-MCP-030-004`,
    criterio 2): el spec esperaba `MCP error -32602`, igual que con un valor
    fuera de enum (ej. `TC-MCP-029-003`), pero la plantilla se creaba con
    éxito y el campo simplemente no se persistía.
  - `create_activity` no rechazaba `scheduledForToday` (nombre viejo del
    campo, `TC-MCP-031-003`): mismo patrón — la actividad se creaba con
    éxito y el campo se descartaba sin aviso.

  Causa raíz: ningún `server.tool(...)` de `backend/src/mcp/mcp.service.ts`
  usa `.strict()` en su shape Zod, así que por defecto Zod descarta
  cualquier clave no declarada del input en lugar de lanzar un error —
  a diferencia del rechazo por **valor** inválido dentro de un campo sí
  declarado (ej. `horizon` en `TC-MCP-029-003`), que sí funciona porque ahí
  el rechazo lo hace el propio `z.enum()`.

  **Corregido (2026-08-17), alcance quirúrgico aprobado por el usuario:**
  `create_activity` y `create_recurring_activity` migradas de `server.tool()`
  a `server.registerTool()` con `z.object({...}).strict()` — ambas rechazan
  ahora explícitamente cualquier clave no declarada (`MCP error -32602:
  Unrecognized key: "..."`). `TC-MCP-030-004` y `TC-MCP-031-003`
  re-verificados en verde; suite completa confirmada por `@tester` sin
  fallos nuevos. `docs/mcps/asistente-personal.system-prompt.md` actualizado
  para reflejar el rechazo explícito.

  **Pendiente (deuda técnica, sin resolver):** el fix se limitó a las 2
  tools probadas como rotas, por decisión explícita del usuario de mantener
  el alcance quirúrgico. El resto de tools de escritura de `mcp.service.ts`
  (`update_activity`, `create_project`, `update_project`, `create_expense`,
  `update_expense`, y las demás `create_*`/`update_*` de finanzas — unas
  ~30 en total) usan el mismo patrón `server.tool()` sin `.strict()` y
  podrían tener el mismo gap latente, sin confirmar caso por caso. Evaluar
  el alcance completo antes de decidir si conviene una pasada sistémica.

## spec-033 — Estado `testing`: trabajo hecho, pendiente de probar

- **`ActivityForm.tsx` corre `dueDate` un día hacia atrás en cada guardado,
  para cualquier actividad con hora distinta de medianoche.**
  Detectado en la ronda manual de `test-033` (TC-033-002), sin relación con
  el estado `testing` en sí — es un bug del manejo de `dueDate` en el
  formulario, preexistente, expuesto al guardar cualquier cambio de estado.
  - `initial.dueDate.slice(0, 10)` (línea ~135) trunca el `dueDate` original
    a `YYYY-MM-DD` para poblar el `<input type="date">`, descartando
    cualquier componente de hora que tuviera (ej. `T12:00:00`).
  - Al guardar, `values.dueDate || null` (línea ~182) reenvía ese string
    "solo fecha" tal cual al backend — **en todo guardado del formulario**,
    haya cambiado o no el campo Fecha límite.
  - El backend persiste ese string date-only como medianoche UTC
    (`2026-08-17T00:00:00.000Z`). En una zona horaria de offset negativo
    (Colombia, UTC-5), medianoche UTC es las 7pm del día anterior — la UI
    muestra "16 de ago" para una actividad guardada como "17 de ago".
  - Reproducido de forma determinística: una actividad con `dueDate:
    "2026-08-17T12:00:00"` guardada sin tocar ningún campo (solo abrir el
    formulario y pulsar Guardar) queda con `dueDate:
    "2026-08-17T00:00:00.000Z"`, un día antes en la UI.
  - Corregirlo implica que `ActivityForm` preserve el componente de hora
    original al reconstruir el payload (o que el backend interprete
    fechas-solo-día en la zona horaria de la app, no en UTC) — fuera del
    alcance de spec-033, que no toca `dueDate` ni `ActivityForm` más allá de
    agregar la opción de estado.

## spec-035 — Unificación de presupuesto y gastos

- **`BudgetsService.findAll()` hidrata todos los `expenses` de cada
  presupuesto de la página, solo para calcular `plannedTotal`.**
  (`backend/src/finances/budgets.service.ts`) — cada `GET /finances/budgets`
  hace `leftJoinAndSelect('budget.expenses', ...)` con join a `debt`, trae
  todas las filas de gasto de cada presupuesto listado y luego suma en
  memoria. `BudgetsView` (la única vista que consume este endpoint) no
  necesita el detalle de gastos, solo el conteo y el total planeado. Para el
  volumen actual (uso personal) es intrascendente, pero si un presupuesto
  acumula muchos gastos, el listado se vuelve más pesado de lo necesario.
  Corregirlo implica una agregación `SUM`/`COUNT` por `budgetId` en el propio
  query en vez de traer las entidades completas — fuera del alcance
  quirúrgico de spec-035, que reutilizó el patrón de `findOne()` por
  simplicidad. Análogo al hallazgo ya registrado de `findByMonth()` en
  spec-024, aunque aquí no hay truncamiento silencioso, solo sobre-fetch.
- **`Expense.executionStatus` no tiene `@ApiProperty` en la entidad**
  (`backend/src/finances/entities/expense.entity.ts`) — es un campo calculado
  no persistido (ver "Semántica derivada" en spec-035), documentado con un
  comentario pero sin decorador Swagger, así que no aparece tipado en
  `/api/v1/docs` aunque el backend sí lo devuelve en cada respuesta. Bajo
  impacto (cosmético, no afecta el contrato real), pendiente si se retoma
  trabajo en la documentación Swagger del módulo de finanzas.
- **Gap de validación `.strict()` en tools MCP — reducido, no cerrado.**
  Continuación del hallazgo de spec-030: `create_expense`, `update_expense` y
  `create_budget` se migraron a `server.registerTool()` con `.strict()` como
  parte de la Fase 6 de spec-035 (mismo precedente de `create_activity`). El
  resto de tools de escritura de `mcp.service.ts` (`update_project`,
  `create_income`, y las ~25 restantes) sigue sin `.strict()`. Sin cambios
  respecto de la evaluación pendiente ya registrada en spec-030.
- **Previsualización de `DuplicateBudgetForm` sobrecuenta los gastos a
  copiar cuando hay cuotas de deuda en el mes.** (`frontend/src/components/finances/DuplicateBudgetForm.tsx:85`)
  — el texto "Se copiará solo el plan: N gastos planeados..." cuenta
  `origin.expenses.filter(e => e.plannedAmount != null).length`, sin restar
  los gastos con `debt != null` (excluidos del duplicado por decisión 9,
  heredada de spec-026). Detectado en ronda manual de `test-035`
  (TC-035-009): con una cuota de deuda en el mes origen, el modal anunciaba
  "5 gastos planeados" antes de confirmar, y el resultado real fue "4
  gastos planeados copiados" — el comportamiento real es correcto, solo la
  previsualización es optimista. Corregirlo implica replicar en el
  frontend el mismo filtro `expense.debt == null` que ya aplica
  `BudgetsService.duplicate()` en el backend.
- **Badge "Sin presupuesto" en `ExpenseCard.tsx` es una etiqueta engañosa.**
  (`frontend/src/components/finances/ExpenseCard.tsx:56-72`,
  `statusBadge()`) — se muestra cuando `executionStatus === 'executed' &&
  !expense.plannedAmount`, es decir, "ejecutado sin `plannedAmount`" (sin
  plan). El texto sugiere en cambio que el gasto no tiene `budgetId`
  asignado, que es un campo distinto. Detectado en ronda manual de
  `test-035` (TC-035-014): gastos auto-vinculados a un presupuesto por
  fecha (con `budgetId` real) se etiquetan igual que uno genuinamente sin
  presupuesto. Corregirlo implica cambiar el texto a algo como "Sin plan" o
  agregar una condición/etiqueta separada para "sin presupuesto" basada en
  `expense.budget == null`.
  **Cerrado por spec-040:** `ExpenseCard` se eliminó.
- **Inconsistencia de nombre del identificador entre tools MCP del dominio
  de finanzas.** (`backend/src/mcp/mcp.service.ts`) — `update_expense`
  espera el campo `id`; `duplicate_expense` espera `expenseId`;
  `duplicate_budget` espera `sourceBudgetId` (no `budgetId`, que sí es el
  nombre correcto en `create_expense`/`update_expense`/`list_expenses`).
  Detectado en ronda manual de `test-035` (TC-MCP-035-006/010/011): un
  agente que generaliza el nombre del campo desde una tool a otra del mismo
  dominio falla con `Unrecognized key` o "expected string, received
  undefined". No es un bug de validación (cada schema es internamente
  correcto y consistente con su propio DTO), pero es fricción evitable —
  unificar el nombre del identificador entre las tools de un mismo dominio
  (ej. todas `id`, o todas `<recurso>Id`) mejoraría la ergonomía del MCP
  para agentes.

## spec-034 — Corrección del listado de actividades y filtros por estado

- **`frontend/CLAUDE.md` (sección "Interfaces principales") sigue muy
  desactualizado más allá de lo que corrigió este spec.** Se corrigió el
  enum `ActivityStatus` (faltaban `testing`/`waiting`) y se eliminó la ruta
  inexistente `GET /activities/type/:type`, pero la interfaz `Activity`
  documentada ahí sigue arrastrando `scheduledForToday` / `notionUrl` /
  `isRecurring` (eliminados en spec-027/spec-031) y le faltan los campos
  vigentes desde entonces: `scheduledFor`, `deferUntil`, `waitingFor`,
  `waitingSince`, `completedAt`, `postponementCount`. Se dejó un comentario
  inline señalándolo y remitiendo a `types/index.ts` como fuente de verdad
  real. Reescribir el snippet completo quedó fuera de este spec (no era el
  scope aprobado por el usuario) — hacerlo en una pasada dedicada de
  limpieza de documentación.
- **`backend/CLAUDE.md` documentaba `GET /activities/type/:type`**, una ruta
  que no existe en `activities.controller.ts` (no hay `type` en el modelo
  desde spec-027). Se corrigió al mismo tiempo que se documentaban los
  filtros nuevos de spec-034, por estar en la misma tabla — no es parte del
  alcance funcional de este spec, solo higiene de documentación adyacente.
- **`backend/CLAUDE.md` tampoco documentaba `GET /activities/deferred`**
  (existe desde spec-030). No se agregó en esta pasada para no ampliar el
  scope de documentación más allá de lo tocado por spec-034 — pendiente.
- **Falta un `TC-034` dedicado a "tab Completadas + búsqueda activa" en
  ProjectDetail.** `@reviewer` encontró (y se corrigió antes del commit) un
  bug real donde "Limpiar completadas" podía borrar actividades de cualquier
  estado si había una búsqueda escrita con el tab Completadas seleccionado —
  ni TC-034-013 (búsqueda + tabs) ni TC-034-018 (texto del diálogo) cubrían
  esa combinación específica. La corrección quedó verificada por
  tipos/build/lint, pero no se volvió a ejecutar en el navegador (los
  servidores y los datos de prueba ya estaban desmontados). Si se abre una
  ronda de regresión sobre `/projects/:id`, agregar ese caso.
- **`TC-034-E2E-08`/`TC-034-E2E-11` tienen un riesgo residual menor de
  flakiness** bajo `npm run test:e2e` (BD compartida en paralelo):
  `/activities/overdue` y `/activities/without-project` no aceptan `status`
  para acotar (fuera de la Fase 1 del spec, que solo lo agregó a
  `findAll`/`findByProject`), así que sus aserciones positivas dependen de
  `limit: 100` como única mitigación. Si algún día se vuelven intermitentes,
  extender `status`/`dueFilter` a `findWithoutProject` (y considerar si
  `findOverdue` también debería aceptarlos) resolvería la causa raíz.
- **`test/jest-e2e.json` no fija `maxWorkers: 1`**, así que todas las suites
  `e2e-*` corren en paralelo contra la misma BD de desarrollo compartida —
  causa raíz genérica detrás de cualquier flakiness de este tipo, no solo la
  de spec-034. Fijarlo a 1 worker lo resolvería de raíz para toda la suite,
  pero es un cambio de configuración global fuera del alcance de este spec.

## Deuda detectada durante spec-036 (modo de colaboración con Claude)

- **`backend/CLAUDE.md` sigue desactualizado** en la entidad `Activity` y los
  enums: lista `get_activities_by_type` (eliminada en spec-027); la tabla de
  `Activity` mantiene `type`, `scheduledForToday`, `notionUrl` e `isRecurring`
  y omite `deferUntil`, `scheduledFor`, `waitingFor`/`waitingSince`,
  `completedAt` y `postponementCount`; `ActivityStatus` aparece sin
  `testing`/`waiting`; faltan las migraciones `1787000000000`–`006`, la ruta
  `GET /activities/deferred` y las tools `get_activities_summary` /
  `get_deferred_activities`. spec-036 solo añadió lo suyo (`mode`).
- **`frontend/DESIGN.md`**: la tabla de badges de estado no incluye `testing`
  ni `waiting`, y documenta `on_hold` en gris cuando el código lo usa en
  púrpura.
- **`frontend/CLAUDE.md`**: el snippet de `Activity` arrastra campos
  eliminados (ya registrado arriba, spec-034); `mode` no se añadió al snippet.

## Deuda detectada durante la ronda manual de spec-036

- **El frontend no puede listar ni editar plantillas recurrentes.** Desde
  spec-034 `/activities` y `/activities/project/:id` excluyen las plantillas
  por defecto, y ninguna página del frontend envía `includeTemplates`
  (declarado en `types/index.ts`). Resultado: el formulario con
  `hasInstances` y los botones "Recurrente"/"Cancelar instancias futuras" de
  `ActivityCard` son código inalcanzable, y `TC-036-004` no se puede ejecutar
  por la UI. La propagación de `mode` de plantilla a instancias sí funciona
  (verificada por API).
- **La API de creación no permite generar instancias de plantillas** (el DTO no acepta
  `templateId`/`instanceDate`) y el cron no corre con `NODE_ENV=test`, por lo
  que las pruebas manuales de recurrencia necesitan un script que llame a
  `ActivitiesService.generateInstanceForDate`. Los casos `test-NNN` que digan
  "creada vía API con `templateId`" son incorrectos.
- **Throttler (10 peticiones/min) activo en `development`** (solo se omite con
  `NODE_ENV=test`): el uso normal de la UI lo supera con facilidad.
- **Móvil (375 px):** el botón "+ Actividad" del encabezado de `ProjectDetail`
  queda parcialmente cortado.

## Deuda preexistente detectada en la revisión de spec-036

- **Tests e2e con errores de tipos:** `authCookies` (string vs `string[]`) en
  todos los `backend/test/e2e-*.e2e-spec.ts` (aparece al compilar con
  `tsconfig.json` completo) y `activities.service.spec.ts:1086/1089`
  (`completedAt` posiblemente `null`).
- **eslint en `backend/src/activities/dto/create-activity.dto.ts:139/140/151`**
  (`recurrenceFrequency`).
- **Los tests e2e y el spec nuevo arrastran el patrón `any`** (cientos de avisos
  de eslint por archivo en `e2e-034`, `e2e-035`, `e2e-036`): tiparlo con
  helpers reduciría el ruido de `npm run lint`.
- **`npm run lint` del frontend falla con 4 errores** en archivos ajenos a
  spec-036: `pages/Login.tsx:38` y (`ExpensesView.tsx` se eliminó en spec-040)
  `services/auth.service.ts:5,14`.
- **Aviso de chunk > 500 kB en `npm run build` del frontend** (code-splitting
  por ruta pendiente).
- **Dos e2e fallan por motivos ajenos a las specs recientes:**
  `auth.e2e-spec` › `POST /mcp` › TC-014 (espera 200 pero el transporte MCP
  responde 406: el test no envía `Accept: application/json, text/event-stream`)
  y `app.e2e-spec` › `/ (GET)` (test plantilla de Nest que espera "Hello World!"
  en `/`; el backend usa el prefijo global `/api/v1`).
- **Los e2e fijan `DB_HOST=localhost` y `NODE_ENV=test` dentro de cada archivo**
  (`setupTestEnv()`), por lo que no se pueden apuntar a otra base (ej. una
  Neon de desarrollo) sin copiar los archivos. Leer `DB_*` del entorno con
  valor por defecto local lo resolvería.
- **Menores del revisor de spec-036:** `MODE_NONE` vive en el servicio y el
  literal `'none'` se repite en DTOs y MCP (moverlo a
  `common/enums/activity-mode.enum.ts`); `MODE_VALUES` del MCP está escrito a
  mano en vez de derivarse del enum; la descripción de `byMode` ("sigue
  completo") es ambigua con `mode` acotado; `ModeBadge` pone el contexto solo en
  `title` (añadir `sr-only`); `id="activity-mode"` fijo en `ActivityForm`
  (usar `useId()`); `get_activities_by_mode` con `status: []` vuelve en
  silencio a la lista por defecto; los casts a `any` del bloque de spec-036 en
  `activities.service.spec.ts:1902-1915` ya no hacen falta; `CLAUDE.md` raíz,
  "Entidades del dominio → Activity", no menciona `mode`.

## spec-038 — Navegación entre presupuestos y orden de gastos

- **`paymentDate` no se muestra ni edita en `ExpenseForm` / `ExpensesView`.**
  Solo se gestiona desde el detalle del presupuesto y el MCP. Como
  `ExpenseForm` no envía el campo, un PATCH desde allí no la borra. Posible
  mejora: exponerla en la vista de gastos.
  **Cerrado por spec-040:** `ExpensesView` se eliminó.
- **La edición inline de `BudgetDetailView` no puede borrar `plannedAmount`,
  `amount` ni `date`** (preexistente a spec-038). En `saveEditing`, vaciar el
  campo asigna `undefined`, que JSON omite, así que el backend conserva el
  valor. Solución: enviar `null` explícito (y que el DTO lo admita), como ya
  se hace con `paymentDate`.
  **Cerrado por spec-040:** la edición inline envía `null`.
- **Orden de gastos al duplicar un presupuesto.** Las copias comparten
  `createdAt` (`now()` de la transacción) y `sortBudgetExpenses()` desempata por
  `id`, así que los gastos sin fecha de pago no conservan el orden relativo del
  origen (visto en test-038, TC-038-007). Mejora: escalonar `createdAt` o
  preservar el orden al copiar.
- **El botón de navegación deshabilitado se ve muy tenue en modo oscuro**
  (`opacity-30`); el modo claro no se verificó (test-038, TC-038-002).

## spec-035 — e2e con datos reales

- Los casos `AC-9` de deudas ("editar la deuda regenera solo las cuotas
  futuras" y "eliminar la deuda desasocia las cuotas vencidas…") buscan la cuota
  en `GET /expenses?year&month`, que pagina de 20 en 20. Con una copia de
  producción (muchos gastos en el mes actual y el anterior) la cuota queda fuera
  de la primera página y fallan (44/46 al correr `e2e-035` contra Neon, 2026-12-09).
  Sin confirmar contra una base limpia; si el diagnóstico es correcto, pasar
  `limit=100` en esas consultas.

## spec-039 — Ahorros y metas (fuera de alcance)

- `sync-contributions` idempotente para metas (equivalente a
  `sync-budget-items` de deudas): recrear aportes futuros borrados a mano.
- Reabrir metas completadas o canceladas.
- Aportes extraordinarios con regeneración automática del calendario.
- Completar una meta automáticamente al alcanzar el objetivo (hoy sigue
  `activa` hasta registrar la compra o cancelarla).
- Vincular el ahorro a una `Account` real.
- Varios bolsillos libres además del fondo general.
- Exponer `delete_savings_goal` en el MCP (hoy solo REST/UI, como `delete_debt`).
- Corregir en el `CLAUDE.md` raíz la plantilla del nombre e2e
  (`e2e-NNN-slug.spec.ts`): Jest solo ejecuta `*.e2e-spec.ts`.
- e2e 039, AC-6 "una meta activa aparta su saldo ejecutado": un 404 aislado en
  `POST /finances/savings/goals` (2026-12-09, contra Neon) que no se reprodujo.
  Si reaparece, imprimir el cuerpo de la respuesta.
- Faltan casos e2e de la 039 para las guardas de la revisión: 400 al cambiar
  `budgetId` de un aporte materializado; 400 ante `null` en un campo no nulable
  de `PATCH /finances/savings/goals/:id`; `purchase` no marca `comprado` un deseo
  que ya no está `pendiente`.
- Al reducir `totalMonths` con un aporte adelantado fuera del calendario nuevo,
  se conserva con descripción "Aporte k/N" con k > N.

## spec-040 — Presupuesto unificado

- **La migración 005 usa el `createdAt` en UTC** para los gastos sin fecha: uno
  creado a fin de mes por la noche (hora de Colombia) cae en el mes siguiente.
- **El filtro "Solo planeados" del detalle significa "sin ejecutar"**: un gasto
  con plan y ejecución solo aparece en "Solo ejecutados" (ronda test-040,
  TC-040-006). Se conservó el criterio del filtro `planned` de la API.
- **La barra de scroll horizontal de la tabla de gastos se ve blanca en modo
  oscuro** (TC-040-016).
- **Sin probar:** la redirección de `/finances/expenses` cuando el mes en curso
  no tiene presupuesto (TC-040-002).
- **Los e2e de specs anteriores (035, 037, 038) no borran los presupuestos que
  ahora se auto-crean**: dejan residuo en la base de pruebas y `e2e-038` AC-3
  depende de que nadie deje presupuestos de años posteriores a los suyos.

## spec-041 — Vehículos, trayectos y costos

- Alertas de "próximo mantenimiento" (último odómetro + intervalo).
- Tabla de historial de precios de combustible.
- Vehículos eléctricos (kWh).
- Importar trayectos desde GPS / Google Maps.
- Bloqueo bidireccional entre `Expense` y su registro de vehículo (hoy editar
  el gasto desde el presupuesto no actualiza el registro).
- `vehicleId` en metas de ahorro.
- Editar la fecha de un tanqueo o borrarlo no recalcula el precio vigente del
  combustible: un tanqueo con fecha futura equivocada impide que los siguientes
  lo actualicen hasta esa fecha. Se corrige a mano desde `/vehicles`.
- `assertOdometer` corre fuera de la transacción: dos tanqueos simultáneos
  pueden dejar odómetros incoherentes.
- Al pasar un gasto generado a aporte de ahorro, el 400 habla del vehículo y no
  del tipo.
- e2e: `app.e2e` (`GET /`) y `auth.e2e` TC-014 fallan también en `development`;
  `spec-039` es intermitente contra una base remota (tiempos de espera).
- Calculadora: el texto "Solo para este cálculo" bajo el precio manual quedó
  desactualizado (al guardar el trayecto se ofrece registrarlo).
- La confirmación de precio muestra el tipo en minúscula ("extra").
- Formulario de vehículo: los campos se desalinean cuando un rótulo ocupa dos líneas.
- El filtro de año de la lista de presupuestos solo llega a 2029 (anterior a spec-041).
