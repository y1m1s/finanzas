# Yape desde Gmail

Cada vez que yapeas o te yapean, el BCP te manda un correo. Este pequeño programa de Google lee esos correos y la app te los muestra en **Inicio → Yapeos por anotar**. Tocas uno, revisas la categoría y guardas.

- **Solo lee.** No borra, no mueve y no manda correos.
- **Solo mira los correos de Yape del BCP** (`notificaciones@notificacionesbcp.com.pe` con "yapeo" en el asunto). Los demás correos no los toca.
- **Corre en tu propia cuenta de Google.** Es gratis y nadie más lo ve.
- Los pagos en efectivo no mandan correo: esos los sigues anotando a mano.

## Instalarlo (una sola vez, en la computadora, unos 10 minutos)

### 1. Crea el programa
1. Entra a <https://script.google.com> con **la misma cuenta de Gmail** donde te llegan los correos del BCP.
2. Toca **Nuevo proyecto**. Arriba, donde dice "Proyecto sin título", ponle **Mis Finanzas · Yape**.
3. Borra todo lo que hay en `Código.gs` y pega el contenido de este archivo:
   <https://raw.githubusercontent.com/y1m1s/finanzas/main/gmail/yape-bcp.gs>
   (ábrelo, selecciona todo con Ctrl+A y cópialo con Ctrl+C).
4. Guarda con **Ctrl+S**.

### 2. Dale permiso solo de lectura
1. A la izquierda, toca **⚙️ Configuración del proyecto** y marca **Mostrar el archivo de manifiesto "appsscript.json" en el editor**.
2. Vuelve al editor (**< >** a la izquierda), abre `appsscript.json`, borra todo y pega:
   <https://raw.githubusercontent.com/y1m1s/finanzas/main/gmail/appsscript.json>
3. Guarda con **Ctrl+S**.

### 3. Crea tu clave
1. Arriba, en la lista de funciones, elige **crearClave** y toca **▶ Ejecutar**.
2. Google te pide permiso: **Revisar permisos** → tu cuenta → **Configuración avanzada** → **Ir a Mis Finanzas · Yape (no seguro)** → **Permitir**.
   Dice "no seguro" porque el programa es tuyo y Google no lo revisó. El único permiso que pide es **ver tus correos**.
3. Abajo, en el **Registro de ejecución**, aparece tu clave (40 letras y números). **Cópiala**.

### 4. Pruébalo
Elige **probar** y toca **▶ Ejecutar**. En el registro deberías ver tus últimos yapeos, con monto, nombre y fecha. Si sale `[]`, no hubo yapeos en los últimos 45 días.

### 5. Publícalo
1. Arriba a la derecha: **Implementar → Nueva implementación**.
2. En **Seleccionar tipo** (⚙️) elige **Aplicación web**.
3. **Ejecutar como: Yo**. **Quién tiene acceso: Cualquier usuario**.
4. Toca **Implementar** y copia la **URL de la aplicación web** (empieza con `https://script.google.com/` y termina en `/exec`).

"Cualquier usuario" es necesario para que la app pueda llamarlo desde tu iPhone. Sin tu clave, el programa no devuelve nada.

### 6. Conéctalo en tu iPhone
1. Pásate la dirección y la clave al iPhone, por ejemplo en un mensaje a ti mismo. Después borra ese mensaje.
2. En la app: **Ajustes → Yape desde Gmail → Conectar con tu Gmail**. Pega la dirección y luego la clave.
3. Listo. La app trae los yapeos **desde hoy**, para no repetir lo que ya anotaste a mano. Si quieres traer algunos de días anteriores, usa **Traer yapeos desde** (como mucho 45 días atrás).

## Cómo se usa
- La app busca yapeos nuevos al abrirla. También puedes tocar **Ajustes → Buscar yapeos ahora**.
- En **Inicio → Yapeos por anotar** toca uno: se abre Registrar con el monto, la fecha, Yape y el nombre ya puestos. Elige la categoría y guarda.
- **La app aprende:** si a una persona siempre le pagas comida, la próxima vez ya te sugiere Comida.
- **«No»** es para un yapeo que ya anotaste a mano o que no va en tus gastos. Si la app ve uno igual ya anotado ese día, te avisa con "¿ya lo anotaste?".
- Los yapeos que te llegan entran como ingreso **Otro**. Si es tu sueldo, cámbialo a Sueldo antes de guardar.

## Seguridad
- La clave se guarda **solo en tu iPhone**. No va en la copia de seguridad ni en el Excel.
- No compartas la dirección ni la clave. Si crees que alguien las tiene, ejecuta **crearClave** otra vez: la clave vieja deja de servir. Pon la nueva en la app (Ajustes → toca "Gmail conectado" para desconectar y vuelve a conectar).
- Para quitarlo del todo: en <https://script.google.com> borra el proyecto, y en <https://myaccount.google.com/permissions> quita el acceso de "Mis Finanzas · Yape".

## Si algo falla
- **"La clave no coincide":** copia la clave completa otra vez.
- **"No se pudo conectar":** revisa tu internet, que la dirección termine en `/exec` y que el acceso sea **Cualquier usuario**.
- **Un error de permisos al ejecutar:** en `appsscript.json` borra el bloque `"oauthScopes"`, guarda y ejecuta de nuevo. Google pedirá un permiso más amplio, pero el programa sigue sin borrar ni mandar nada.
- **Si actualizas el programa** (pegas una versión nueva del código): **Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión → Implementar**. La dirección no cambia.
