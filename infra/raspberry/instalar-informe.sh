#!/usr/bin/env bash
# Ejecutar en el servidor una vez que Nginx tenga el registro de visitas abierto.
set -euo pipefail
fuente=$(cd -- "$(dirname -- "$0")" && pwd)
sudo -n install -D -m 644 "$fuente/visitas.py" /usr/local/lib/portfolio/visitas.py
sudo -n install -m 644 "$fuente/portfolio-visits.service" "$fuente/portfolio-visits.timer" /etc/systemd/system/
sudo -n systemctl daemon-reload
sudo -n systemctl start portfolio-visits.service
sudo -n systemctl enable --now portfolio-visits.timer
