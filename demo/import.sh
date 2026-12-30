#!/bin/sh
# Importa credenciales de demo y flujos la primera vez. No pisa cambios hechos en el editor.
set -e
marker=/home/node/.n8n/.demo-imported
[ -f "$marker" ] && exit 0
n8n import:credentials --input=/demo/credentials.demo.json
# Los JSON del repositorio apuntan a la API real; en la demo se cambian por el servidor simulado.
mkdir -p /tmp/workflows
for file in /workflows/*.json; do
  sed 's#https://api.anthropic.com#http://mock:8080#' "$file" > "/tmp/workflows/$(basename "$file")"
done
n8n import:workflow --separate --input=/tmp/workflows
for id in supportErrors001 supportReview001 supportTriage001; do n8n publish:workflow --id="$id"; done
touch "$marker"
