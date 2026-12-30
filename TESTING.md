# Pruebas de Seider

El workflow `deploy.yml` ejecuta las pruebas en cada push a main y en pull requests dirigidos a main. La publicación de Pages solo ocurre fuera de pull requests y después de que pasen los trabajos.

## Ejecutar localmente

Desde la raíz, con las dependencias instaladas en el entorno correspondiente.

| Servicio | Directorio | Comando |
| --- | --- | --- |
| React | `frontend` | `npm test -- --run` |
| Django | `backend/db` | `python manage.py test` |
| FastAPI | `backend/future` | `python -m unittest discover -s tests -v` |
| Flask | `backend/gmail` | `python -m unittest discover -s tests -v` |

Para React, instala con `npm ci`. Para cada servicio Python, instala su propio `requirements.txt` en un entorno virtual separado. Django selecciona SQLite en memoria al ejecutar `manage.py test`.

## Cobertura funcional

- React comprueba el selector de idioma, el tema persistente, las monedas disponibles, la independencia de la calculadora y el horizonte inicial de Future.
- Django comprueba onboarding, preferencias, creación, edición y eliminación de entradas, búsqueda, resúmenes, comparación, PDF y reenvío de soporte.
- FastAPI comprueba el endpoint de salud y el motor de predicción con fechas fijas, conversión histórica, frecuencia, bosque aleatorio e historial insuficiente.
- Flask comprueba salud, soporte, adjuntos PDF, nombres de archivos y generación en los cuatro idiomas. El envío usa un correo simulado.

Las tasas históricas y los envíos se simulan en las pruebas correspondientes. Estas pruebas no verifican una entrega real de Gmail, Neon, proveedores de divisas ni la disponibilidad de Render. Tampoco constituyen una auditoría de seguridad ni una prueba de navegador completo.
