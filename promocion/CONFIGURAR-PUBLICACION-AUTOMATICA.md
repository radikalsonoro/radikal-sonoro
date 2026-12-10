# Publicación automática en Instagram y Facebook

## Qué hace

Cuando un cambio en la rama `main` añade elementos a `data/noticias.json` o `data/conciertos.json`, GitHub Actions compara el contenido anterior y el nuevo. Solo intenta publicar los elementos recién añadidos, con su imagen y enlace. Si falta imagen o enlace, los omite. Mantiene un registro en `data/social-publicaciones.json` para evitar duplicados y recordar si cada canal se publicó correctamente.

- Noticias: usa el campo `imagen`.
- Conciertos: usa el campo `cartel`.
- Instagram: publica una imagen con texto. Los enlaces en el pie de foto no son clicables; el texto indica dónde encontrar la noticia.
- Facebook: publica la imagen con el texto y el enlace.

No publica elementos antiguos por el mero hecho de editar la web. Las correcciones de elementos ya existentes tampoco generan una segunda publicación automática.

## Requisitos de las cuentas

1. Instagram debe ser una cuenta profesional (Empresa o Creador).
2. Instagram debe estar vinculado a una Página de Facebook que administres.
3. La persona que autoriza la integración debe tener permisos para crear contenido en esa Página.
4. Debe existir una app de Meta con acceso a Instagram Graph API y permisos de publicación.

## Secretos necesarios en GitHub

En el repositorio, abre **Settings → Secrets and variables → Actions → New repository secret** y crea estos tres secretos. Nunca los pegues en un chat ni los guardes en archivos del repositorio.

| Nombre | Valor |
|---|---|
| `META_ACCESS_TOKEN` | Token de acceso de Meta con permisos para publicar en la Página y en Instagram. |
| `META_PAGE_ID` | Identificador numérico de la Página de Facebook vinculada. |
| `META_IG_USER_ID` | Identificador numérico de la cuenta profesional de Instagram. |

Permisos habituales para esta integración con inicio de sesión de Facebook: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic` e `instagram_content_publish`. Meta puede exigir configuración o revisión de la app según quién la use y el modo de la app.

## Activación y prueba

1. Configura los tres secretos.
2. Integra esta propuesta en `main` después de revisar el cambio.
3. En **Actions → Publicar novedades en Instagram y Facebook**, ejecuta primero una prueba controlada con una noticia o concierto nuevo que tenga imagen.
4. Comprueba ambas redes antes de dar el sistema por operativo.

La automatización no puede publicar hasta que los secretos estén configurados y Meta haya concedido los permisos. Los tokens son credenciales privadas: no deben compartirse en mensajes ni añadirse al código.
