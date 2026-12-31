# Earth Sim en Android e iOS

Recomendación del 2026-12-19: **seguir con la web actual (Three.js)**, usarla ya
como web instalable y, para las tiendas, envolverla con **Capacitor**. No
rehacerla. Todavía no es una decisión cerrada: falta medirla en un móvil real.

## Opciones

| Opción | Qué implica | Veredicto |
|---|---|---|
| Web instalable (PWA) | manifest, iconos y trabajador de servicio; «Instalar app» arriba en ☰ | ahora |
| Capacitor | la misma web dentro de una app: un código para Android e iOS | cuando se quieran tiendas |
| Volver a Godot | rehacer lo añadido en la web; 24 MB frente a 1,4 MB | no |
| Kotlin Multiplatform | sin motor 3D común: rehacer escena e interfaz | no |
| Kotlin + Swift | dos apps nuevas y tres códigos que mantener | no |

Lo caro ya está hecho y probado: cálculos, efemérides, carta natal, geometrías e
interfaz adaptada. Lo único que puede cambiar la recomendación es el rendimiento
en el teléfono: solo está medido en PC (RTX 2060, 60 fps).

## Sin conexión

`public/sw.js` deja abrir la app sin red **con lo que ya se ha visto**: página,
código, datos y hasta 300 teselas de relieve. Lo no visitado no está. La app se
probó en el Pixel 9 el 30 dic; el modo avión y la instalación como app siguen
sin comprobar en un móvil.

## Tiendas

Condiciones citadas de memoria: comprobarlas antes de pagar.

- **Google Play:** cuota única de unos 25 USD. Una cuenta personal nueva suele
  tener que pasar una prueba cerrada con 12 personas durante 14 días.
- **App Store:** unos 99 USD al año y compilar en macOS (un Mac o un servicio en
  la nube). Rechaza apps que son solo una web envuelta: conviene que funcione sin
  conexión y use algo del teléfono (ubicación o brújula para orientar el Sol).

## Orden

1. Instalar <https://wikiterra.github.io/earth-sim/> en un Android (menú de
   Chrome) y anotar fluidez, gestos y batería.
2. Probar en modo avión y ver qué falta.
3. Si va bien, Capacitor para Android; iOS después.
