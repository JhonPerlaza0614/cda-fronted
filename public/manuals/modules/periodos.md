# Períodos académicos

## Qué se consulta
- Período vigente en la sección superior.
- Períodos históricos debajo.
- Número de resolución.
- Fechas de resolución y semestre.
- Rango de adiciones y cancelaciones.
- Plazos docente y coordinador.
- Enlace público de la resolución.

Las fechas simples se muestran como `DD/MM/AAAA`. Los plazos se muestran con fecha y hora de Bogotá.

## Crear período
1. Selecciona **Nuevo período académico**.
2. Selecciona **Mes inicio**, **Mes final** y **Año** (generan automáticamente el nombre del período, ejemplo: `Feb-Jul 2027`).
3. Escribe el **Número de resolución**. Ejemplo: `RES-161-2026`.
4. Selecciona las fechas obligatorias:
   - **Fecha de resolución**.
   - **Inicio del semestre**.
   - **Fin del semestre**.
   - **Inicio y fin de adiciones y cancelaciones**.
   - **Inicio y fin de cancelaciones**.
5. Selecciona **Inicio y fin del plazo docente**.
6. Inicio del plazo coordinador (opcional).
7. **Fin del plazo coordinador:** obligatorio, debe ser posterior al fin del plazo docente.
7. Enlace a la resolución (opcional): pega una dirección válida que comience por `http://` o `https://`, o usa **Consultar resoluciones en Univalle** para buscarla. Si aún no está disponible, puedes agregarla después desde el detalle del período vigente con **Agregar enlace**.
8. Confirma el resumen y selecciona **Guardar período**.

Ejemplo de rangos válidos:
- Nombre: `2026-2`
- Resolución: `Res. 015-2026`
- Inicio semestre: `20/07/2026`
- Fin semestre: `28/11/2026`
- Adiciones: `20/07/2026` a `24/07/2026`
- Cancelaciones: `27/07/2026` a `14/08/2026`
- Plazo docente: `18/07/2026 08:00` a `22/07/2026 18:00`

## Reglas que bloquean el guardado
- Nombre vacío o mayor de 20 caracteres.
- Número de resolución vacío o repetido.
- Fin del semestre igual o anterior al inicio.
- Fechas de adición o cancelación fuera del semestre.
- Rangos de adición o cancelación invertidos.
- Adiciones y cancelaciones que se solapan.
- Fin del plazo docente igual o anterior al inicio.
- Solo uno de los dos límites del plazo coordinador.
- Enlace que no use `http` o `https`.

## Editar
Solo el período vigente puede mostrar acciones de edición para el administrador.

1. Abre **Ver detalle**.
2. Selecciona **Editar**.
3. Modifica los campos y vuelve a confirmar.
4. Verifica que las fechas cumplan todas las reglas.

## Eliminar o desactivar
1. Abre el detalle del período.
2. Selecciona **Eliminar**.
3. Lee la advertencia: quedará sin período vigente y se cerrarán los plazos.
4. Selecciona **Aceptar**.

El registro pasa a historial y no se elimina físicamente. Después de esta operación, crea o activa otro período antes de abrir nuevas designaciones.
