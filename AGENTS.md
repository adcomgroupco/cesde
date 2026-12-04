# cesde

<!-- adcom-v2:inicio -->
## Diseño v2 (kit de adcom)

Este repo incluye el kit de diseño v2 de `adcom`. El estándar es **`ESTANDARES-DISENO.md`**: léelo antes de
crear o cambiar una página. Lo esencial: componentes `ad-*` de `assets/css/adcom-v2.css` (galería en
`banco-formatos/componentes.html`), página nueva a partir de `banco-formatos/pagina-base.html`, lima solo como
relleno con texto sumi, fuentes locales (`assets/ds/fonts.css`) y wordmark oficial. Para migrar una página
existente sigue `assets/ds/MIGRACION.md`. Verifica con `python -I herramientas/auditar_v2.py`.
Los archivos del kit se regeneran con `herramientas/replicar_v2.py` desde `adcom`: no se editan aquí.
<!-- adcom-v2:fin -->

## Reportes de implementación

Van en sistema v2. Para uno nuevo, copia el más reciente de su área (por ejemplo
`tecnicos/black-days-2026-11-26.html`) y cambia solo el contenido. El `<head>` enlaza
`assets/ds/fonts.css`, `assets/css/adcom-v2.css?v=…` y `assets/css/implementacion.css?v=…`,
y nada más: sin `<style>` propio, sin Poppins y sin las hojas v1 (`adcom-tokens`,
`reporte-tecper`, `reporte-pq`). Si falta algo, se agrega a `implementacion.css` con
tokens y se sube su `?v=` en todos los reportes. Clases propias con prefijo `ri-`
(`ri-pieza`, `ri-vista`, `ri-grupo`…); estados con `ad-estado`, etiquetas con
`ad-tag ad-tag--line`, tablas en `ad-tabla`. Verifica con
`python -I herramientas/auditar_v2.py <carpeta> --detalle`.
