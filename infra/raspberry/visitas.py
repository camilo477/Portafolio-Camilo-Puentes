"""Muestra el conteo diario del portafolio a partir de los registros de Nginx."""

import argparse
import gzip
from collections import Counter
from pathlib import Path


def mostrar_visitas(registro: Path) -> None:
    vistas = Counter()
    primeras = Counter()
    rotaciones = sorted(registro.parent.glob(registro.name + ".[0-9]*"))
    for archivo in [registro, *rotaciones]:
        abrir = gzip.open if archivo.suffix == ".gz" else open
        with abrir(archivo, "rt", encoding="ascii") as lineas:
            for linea in lineas:
                fecha, tipo = linea.split()
                if tipo not in ("primera", "repetida"):
                    raise ValueError(f"Tipo de visita desconocido en {archivo.name}")
                vistas[fecha] += 1
                if tipo == "primera":
                    primeras[fecha] += 1

    if not vistas:
        print("Todavía no hay visitas en los registros disponibles.")
        return

    print("Fecha       Navegadores estimados  Páginas vistas")
    for fecha in sorted(vistas, reverse=True):
        print(f"{fecha}  {primeras[fecha]:>21}  {vistas[fecha]:>14}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--registro", type=Path, default=Path("/var/log/nginx/portfolio-visits.log")
    )
    try:
        mostrar_visitas(parser.parse_args().registro)
    except (OSError, ValueError, EOFError) as error:
        parser.exit(1, f"No se pudo leer el conteo de visitas: {error}\n")
