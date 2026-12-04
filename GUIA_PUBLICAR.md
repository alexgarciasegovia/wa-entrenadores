# Cómo publicar la app (paso a paso)

Tiempo aproximado: 30–40 minutos la primera vez. Todo es gratis.

Vas a hacer 3 cosas:
1. **Supabase** = la base de datos y el login (donde se guardan entrenadores, horarios y entrenos).
2. **Conectar la app con Supabase** = pegar 2 datos en un archivo.
3. **GitHub Pages** = poner la web en internet con un enlace para el móvil.

> Antes de nada: descomprime `app-entrenadores-wa.zip` en tu ordenador. Verás una carpeta con `index.html`, `styles.css`, las carpetas `js`, `assets`, `vendor`, `supabase` y este archivo.
>
> Truco: puedes abrir `index.html` con doble clic y probar la app en **modo demo** (datos de prueba, PIN `123456`).

---

## PARTE 1 · Supabase (base de datos y login)

1. Entra en **https://supabase.com** y pulsa **Start your project**. Regístrate (lo más fácil es "Continue with GitHub" si ya tienes GitHub; si no, con tu email).
2. Pulsa **New project**:
   - **Name:** `wa-entrenadores`
   - **Database Password:** pulsa "Generate" y **guárdala** en algún sitio (no la vas a necesitar a diario, pero guárdala).
   - **Region:** una de Europa (por ejemplo *West EU (Ireland)* o *Central EU (Frankfurt)*).
   - Plan **Free**. Pulsa **Create new project** y espera 1–2 minutos.
3. Crear las tablas:
   - En el menú de la izquierda, abre **SQL Editor**.
   - Pulsa **New query** (o el "+").
   - Abre el archivo `supabase/01_fase1.sql` con el Bloc de notas / TextEdit, **copia todo** y pégalo en el editor.
   - Pulsa **Run** (abajo a la derecha). Si te pregunta algo sobre "destructive operations", confirma.
   - Abajo aparecerá una tablita con **Yosua** y **Álex** y un **código de invitación** para cada uno. **Apúntalos** (si los pierdes, en el SQL Editor ejecuta: `select p.name, s.invite_code from profiles p join profile_secrets s on s.profile_id = p.id;`).
4. Quitar la confirmación por email (importante, si no el primer acceso falla):
   - Menú izquierdo: **Authentication** → **Sign In / Providers** (en algunas versiones: *Providers → Email*).
   - Desactiva **Confirm email** y pulsa **Save**.
5. Copiar los 2 datos de conexión:
   - Arriba pulsa el botón **Connect** (o ve a **Project Settings → API Keys / Data API**).
   - Copia la **Project URL** (algo como `https://abcdxyz.supabase.co`).
   - Copia la **publishable key** (empieza por `sb_publishable_...`). Si en tu panel aparece como **anon public**, vale esa.
   - ⚠️ **Nunca** copies la *secret key* ni la *service_role*.

## PARTE 2 · Conectar la app

1. En la carpeta de la app abre `js/config.js` con el Bloc de notas / TextEdit.
2. Pega los datos entre las comillas, así:

   ```js
   window.APP_CONFIG = {
     SUPABASE_URL: 'https://abcdxyz.supabase.co',
     SUPABASE_KEY: 'sb_publishable_xxxxxxxxxxxxxxxx',
   };
   ```
3. Guarda el archivo. (Si prefieres, mándame la URL y la publishable key y te devuelvo el archivo ya relleno; son datos públicos.)

## PARTE 3 · Publicar en GitHub Pages

1. Entra en **https://github.com** y crea una cuenta (Sign up) si no la tienes.
2. Arriba a la derecha pulsa **+** → **New repository**:
   - **Repository name:** `wa-entrenadores`
   - Márcalo como **Public** (GitHub Pages gratis lo necesita; no hay contraseñas en el código, así que es seguro).
   - Pulsa **Create repository**.
3. En la página del repositorio vacío, pulsa el enlace **uploading an existing file**.
4. Abre la carpeta de la app, **selecciona todo lo que hay dentro** (no la carpeta en sí, sino su contenido: `index.html`, `js`, `assets`…) y **arrástralo** a la página de GitHub. Espera a que suban todos.
5. Abajo pulsa **Commit changes**.
6. Ve a **Settings** (pestaña de arriba del repositorio) → **Pages** (menú izquierdo):
   - En **Source** elige **Deploy from a branch**.
   - En **Branch** elige `main` y carpeta `/ (root)`, y pulsa **Save**.
7. Espera 1–2 minutos y recarga esa página: arriba saldrá **"Your site is live at https://TU-USUARIO.github.io/wa-entrenadores/"**. ¡Ese es el enlace de la app!

## PARTE 4 · Primer uso

1. Abre el enlace en el móvil.
2. Toca tu perfil (**Álex**) → pon tu **código de invitación**, tu email y una contraseña o PIN de **mínimo 6 caracteres**.
3. Pásale a Yosua el enlace y su código.
4. Para añadir entrenadores: **Gestión → Nuevo entrenador**. La app te da su código y un botón para enviarlo por WhatsApp.
5. Instalar como app: en iPhone (Safari) → botón Compartir → **Añadir a pantalla de inicio**. En Android (Chrome) → menú ⋮ → **Instalar app** / **Añadir a pantalla de inicio**.

## Para actualizar la app en el futuro

Cuando te mande una versión nueva: en GitHub entra en el repositorio → **Add file → Upload files** → arrastra los archivos nuevos (sobrescriben a los viejos) → **Commit changes**. En 1–2 minutos está actualizada. **Ojo:** no sobrescribas tu `js/config.js` con uno vacío.

Si en las siguientes fases hay un archivo SQL nuevo (por ejemplo `02_fase2.sql`), se ejecuta igual que el primero en el **SQL Editor**.

## Cosas que conviene saber

- **Supabase gratis "duerme" el proyecto** si no se usa en 7 días seguidos. Con uso diario no pasa; si pasara, entras en supabase.com y pulsas "Restore".
- Si alguien olvida su contraseña: **Gestión → toca su perfil → Restablecer acceso** y le das el código nuevo.
- Si un entrenador se va: **Desactivar** (no se borra, se conservan sus horas).
