# Segunda cuenta privada — Multi-Empresa Ferraro

**Estado:** procedimiento preparado en código; no habilitado ni ejecutado en producción.

## Alcance aprobado

Conservar el acceso actual de Broco Solutions y dar de alta una cuenta independiente
del propietario de Ferraro. Ambas consultan las mismas pantallas financieras de solo
lectura. No se crean roles, registro público, recuperación de claves ni panel de usuarios.

La aplicación usa Better Auth 1.7.7 y su PostgreSQL de identidad exclusivo. No toca
las bases ni las claves de Ferraro, PPF o RFN.

## Estados válidos

- **Inicial:** una cuenta activa con el índice único `single_owner`. El código
  nuevo continúa validando el acceso existente en este estado.
- **Ampliado:** exactamente dos cuentas, sin el índice `single_owner`, tras el
  procedimiento privado y transaccional. Cada usuario debe estar activo para acceder.
- **Estado inesperado:** se deniega el acceso si hay cero, más de dos, una cuenta
  sin el índice inicial o dos cuentas con el índice anterior.

La aplicación nunca publica un endpoint de alta. El programa privado de alta se
niega a ejecutarse si no encuentra el estado inicial exacto.

## Orden de ejecución obligatorio

1. **Revisar los cambios y las pruebas** en una rama de GitHub. No modificar
   todavía la base de datos ni ejecutar el script contra producción.
2. **Publicar primero el código compatible** en Vercel tras aprobación explícita.
   Mientras la base tenga un usuario y `single_owner`, Broco Solutions debe
   seguir pudiendo iniciar sesión sin cambios en sus credenciales.
3. **Verificar el acceso actual** en el dominio de producción configurado en
   `BETTER_AUTH_URL`. Confirmar que no quedan despliegues antiguos recibiendo
   tráfico. No volver a desplegar una versión que exija exclusivamente un usuario
   después de completar el alta.
4. **Preparar una terminal privada de operador**, fuera de CI y sin compartirse
   por chat ni capturas. Utilizar únicamente el PostgreSQL de identidad de
   Multi-Empresa con permisos suficientes para `DROP INDEX` y `INSERT`.
   Hacer una copia de seguridad/snapshot verificable antes de la operación.
   La conexión debe utilizar CA y validación TLS; no deshabilitarla.
5. **Configurar localmente** `AUTH_DATABASE_URL`, `AUTH_DATABASE_CA`,
   `BETTER_AUTH_URL` y `BETTER_AUTH_SECRET` de la aplicación en
   `.env.local` privado (nunca en Git). No copiar credenciales del propietario
   en este archivo ni crear variables `BOOTSTRAP_OWNER_*` en Vercel.
6. **Inspección, solo lectura:** desde la raíz `multiempresa-Ferraro`:

   ```bash
   pnpm auth:second-access
   ```

   Debe indicar «una cuenta protegida; alta privada disponible». Si informa
   un estado distinto, detenerse y revisar sin forzar SQL.
7. **Alta explícita**, una vez aprobado el cambio productivo:

   ```bash
   pnpm exec tsx --env-file=.env.local scripts/enable-second-access.ts --apply
   ```

   El operador introduce nombre y correo del propietario, confirma
   escribiendo `HABILITAR` y luego introduce y confirma una contraseña
   distinta, entre 12 y 128 caracteres, con eco de terminal deshabilitado.
   No pasar contraseñas por argumentos, variables Vercel, mensajes ni logs.

   Bajo un bloqueo de tablas y en **una única transacción PostgreSQL**, el
   programa vuelve a comprobar que hay una cuenta activa con el índice
   correcto, elimina `single_owner`, agrega el nuevo usuario y su hash
   Argon2id, verifica que ahora existen exactamente dos cuentas y confirma.
   Ante cualquier error ejecuta `ROLLBACK` (incluido el `DROP INDEX`).
8. **Probar ambos accesos** por separado, en ventanas privadas: cuenta anterior,
   cuenta nueva, sesiones distintas, salida y acceso denegado a usuarios anónimos.
   No registrar en tickets capturas con contraseñas o cookies.

## Operación y recuperación

- No ejecutar `pnpm auth:bootstrap` para crear la segunda cuenta: ese programa
  es exclusivamente para la primera instalación.
- `pnpm auth:schema --apply` conserva la situación ampliada; no recrea
  `single_owner` si detecta dos usuarios sin ese índice. Su ejecución
  productiva sigue requiriendo autorización independiente.
- El límite de inicio de sesión continúa siendo cinco intentos por 60 segundos
  compartidos. Ambos usuarios tienen las mismas capacidades de consulta.
- La operación de alta es **idempotente por rechazo**: una segunda ejecución
  no modifica la base ni crea otro usuario.
- Si el alta falla, su transacción restaura el esquema y la cuenta original.
- Si el alta ya se confirmó y se necesita regresar a un usuario, un operador
  debe planificar y autorizar una transacción separada: identificar sin
  ambigüedad la cuenta nueva, revocar sus sesiones, eliminar solamente esa
  cuenta y recrear `single_owner` después de confirmar que resta una cuenta.
  No aplicar SQL de reversión sin revisión específica.
- Si un tercero insertara una cuenta directamente en la base, el control
  en tiempo de consulta denegaría el acceso por estado inválido. Evitar roles
  de base capaces de escribir usuarios fuera del procedimiento aprobado.

## Verificación obligatoria

Probar los dos estados con PostgreSQL **local aislado** mediante
`AUTH_TEST_DATABASE_URL`. Las pruebas de integración existentes eliminan y
recrean el esquema de esa base de pruebas; nunca ejecutarlas en producción.

```bash
pnpm lint
pnpm typecheck
pnpm exec vitest run
pnpm build
```

La publicación del código y el alta en la base son **dos autorizaciones
independientes**. Preparar una rama en GitHub no concede permiso para ejecutar
ninguna de ellas.
