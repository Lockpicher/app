# Konnect · Notas y recuperación de conocimiento

## Uso

- Abre la versión web de producción con conexión al menos una vez. Espera a que termine de cargar tu cuenta antes de desconectarte. El modo local usa IndexedDB y el service worker del navegador. Requiere HTTPS o localhost.
- Puedes crear y editar notas de texto sin conexión. Sal del editor para permitir la sincronización. Si aparece el aviso de cambios pendientes, conserva los datos del sitio y vuelve a conectar el dispositivo. El botón **Sincronizar** repite el intento.
- Si la versión del servidor cambió, descarga primero tu edición local en JSON. Compara las versiones antes de descartar el borrador. La aplicación conserva la versión remota y evita una fusión automática.
- En el buscador, selecciona el modo contextual. Combina texto, categorías temáticas y similitud entre documentos de la biblioteca. El índice local se reconstruye al cambiar la colección. Los enlaces escritos como `[[Título]]` requieren un título único. El grafo muestra la afinidad temática con líneas discontinuas. Estas relaciones se calculan al consultar la vista.
- En la revisión PARA, **Ideas para retomar** muestra hasta seis notas. El intervalo inicial es de 7 días para notas sin proyecto ni relaciones inferidas y de 14 para las demás. **Revisada** duplica el intervalo hasta 90 días.
- La IA usa las últimas diez intervenciones y hasta dos preguntas recientes para ampliar búsquedas de seguimiento. Las fuentes numeradas abren el elemento citado. Una referencia válida confirma que el elemento se recuperó, no que la afirmación sea correcta. Desvincular el contexto excluye el historial y los fragmentos recuperados de la solicitud.

## Alcance y privacidad

La copia local se separa por cuenta y no incluye el cuerpo de las notas protegidas ni de las que pertenecen a cuadernos protegidos. La copia de las notas ordinarias no lleva cifrado adicional. No borres los datos del navegador con cambios pendientes. Los archivos de R2, la IA, las operaciones con notas protegidas y la administración de cuadernos requieren conexión.

La lectura de notas usa páginas de 100 filas y reúne la colección completa en memoria. El guardado de ediciones usa la versión de `updated_at`. La sincronización necesita permisos del usuario para insertar notas con su UUID y consultar la fila después de escribirla.

## Validación

Ejecuta `npm test` con Node 24 y `npm run build`. El servidor de desarrollo no precarga los recursos de producción.

Antes de desplegar, valida con dos cuentas de prueba que las políticas RLS de InsForge separen notas, cuadernos, conversaciones y mensajes. Comprueba que las notas protegidas queden fuera de las fuentes y los resultados contextuales. En dos dispositivos, modifica la misma nota con uno desconectado y comprueba que el conflicto conserva ambas versiones. Verifica por separado el botón Atrás de Android durante el guardado.
