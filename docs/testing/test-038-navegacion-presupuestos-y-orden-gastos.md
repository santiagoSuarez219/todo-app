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
| Presupuesto `[TEST-038]` marzo Y | `POST /finances/budgets` | `d04bfc17-050a-4780-bab0-df4e7c94a4e7` | ⬜ |
| Presupuesto `[TEST-038]` julio Y | `POST /finances/budgets` | `33f0134e-5658-41bc-801c-40f8804ccfb3` | ⬜ |
| Presupuesto `[TEST-038]` diciembre Y | `POST /finances/budgets` | `a602b08f-5f39-4d41-9e3e-4596a73f77f5` | ⬜ |
| Presupuesto `[TEST-038]` febrero Y+1 | `POST /finances/budgets` | `3bfc0d2a-5068-4aec-93d5-ee7b14f6f26d` | ⬜ |
| 6 gastos del ejemplo en julio Y | `POST /finances/expenses` | Mercado `6281419f-26dc-49c4-8abc-7f1aa65c6027`, Regalos `66924b3a-4a99-40a6-aed4-7c1d009c4850`, Arriendo `659397ea-fb09-4928-be01-584d82e8bdd2`, Internet `c103c28c-9d09-4609-bbe5-6535b2f439b1`, Uber `03182c84-1485-4e80-bf74-9a78c662cbc2`, Gimnasio `70d043ea-29bb-43cc-8306-a3a329c724a9` | ⬜ |
| Gastos creados desde la UI / MCP durante la ronda | UI / MCP | `{{ids}}` | ⬜ |
| Presupuesto destino de la duplicación (TC-038-007) | UI | `{{id}}` | ⬜ |

**Entorno de pruebas:** rama de Neon `test-manual-spec-038` (`br-rapid-cloud-aqj2jt5t`, copia de producción con la migración aplicada), backend local en `localhost:3003`. Y = 2046.
**Fecha de la ronda:** 2026-12-09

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
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por Claude en el navegador (a pedido del usuario, 2026-12-09). julio → diciembre (salta ago–nov) → febrero 2047 (cruza el año) → diciembre → julio. La URL, el título y el mes cambian en cada salto; los botones exponen `aria-label` con mes y año destino. Solo modo oscuro.

### TC-038-002 — Botón deshabilitado en el extremo
**Precondición:** febrero Y+1 es el último presupuesto existente.
**Datos de prueba usados:** presupuesto febrero Y+1 `{{id}}`.
**Pasos:**
1. Ir al detalle de febrero Y+1.
2. Intentar pulsar "Siguiente".
3. Navegar con "Anterior" hasta marzo Y y pulsar "Anterior" una vez más.
**Resultado esperado:** en febrero Y+1, "Siguiente" está deshabilitado (visual y no clicable, legible en claro y oscuro). Desde marzo Y, "Anterior" lleva al presupuesto real más reciente anterior a marzo Y (comportamiento correcto según D2).
**Estado:** ✅ Aprobado
**Hallazgos:** En febrero 2047 "Siguiente" queda `disabled` ("No hay presupuesto siguiente"). Desde marzo 2046 "Anterior" lleva a Junio 2027, el presupuesto real más cercano (D2). Observación: en modo oscuro el botón deshabilitado (`opacity-30`) se ve muy tenue; modo claro sin verificar.

### TC-038-003 — El estado de edición no se arrastra entre presupuestos
**Precondición:** presupuesto julio Y con gastos.
**Datos de prueba usados:** presupuesto julio Y `{{id}}`.
**Pasos:**
1. En julio Y, pulsar "Editar gasto" en cualquier fila (queda en modo edición).
2. Observar los botones anterior/siguiente.
3. Cancelar la edición, escribir algo en "Agregar gasto planeado" sin guardarlo y pulsar "Siguiente".
**Resultado esperado:** 2 → con una fila en edición los botones de navegación están deshabilitados. 3 → en diciembre Y no hay fila en edición ni datos residuales en el formulario de alta.
**Estado:** ✅ Aprobado
**Hallazgos:** Con una fila en edición, anterior y siguiente quedan `disabled`. Tras cancelar, escribir en el formulario de alta y navegar, diciembre muestra la fila de alta vacía y sin fila en edición. Los campos se llenaron con `form_input`, no tecleando.

### TC-038-004 — Orden de los gastos y columnas de fecha
**Precondición:** julio Y con los seis gastos del ejemplo del spec.
**Datos de prueba usados:** presupuesto julio Y `{{id}}` y sus gastos.
**Pasos:**
1. Ir al detalle de julio Y y revisar la tabla "Gastos del presupuesto".
**Resultado esperado:** columnas "Fecha de pago" y "Fecha ejecución" (ya no "Fecha"). Orden: Mercado, Regalos (planeados sin fecha de pago, arriba), Arriendo (fecha de pago día 5 aunque se ejecutó el 28), Internet (planeado, día 10), Uber (ejecutado, día 10), Gimnasio (día 20). Las celdas sin valor muestran "—".
**Estado:** ✅ Aprobado
**Hallazgos:** Columnas "Fecha de pago" y "Fecha ejecución". Orden: Mercado, Regalos, Arriendo (pago 07-05, ejecución 07-28), Internet, Uber, Gimnasio. Celdas vacías con "—".

### TC-038-005 — Agregar un gasto planeado con fecha de pago
**Precondición:** julio Y existente.
**Datos de prueba usados:** presupuesto julio Y `{{id}}`.
**Pasos:**
1. En "Agregar gasto planeado", crear `[TEST-038] Seguro`, monto planeado 120.000, fecha de pago día 15 de julio Y.
2. Crear `[TEST-038] Varios`, monto planeado 50.000, **sin** fecha de pago.
**Resultado esperado:** "Seguro" aparece entre Uber (día 10) y Gimnasio (día 20) con fecha de pago visible; "Varios" aparece en el grupo superior, después de Mercado y Regalos (creado más tarde). Ningún error por dejar la fecha vacía.
**Estado:** ✅ Aprobado
**Hallazgos:** "Seguro" quedó entre Uber y Gimnasio con fecha de pago 07-15. "Varios" quedó en el grupo superior tras Regalos. Sin error por la fecha vacía.

### TC-038-006 — Editar inline la fecha de pago: reubicación, resaltado y borrado
**Precondición:** TC-038-005 ejecutado.
**Datos de prueba usados:** gasto `[TEST-038] Varios`.
**Pasos:**
1. Editar inline "Varios" y ponerle fecha de pago día 25. Guardar.
2. Editar inline "Varios" de nuevo, vaciar la fecha de pago. Guardar.
3. En "Internet" (planeado), pulsar "Registrar ejecución" y guardar con la fecha de hoy prellenada.
**Resultado esperado:** 1 → la fila pasa al final (después de Gimnasio) y queda resaltada ≈1,5 s, legible en claro y oscuro. 2 → la fecha de pago queda en "—" (no se conserva el valor anterior) y la fila vuelve al grupo superior, resaltada. 3 → Internet conserva su posición por fecha de pago (D4) y ahora muestra fecha de ejecución.
**Estado:** ✅ Aprobado
**Hallazgos:** Paso 1: "Varios" pasó al final tras Gimnasio. Paso 2: fecha en "—" y la fila volvió al grupo superior. En ambos, el resaltado duró 1.497 ms (medido con un observador de DOM, no a simple vista). Paso 3: Internet mantuvo su posición y mostró fecha de ejecución (hoy). Resaltado con contraste en modo oscuro; modo claro sin verificar.

### TC-038-007 — Duplicar un presupuesto desplaza la fecha de pago
**Precondición:** julio Y con gastos con fecha de pago; no existe presupuesto en el mes destino.
**Datos de prueba usados:** presupuesto julio Y `{{id}}`; destino septiembre Y.
**Pasos:**
1. Antes de duplicar, poner fecha de pago día 31 de julio Y a un gasto planeado (ej. Gimnasio).
2. Pulsar "Duplicar" y elegir septiembre Y.
3. Abrir el presupuesto duplicado.
**Resultado esperado:** los gastos copiados conservan su fecha de pago movida a septiembre (ej. día 5 → 5 de septiembre); el que tenía día 31 queda en el 30 de septiembre. Sin fecha de ejecución (solo plan). La navegación del duplicado muestra julio Y como anterior y diciembre Y como siguiente.
**Estado:** ✅ Aprobado
**Hallazgos:** Gimnasio con pago 31-jul se copió como 2046-09-30; Arriendo 09-05, Internet 09-10, Seguro 09-15; sin montos ni fechas de ejecución. El duplicado muestra anterior = Julio 2046 y siguiente = Diciembre 2046. Observación: los gastos sin fecha de pago salieron en otro orden (Regalos, Mercado, Varios) porque la copia comparte `createdAt` y desempata por `id`. Además, el diálogo informó "8 ingresos recreados" (comportamiento previo de `duplicate`).

### TC-MCP-038-001 — Fijar y borrar la fecha de pago vía MCP
**Herramienta probada:** `create_expense`, `update_expense` en `todo-api`
**Precondición:** julio Y existente.
**Input de prueba:** `create_expense` con `description: "[TEST-038] Gasto MCP"`, `type: basico`, `plannedAmount: 70000`, `budgetId: {{id julio Y}}`, `paymentDate: "{{Y}}-07-12"`; luego `update_expense` con `paymentDate: null`.
**Output esperado:** la creación devuelve `paymentDate` con la fecha enviada y aparece en la UI en su posición por fecha; tras el update, `paymentDate: null` y la fila pasa al grupo superior.
**Estado:** ✅ Aprobado
**Hallazgos:** Ejecutado por JSON-RPC contra `/mcp` del backend local (no con el MCP conectado a la sesión). `create_expense` devolvió `paymentDate: 2046-07-12`; `update_expense` con `null` la dejó en `null`; con `"5 de enero"` responde error de validación claro (`invalid_format`). `get_budget` ordenó Mercado, Regalos, Varios, Gasto MCP, Arriendo… y devolvió vecinos. No se comprobó la posición en la UI.

### TC-MCP-038-002 — El asistente de finanzas entiende la fecha de pago y la navegación
**Herramienta probada:** `get_budget` (y `update_expense`) en `todo-api`, con el system prompt `finanzas-personales`
**Precondición:** fase MCP desplegada en el entorno que usa el asistente.
**Input de prueba:** pedir al asistente "¿qué pagos me quedan en julio {{Y}} en orden?" y luego "el seguro se paga el 15".
**Output esperado:** responde siguiendo el orden de `expenses` de `get_budget`, distingue fecha de pago de fecha de ejecución, menciona el presupuesto anterior/siguiente si aplica y usa `update_expense` con `paymentDate` (no con `date`) para la segunda instrucción.
**Estado:** ⬜ Pendiente
**Hallazgos:**

## Resumen de la ronda
- Aprobados: 8 — Fallidos: 0 — Pendientes: 1 (`TC-MCP-038-002`, requiere al asistente con el system prompt y la fase MCP desplegada)
- Hallazgos escalados a `spec/backlog.md`: orden de gastos sin fecha al duplicar un presupuesto; fallos de `e2e-035` AC-9 con datos reales. Modo claro no verificado (omitido por decisión del usuario).
- Limpieza de datos de prueba: ✅ Completada (la rama de Neon `test-manual-spec-038` se eliminó junto con todos los datos)
