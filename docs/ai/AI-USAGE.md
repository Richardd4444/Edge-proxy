# Bitácora de IA - 2026-10-25

Trabajo realizado por el agente en esta sesión: lectura del PDF completo, recuperación de conversación compartida, comparación de alcance, implementación Go/Terraform, pruebas y documentación. No se delegó a subagentes ni a personas. El usuario eligió orientación alta.

Se consultó AWS MCP para skills, inventario y diagnóstico de acceso; documentación oficial para restricciones de proyecto y CloudFront. La configuración local indicaba us-east-1; fallaron lecturas por SCP. Se rechazó asumir que esa configuración era la Región real y el usuario confirmó us-east-2. Las mismas consultas funcionaron allí. No se intentó modificar la SCP.

Se rechazaron AppConfig gradual, CI/CD, multi-región y agente operativo por no ser Must. Se conservó contador compartido y simulador porque las secciones funcionales y aceptación los exigen aunque la tabla los clasifica como Should.

Errores detectados durante implementación: sintaxis HCL de bloques compactos corregida por fmt/init; pruebas HTTP requerían permisos para sockets locales; bibliotecas PDF no disponibles requirieron entorno temporal. No se contabilizan pruebas omitidas como aprobadas.

Se aplicaron `edge-proxy-review` y `edge-terraform-review` a la revisión del cambio: precedencia, concurrencia, IP confiable, aislamiento y distinción validate/apply. Se registró la limitación TLS interno al no existir dominio/certificado propio.

Tiempo ahorrado y costo monetario del agente: no medidos; la sesión no ofrece contabilidad fiable por fase. No se inventa un monto. Para completarlo: exportar uso de la plataforma, separar tokens entrada/salida/caché y multiplicar por tarifas del modelo. Tiempos y resultados de carga deben venir de los artefactos ejecutados, no de una estimación del agente.
