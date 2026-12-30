# Automatizaciones con n8n

[![Pruebas del clasificador](https://github.com/Jait-123/n8n-portfolio/actions/workflows/clasificador-soporte.yml/badge.svg)](https://github.com/Jait-123/n8n-portfolio/actions/workflows/clasificador-soporte.yml)

Flujos de n8n que resuelven problemas concretos de una empresa. Cada uno explica sus decisiones y sus límites, incluye pruebas automáticas y se puede ejecutar en local sin cuentas ni claves.

> **In English:** documented n8n workflows with automated tests and a local Docker demo that needs no accounts or API keys.

## Clasificador de solicitudes de soporte con IA

[![Flujo principal en n8n](01-clasificador-soporte-ia/docs/flujo-principal.png)](01-clasificador-soporte-ia/)

**El problema:** leer y repartir solicitudes a mano es lento, y las urgentes se pierden entre las demás.

**La solución:** el flujo recibe cada solicitud, la clasifica por tema y urgencia con Claude, y avisa al equipo por Telegram. Si el modelo duda o falla, decide una persona desde un formulario.

| Qué demuestra | Cómo |
|---|---|
| Integración de IA en un proceso | Salida limitada por un esquema JSON y validada de nuevo en el flujo |
| Tolerancia a fallos | Reintentos, registro de errores, alertas y revisión humana si la IA no responde |
| Manejo de datos | PostgreSQL con control de duplicados, incluso con envíos simultáneos |
| Seguridad básica | Acceso con clave, ocultamiento de correos y números antes de llamar al modelo |
| Pruebas | 12 casos de extremo a extremo contra n8n y PostgreSQL reales, con Claude y Telegram simulados |

**Tecnologías:** n8n, Claude, PostgreSQL, Telegram, Docker, JavaScript, GitHub Actions.

### [Ver la documentación completa, el diagrama y la demo →](01-clasificador-soporte-ia/)

## Probarlo en cinco minutos

Necesitas Docker y los puertos 5678 y 8080 libres.

```bash
git clone https://github.com/Jait-123/n8n-portfolio.git
cd n8n-portfolio/01-clasificador-soporte-ia
docker compose up -d --wait
```

Abre http://localhost:5678, crea un usuario local y verás los flujos ya publicados. La [guía del clasificador](01-clasificador-soporte-ia/README.md#probarlo) explica cómo enviar una solicitud de ejemplo.

## Qué hay en cada carpeta

```text
01-clasificador-soporte-ia/
├── workflows/   flujos de n8n en JSON, sin claves
├── db/          esquema de PostgreSQL
├── demo/        servidor simulado y credenciales de ejemplo
├── tests/       pruebas de extremo a extremo
└── docs/        imagen y GIF del flujo
```
