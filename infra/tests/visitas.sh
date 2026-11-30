#!/usr/bin/env bash
# Prueba la configuración del sitio en un Nginx local con un puerto efímero.
set -euo pipefail
cd -- "$(dirname -- "$0")/../.."
tmp=$(mktemp -d)
container=''
cleanup() {
  [[ -z $container ]] || docker rm -f "$container" >/dev/null
  rm -rf -- "$tmp"
}
trap cleanup EXIT

container=$(docker create -p 127.0.0.1::3003 nginx:stable-alpine)
sed -e 's/listen 127.0.0.1:3003/listen 3003/' \
    -e 's@root /var/www/portfolio/current@root /usr/share/nginx/html@' \
    infra/raspberry/nginx.conf > "$tmp/default.conf"
docker cp "$tmp/default.conf" "$container:/etc/nginx/conf.d/default.conf"
docker cp web/dist/. "$container:/usr/share/nginx/html/"
docker start "$container" >/dev/null
binding=$(docker port "$container" 3003/tcp)
base="http://localhost:${binding##*:}"
curl -fsS --retry 8 --retry-connrefused --retry-delay 1 "$base/en/" -o /dev/null

request() {
  curl -sS -o /dev/null -D "$tmp/headers" -H 'Sec-Fetch-Dest: document' "$@"
}
request -c "$tmp/cookies" "$base/es/?prueba=privada"
grep -iq '^Set-Cookie: portfolio_visit=.*Secure; HttpOnly; SameSite=Lax' "$tmp/headers"
grep -iq '^Cache-Control: private, no-cache' "$tmp/headers"
marker=$(awk '$6 == "portfolio_visit" {print $7}' "$tmp/cookies")
day=${marker%_*}
[[ ${marker#*_} =~ ^[0-9a-f]{32}$ ]]
[[ $day =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]

request -b "$tmp/cookies" "$base/es/"
etag=$(sed -n 's/^[Ee][Tt][Aa][Gg]: //p' "$tmp/headers" | tr -d '\r')
[[ -n $etag ]]
request -b "$tmp/cookies" -H "If-None-Match: $etag" "$base/es/"
grep -q ' 304 ' "$tmp/headers"
request -b "$tmp/cookies" "$base/en/projects/dianimilo/"
request -b 'portfolio_visit=2000-01-01_00000000000000000000000000000000' "$base/en/"
grep -iq "^Set-Cookie: portfolio_visit=${day}_" "$tmp/headers"
request "$base/es/proyectos/convertix/"

# Cada solicitud excluida debe dejar intactos la cookie y el registro.
for path in / /cv/Camilo_Puentes_CV.pdf /favicon.svg /en/homelab/ /en/falta/; do
  request "$base$path"
  if grep -iq '^Set-Cookie:' "$tmp/headers"; then exit 1; fi
done
for header in 'DNT: 1' 'Sec-GPC: 1' 'Sec-Purpose: prefetch' 'Purpose: prefetch'; do
  request -H "$header" "$base/es/"
  if grep -iq '^Set-Cookie:' "$tmp/headers"; then exit 1; fi
done
request --head "$base/en/"

log="$tmp/portfolio-visits.log"
docker cp "$container:/var/log/nginx/portfolio-visits.log" "$log"
printf '%s\n' primera repetida repetida repetida primera primera \
  | sed "s/^/$day /" | diff -u - <(awk '{print substr($1,1,10),$2}' "$log")

# El informe incluye tanto el registro activo como las rotaciones comprimidas.
printf '%s\n' '2000-01-01 primera' '2000-01-01 repetida' | gzip > "$log.2.gz"
echo '2000-01-01 primera' > "$log.1"
python3 infra/raspberry/visitas.py --registro "$log" > "$tmp/informe"
grep -Eq "^$day +3 +6$" "$tmp/informe"
grep -Eq '^2000-01-01 +2 +3$' "$tmp/informe"
python3 infra/raspberry/visitas.py --registro "$log" --exportar "$tmp/informe.json"
python3 - "$tmp/informe.json" <<'PYTEST'
import json, sys
data = json.load(open(sys.argv[1]))
recent = list(reversed(data["recent"]))
assert len(recent) == 6
assert len({r["visitor"] for r in recent[:4]}) == 1
assert len({r["visitor"] for r in recent}) == 3
assert [r["path"] for r in recent] == ["/es/", "/es/", "/es/", "/en/projects/dianimilo/", "/en/", "/es/proyectos/convertix/"]
assert data["pages"][0] == {"path": "/es/", "views": 3}
assert len(data["days"]) == 2
PYTEST
printf '%s\n' 'Conteo, exclusiones y consulta de visitas verificados.'
