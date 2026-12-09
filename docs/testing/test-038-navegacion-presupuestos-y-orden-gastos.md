# test-038 — Navegación entre presupuestos y orden de gastos por fecha de pago

## Datos de prueba
> Recursos creados vía API para ejecutar estos casos. Todas las descripciones
> llevan el prefijo `[TEST-038]` para ubicarlas y detectar restos al limpiar.
> Deben eliminarse al cerrar la ronda (orden inverso a la creación: gastos
> antes que presupuestos). Los identificadores se completan al montar los datos.
>
> Plan de datos propuesto (años lejanos para no mezclarse con presupuestos
> reales; `Y` = año actual + 20):
> - Presupuestos `[TEST-038]` en **marzo Y**, **julio Y**, **diciembre Y** y
>   **febrero Y+1** (meses vacíos entre medio a propósito). Febrero Y+1 debe
>   ser el último presupuesto existente para probar el extremo "siguiente".
> - En **julio Y**, los seis gastos del ejemplo del spec (Mercado, Regalos,
>   Arriendo, Internet, Uber, Gimnasio) con sus fechas.
>
> Nota: el "anterior" de marzo Y será un presupuesto real (el más reciente del
> año actual) — es correcto según D2 y no hay que borrarlo.

| Recurso | Endpoint de creación | Identificador | Eliminado |
|---------|----------------------|---------------|-----------|
| Presupuesto `[TEST-038]` marzo Y | `POST /finances/budgets` | `{{id}}` | ⬜ |
| Presupuesto `[TEST-038]` julio Y | `POST /finances/budgets` | `{{id}}` | ⬜ |
| Presupuesto `[TEST-038]` diciembre Y | `POST /finances/budgets` | `{{id}}` | ⬜ |
| Presupuesto `[TEST-038]` febrero Y+1 | `POST /finances/budgets` | `{{id}}` | ⬜ |
| 6 gastos del ejemplo en julio Y | `POST /finances/expenses` | `{{ids}}` | ⬜ |
| Gastos creados desde la UI / MCP durante la ronda | UI / MCP | `{{ids}}` | ⬜ |
| Presupuesto destino de la duplicación (TC-038-007) | UI | `{{id}}` | ⬜ |

**Entorno de pruebas:** {{desarrollo local / rama de Neon}}
**Fecha de la ronda:** {{fecha}}

## Casos de prueba

### TC-038-001 — Navegar al presupuesto siguiente y anterior saltando meses vacíos
**Precondición:** migración de spec-038 aplicada; presupuestos de marzo, julio y diciembre Y y febrero Y+1 creados.
**Datos de prueba usados:** presupuesto julio Y `{{id}}`.
**Pasos:**
1. Ir a `/finances/budgets/{{id julio Y}}`.
2. Pulsar "Siguiente".
3. Pulsar "Siguiente" otra vez.
4. Pulsar "Anterior" dos veces.
**Resultado esperado:** 2 → diciembre Y (salta agosto–noviembre); 3 → febrero Y+1 (cruza de año, salta enero); 4 → vuelve a diciembre Y y luego a julio Y. La URL cambia a cada `id`, el título y el mes del header se actualizan y los botones indican (tooltip / lector de pantalla) el mes y año destino.
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-038-002 — Botón deshabilitado en el extremo
**Precondición:** febrero Y+1 es el último presupuesto existente.
**Datos de prueba usados:** presupuesto febrero Y+1 `{{id}}`.
**Pasos:**
1. Ir al detalle de febrero Y+1.
2. Intentar pulsar "Siguiente".
3. Navegar con "Anterior" hasta marzo Y y pulsar "Anterior" una vez más.
**Resultado esperado:** en febrero Y+1, "Siguiente" está deshabilitado (visual y no clicable, legible en claro y oscuro). Desde marzo Y, "Anterior" lleva al presupuesto real más reciente anterior a marzo Y (comportamiento correcto según D2).
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-038-003 — El estado de edición no se arrastra entre presupuestos
**Precondición:** presupuesto julio Y con gastos.
**Datos de prueba usados:** presupuesto julio Y `{{id}}`.
**Pasos:**
1. En julio Y, pulsar "Editar gasto" en cualquier fila (queda en modo edición).
2. Observar los botones anterior/siguiente.
3. Cancelar la edición, escribir algo en "Agregar gasto planeado" sin guardarlo y pulsar "Siguiente".
**Resultado esperado:** 2 → con una fila en edición los botones de navegación están deshabilitados. 3 → en diciembre Y no hay fila en edición ni datos residuales en el formulario de alta.
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-038-004 — Orden de los gastos y columnas de fecha
**Precondición:** julio Y con los seis gastos del ejemplo del spec.
**Datos de prueba usados:** presupuesto julio Y `{{id}}` y sus gastos.
**Pasos:**
1. Ir al detalle de julio Y y revisar la tabla "Gastos del presupuesto".
**Resultado esperado:** columnas "Fecha de pago" y "Fecha ejecución" (ya no "Fecha"). Orden: Mercado, Regalos (planeados sin fecha de pago, arriba), Arriendo (fecha de pago día 5 aunque se ejecutó el 28), Internet (planeado, día 10), Uber (ejecutado, día 10), Gimnasio (día 20). Las celdas sin valor muestran "—".
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-038-005 — Agregar un gasto planeado con fecha de pago
**Precondición:** julio Y existente.
**Datos de prueba usados:** presupuesto julio Y `{{id}}`.
**Pasos:**
1. En "Agregar gasto planeado", crear `[TEST-038] Seguro`, monto planeado 120.000, fecha de pago día 15 de julio Y.
2. Crear `[TEST-038] Varios`, monto planeado 50.000, **sin** fecha de pago.
**Resultado esperado:** "Seguro" aparece entre Uber (día 10) y Gimnasio (día 20) con fecha de pago visible; "Varios" aparece en el grupo superior, después de Mercado y Regalos (creado más tarde). Ningún error por dejar la fecha vacía.
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-038-006 — Editar inline la fecha de pago: reubicación, resaltado y borrado
**Precondición:** TC-038-005 ejecutado.
**Datos de prueba usados:** gasto `[TEST-038] Varios`.
**Pasos:**
1. Editar inline "Varios" y ponerle fecha de pago día 25. Guardar.
2. Editar inline "Varios" de nuevo, vaciar la fecha de pago. Guardar.
3. En "Internet" (planeado), pulsar "Registrar ejecución" y guardar con la fecha de hoy prellenada.
**Resultado esperado:** 1 → la fila pasa al final (después de Gimnasio) y queda resaltada ≈1,5 s, legible en claro y oscuro. 2 → la fecha de pago queda en "—" (no se conserva el valor anterior) y la fila vuelve al grupo superior, resaltada. 3 → Internet conserva su posición por fecha de pago (D4) y ahora muestra fecha de ejecución.
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-038-007 — Duplicar un presupuesto desplaza la fecha de pago
**Precondición:** julio Y con gastos con fecha de pago; no existe presupuesto en el mes destino.
**Datos de prueba usados:** presupuesto julio Y `{{id}}`; destino septiembre Y.
**Pasos:**
1. Antes de duplicar, poner fecha de pago día 31 de julio Y a un gasto planeado (ej. Gimnasio).
2. Pulsar "Duplicar" y elegir septiembre Y.
3. Abrir el presupuesto duplicado.
**Resultado esperado:** los gastos copiados conservan su fecha de pago movida a septiembre (ej. día 5 → 5 de septiembre); el que tenía día 31 queda en el 30 de septiembre. Sin fecha de ejecución (solo plan). La navegación del duplicado muestra julio Y como anterior y diciembre Y como siguiente.
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-MCP-038-001 — Fijar y borrar la fecha de pago vía MCP
**Herramienta probada:** `create_expense`, `update_expense` en `todo-api`
**Precondición:** julio Y existente.
**Input de prueba:** `create_expense` con `description: "[TEST-038] Gasto MCP"`, `type: basico`, `plannedAmount: 70000`, `budgetId: {{id julio Y}}`, `paymentDate: "{{Y}}-07-12"`; luego `update_expense` con `paymentDate: null`.
**Output esperado:** la creación devuelve `paymentDate` con la fecha enviada y aparece en la UI en su posición por fecha; tras el update, `paymentDate: null` y la fila pasa al grupo superior.
**Estado:** ⬜ Pendiente
**Hallazgos:**

### TC-MCP-038-002 — El asistente de finanzas entiende la fecha de pago y la navegación
**Herramienta probada:** `get_budget` (y `update_expense`) en `todo-api`, con el system prompt `finanzas-personales`
**Precondición:** fase MCP desplegada en el entorno que usa el asistente.
**Input de prueba:** pedir al asistente "¿qué pagos me quedan en julio {{Y}} en orden?" y luego "el seguro se paga el 15".
**Output esperado:** responde siguiendo el orden de `expenses` de `get_budget`, distingue fecha de pago de fecha de ejecución, menciona el presupuesto anterior/siguiente si aplica y usa `update_expense` con `paymentDate` (no con `date`) para la segunda instrucción.
**Estado:** ⬜ Pendiente
**Hallazgos:**

## Resumen de la ronda
- Aprobados: 0 — Fallidos: 0 — Pendientes: 9
- Hallazgos escalados a `spec/backlog.md`: {{lista o "ninguno"}}
- Limpieza de datos de prueba: ⬜ Pendiente
