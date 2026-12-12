"""Inspecao offline de fixtures STEP em um processo descartavel."""
import hashlib
import json
import sys
from pathlib import Path

import ifcopenshell
import ifcopenshell.validate
from ifcopenshell.util.unit import calculate_unit_scale
from ifcopenshell.util.element import get_psets


def inspecionar(origem):
    with origem.open("rb") as arquivo:
        dados = arquivo.read(50 * 1024 * 1024 + 1)
    if len(dados) > 50 * 1024 * 1024:
        raise ValueError("Limite de 50 MiB excedido")
    if not dados.startswith(b"ISO-10303-21;") or not dados.rstrip().endswith(b"END-ISO-10303-21;"):
        raise ValueError("Envelope STEP invalido")
    modelo = ifcopenshell.file.from_string(dados.decode("ascii"))
    if modelo.schema not in ("IFC4", "IFC2X3"):
        raise ValueError("Schema sem suporte")
    projetos = modelo.by_type("IfcProject")
    if len(projetos) != 1 or not projetos[0].RepresentationContexts:
        raise ValueError("Projeto ou contexto invalido")
    unidades = projetos[0].UnitsInContext
    if not unidades or sum(getattr(u, "UnitType", "") == "LENGTHUNIT" for u in unidades.Units) != 1:
        raise ValueError("Unidade de comprimento ambigua")
    vistos = set()
    for raiz in modelo.by_type("IfcRoot"):
        guid = raiz.GlobalId
        if not guid or guid in vistos or ifcopenshell.guid.compress(ifcopenshell.guid.expand(guid)) != guid:
            raise ValueError("GlobalId ausente, invalido ou repetido")
        vistos.add(guid)
    relatorio = ifcopenshell.validate.json_logger()
    ifcopenshell.validate.validate(modelo, relatorio)
    if relatorio.statements:
        raise ValueError(f"Violacoes de schema: {len(relatorio.statements)}")
    return dict(sha256=hashlib.sha256(dados).hexdigest(), bytes=len(dados),
                schema=modelo.schema, metros=calculate_unit_scale(modelo),
                niveis=len(modelo.by_type("IfcBuildingStorey")),
                crs=bool(modelo.schema != "IFC2X3" and modelo.by_type("IfcProjectedCRS")),
                representados=[e.GlobalId for e in modelo.by_type("IfcProduct") if e.Representation],
                elementos=[dict(guid=e.GlobalId, classe=e.is_a(), nome=e.Name,
                                propriedades=get_psets(e)) for e in modelo.by_type("IfcProduct")])


if __name__ == "__main__":
    try:
        print(json.dumps(inspecionar(Path(sys.argv[1])), allow_nan=False))
    except (RuntimeError, ValueError, OSError, IndexError, TypeError) as erro:
        sys.exit(f"Arquivo rejeitado: {erro}")
