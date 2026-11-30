"""Resume los registros privados de visitas del portafolio."""

import argparse
import gzip
import json
import os
import re
from collections import Counter, deque
from datetime import date, datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


def generar_informe(registro: Path) -> dict:
    vistas = Counter()
    primeras = Counter()
    paginas = Counter()
    recientes = deque(maxlen=100)
    rotaciones = []
    for archivo in registro.parent.glob(registro.name + ".[0-9]*"):
        sufijo = archivo.name[len(registro.name) + 1:].removesuffix(".gz")
        if sufijo.isdecimal():
            rotaciones.append((int(sufijo), archivo))

    archivos = [archivo for _, archivo in sorted(rotaciones, reverse=True)]
    for archivo in [*archivos, registro]:
        abrir = gzip.open if archivo.suffix == ".gz" else open
        with abrir(archivo, "rt", encoding="ascii") as lineas:
            for linea in lineas:
                campos = linea.split()
                if len(campos) == 2:
                    fecha, tipo = campos
                    date.fromisoformat(fecha)
                else:
                    instante, tipo, visitante, ruta, dispositivo = campos
                    fecha = datetime.fromisoformat(instante).date().isoformat()
                    if not (re.fullmatch(r"[a-f0-9]{12}", visitante)
                            and re.fullmatch(r"/(?:(?:es|en)|(?:es/proyectos|en/projects)/[a-z0-9-]+)/index\.html", ruta)
                            and dispositivo in ("Movil", "Escritorio", "Tableta", "Otro")):
                        raise ValueError("Formato de visita desconocido")
                    ruta = ruta.removesuffix("index.html")
                    paginas[ruta] += 1
                    recientes.append(dict(at=instante, visitor=visitante, path=ruta, device=dispositivo))
                if tipo not in ("primera", "repetida"):
                    raise ValueError("Tipo de visita desconocido")
                vistas[fecha] += 1
                if tipo == "primera":
                    primeras[fecha] += 1

    return {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "days": [dict(date=f, visitors=primeras[f], views=vistas[f]) for f in sorted(vistas, reverse=True)],
        "pages": [dict(path=p, views=n) for p, n in paginas.most_common()],
        "recent": list(reversed(recientes)),
    }


def publicar(informe: dict, destino: Path) -> None:
    # El Hub ve la versión anterior hasta que el nuevo JSON está completo.
    with NamedTemporaryFile(dir=destino.parent, delete=False, mode="w") as tmp:
        try:
            json.dump(informe, tmp, separators=(",", ":"))
            tmp.flush()
            os.fchmod(tmp.fileno(), 0o644)
            os.replace(tmp.name, destino)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registro", type=Path, default=Path("/var/log/nginx/portfolio-visits.log"))
    parser.add_argument("--exportar", type=Path)
    args = parser.parse_args()
    try:
        informe = generar_informe(args.registro)
        if args.exportar:
            publicar(informe, args.exportar)
        elif not informe["days"]:
            print("Todavía no hay visitas en los registros disponibles.")
        else:
            print("Fecha       Navegadores estimados  Páginas vistas")
            for dia in informe["days"]:
                print(f"{dia['date']}  {dia['visitors']:>21}  {dia['views']:>14}")
    except (OSError, ValueError, EOFError) as error:
        parser.exit(1, f"No se pudo leer el conteo de visitas: {error}\n")
