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

## Documentos en v2

Todo documento publicado va en sistema v2: `assets/ds/fonts.css`, `assets/css/adcom-v2.css?v=…`
e `assets/css/informe.css?v=…` (portada `in-hero`, cuerpo `in-cuerpo`, cabeceras, notas, bloques; prefijo
`in-`), más la hoja de su tipo. Nunca las hojas v1 (`adcom-tokens`, `ruta.css`, Poppins). Al editar una
hoja compartida, sube su `?v=` en todas las páginas que la enlazan. Encabezado `ad-nav` con el wordmark,
pie `ad-foot`, un solo `h1`. Lima solo como relleno con texto sumi, una marca por bloque; un texto nunca
nombra un color («línea amarilla», «celdas verdes»): nombra la marca («resaltada», «punteada»).

- **Reportes de implementación:** copia el más reciente de su área (por ejemplo
  `tecnicos/fast-track-2026-12-02.html`) y cambia solo el contenido. Suman `implementacion.css`
  (prefijo `ri-`: `ri-pieza`, `ri-vista`…) y no llevan `<style>` propio. Si falta algo, se agrega a
  `implementacion.css` con tokens.
- **Informes de resultados y tableros:** cada uno trae gráficos propios, así que pueden llevar un
  `<style>` de página con prefijo `rs-` (tablero: `tb-`), solo tokens. Referencia:
  `informes/spotify-y-pantallas-2026-06-a-07.html`. Gráficos de Chart.js leen los colores de los tokens.
- **Planes:** documento por secciones numeradas con índice, sobre `assets/css/plan.css` (mismo vocabulario
  que tenían las láminas: `stat-card`, `flat-card`, `callout`, `mix-tab`…, bajo `body.pl`). Referencia:
  `tecnicos/plan-2027-1.html`. Todos los planes están en v2; `planes/chatgpt-ads-2026-11.html` usa la
  estructura de informe (`in-`) con `<style>` de página `pl-`. Siguen en v1 `recursos/` (`ruta.css`) y `legal/`.

Estados con `ad-estado`, etiquetas con `ad-tag ad-tag--line`, tablas en `ad-tabla`. Verifica con
`python -I herramientas/auditar_v2.py <carpeta> --detalle`.
