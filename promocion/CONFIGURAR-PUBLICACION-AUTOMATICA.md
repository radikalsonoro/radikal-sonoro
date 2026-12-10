# Difusión automática de Radikal Sonoro

## Qué queremos conseguir

Cuando se incorpore una novedad a la web, el sistema prepara y publica una pieza en Facebook e Instagram, con imagen, texto breve y llamada a visitar la web. El objetivo es que las redes sean el escaparate y que la web sea el destino.

Se contemplan estas categorías:

- Noticias: título, resumen, fecha, imagen y enlace.
- Conciertos: cartel, fecha, sala, ciudad y enlace. Por criterio editorial, solo conciertos futuros de Madrid.
- Podcast: portada del episodio, título, descripción, fecha de publicación y enlace al episodio o a la página del podcast.
- Lanzamientos: portada, banda/artista, título, fecha y enlace.
- Programa: cartel o imagen promocional, fecha próxima, horario y enlace. Se publica como recordatorio si la fecha está dentro de los próximos 14 días.
- Otras actividades: cualquier novedad editorial con imagen y enlace.

Noticias, podcast, lanzamientos y otras actividades solo se publican si su fecha está dentro de los últimos 7 días. No se publica contenido antiguo, sin imagen HTTPS pública o sin enlace HTTPS válido. Los elementos ya existentes no se vuelven a publicar por editar otros contenidos. El registro evita duplicados y permite reintentar un canal si el otro falla.

## Cómo anunciar un podcast nuevo

El sistema consultará automáticamente cada día el RSS de Radikal Sonoro en Ágora Sol Radio. Si detecta un episodio publicado en los últimos 7 días, intentará obtener su imagen desde la portada del RSS o la vista previa de la página del episodio. Si no encuentra una imagen pública, no lo publicará. No hace falta introducir manualmente el episodio en `data/difusion.json` cuando el RSS lo detecta.\n\nPara episodios que no aparezcan en el RSS, o para publicar un programa especial, se puede añadir manualmente una ficha a `data/difusion.json`. Ejemplo:

```json
[
  {
    "tipo": "podcast",
    "titulo": "Radikal Sonoro — Programa del miércoles",
    "resumen": "Nuevo episodio: punk, hardcore, ska, entrevistas y novedades de la escena.",
    "fecha": "2026-12-10",
    "url": "https://www.agorasolradio.org/podcast/radikalsonoro/",
    "imagen": "https://radikalsonoro.es/images/portada-episodio.jpg"
  }
]
```

Para cada episodio nuevo, se añade un objeto más a la lista, sin borrar los anteriores. La fecha es la fecha de publicación del episodio. La imagen debe estar publicada en la web y ser accesible públicamente por HTTPS. Si existe un enlace directo al episodio, se usa ese enlace; si no, se usa la página del podcast.

También se puede usar el mismo archivo para otros tipos:

```json
{
  "tipo": "programa",
  "titulo": "Radikal Sonoro en directo",
  "resumen": "Miércoles de 20:00 a 22:00 h en Ágora Sol Radio.",
  "fecha": "2026-12-16",
  "url": "https://www.agorasolradio.org/podcast/radikalsonoro/",
  "imagen": "https://radikalsonoro.es/images/cartel-programa.jpg"
}
```

Tipos admitidos: `podcast`, `programa`, `lanzamiento` y `actividad`.

## Cuentas y permisos necesarios

1. Instagram debe ser una cuenta profesional (Empresa o Creador).
2. Instagram debe estar vinculada a una Página de Facebook administrada por el proyecto.
3. La persona que autorice la integración debe tener permisos para publicar en esa Página.
4. Debe existir una app de Meta con acceso a Instagram Graph API y permisos de publicación.

## Secretos necesarios en GitHub

En el repositorio, abre **Settings → Secrets and variables → Actions → New repository secret**. Crea estos secretos sin compartirlos por chat ni guardarlos en archivos del repositorio:

| Nombre | Valor |
|---|---|
| `META_ACCESS_TOKEN` | Token de Meta con permisos para publicar. |
| `META_PAGE_ID` | Identificador de la Página de Facebook. |
| `META_IG_USER_ID` | Identificador de la cuenta profesional de Instagram. |

Los permisos habituales pueden incluir `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic` e `instagram_content_publish`. Meta puede exigir pasos adicionales según la configuración de la app.

## Qué se publicará en cada red

- Facebook: imagen, texto y enlace visible.
- Instagram: imagen y texto; los enlaces escritos en el pie de foto no son clicables. El texto invita a visitar la web o el enlace de la bio.
- La primera versión publica una imagen estática por novedad. No publica Stories ni Reels automáticamente.
- No se publica nada hasta que las credenciales estén configuradas y se haya hecho una prueba aprobada.

## Activación segura

1. Revisar esta propuesta y unirla a `main`.
2. Configurar los secretos de Meta en GitHub.
3. Probar primero con una ficha de prueba, comprobando Facebook e Instagram.
4. Confirmar que no hay duplicados y que las imágenes se muestran bien.
5. Solo entonces dejar activa la publicación automática.

La propuesta está preparada en una rama de revisión. No está activa ni ha publicado nada todavía.
