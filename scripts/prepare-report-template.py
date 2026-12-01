#!/usr/bin/env python3
"""Generate the marked report template from the Word file supplied by the user.

The output keeps the original styling but:
- removes the "PLANTILLA EDITABLE" header, the duplicated production table,
  the second-function columns/sections and PRESS & EVENTS;
- replaces the fill-in lines with {{placeholders}} used by the web form.

Run from the repository root:
    python3 scripts/prepare-report-template.py
"""

from __future__ import annotations

import io
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

SOURCE = Path("public/plantillas/reportes/REPORTE_FUNCION.docx")
OUTPUT = Path("public/plantillas/reportes/REPORTE_FUNCION_PLANTILLA.docx")

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

NAMESPACES = {
    "wpc": "http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas",
    "mo": "http://schemas.openxmlformats.org/office/mac/office/2008/main",
    "mc": "http://schemas.openxmlformats.org/markup-compatibility/2006",
    "mv": "urn:schemas-microsoft-com:mac:vml",
    "o": "urn:schemas-microsoft-com:office:office",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "m": "http://schemas.openxmlformats.org/officeDocument/2006/math",
    "v": "urn:schemas-microsoft-com:vml",
    "wp14": "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing",
    "wp": "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    "w10": "urn:schemas-microsoft-com:office:word",
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "w14": "http://schemas.microsoft.com/office/word/2010/wordml",
    "wpg": "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup",
    "wpi": "http://schemas.microsoft.com/office/word/2010/wordprocessingInk",
    "wne": "http://schemas.microsoft.com/office/word/2006/wordml",
    "wps": "http://schemas.microsoft.com/office/word/2010/wordprocessingShape",
}

for prefix, uri in NAMESPACES.items():
    ET.register_namespace(prefix, uri)


def node_text(node: ET.Element) -> str:
    return "".join((part.text or "") for part in node.iter(W + "t"))


def cell_text(cell: ET.Element) -> str:
    return "\n".join(filter(None, (node_text(p) for p in cell.findall(W + "p"))))


def set_cell_lines(cell: ET.Element, lines: list[str]) -> None:
    """Replace a cell's content, keeping its first paragraph and run formatting."""
    paragraphs = cell.findall(W + "p")
    first = paragraphs[0] if paragraphs else None
    for paragraph in paragraphs:
        cell.remove(paragraph)

    if first is None:
        first = ET.Element(W + "p")
        cell.append(first)
    ppr = first.find(W + "pPr")
    run = first.find(W + "r")
    rpr = run.find(W + "rPr") if run is not None else None

    for child in list(first):
        first.remove(child)
    if ppr is not None:
        first.append(ppr)

    for index, line in enumerate(lines):
        paragraph = first if index == 0 else ET.Element(W + "p")
        if index > 0 and ppr is not None:
            imported = ET.fromstring(ET.tostring(ppr))
            paragraph.append(imported)
        run_element = ET.Element(W + "r")
        if rpr is not None:
            run_element.append(ET.fromstring(ET.tostring(rpr)))
        text = ET.SubElement(run_element, W + "t")
        text.text = line
        paragraph.append(run_element)
        if index > 0 or first not in cell:
            cell.append(paragraph)


def set_cell(cell: ET.Element, value: str) -> None:
    set_cell_lines(cell, [value])


def set_cell_titled(cell: ET.Element, title: str, value: str) -> None:
    set_cell_lines(cell, [title, value])


def replace_in_cell(cell: ET.Element, old: str, new: str) -> None:
    for text in cell.iter(W + "t"):
        if old in (text.text or ""):
            text.text = text.text.replace(old, new)


def to_xml(root: ET.Element) -> bytes:
    body = ET.tostring(root, encoding="unicode")
    return b"<?xml version='1.0' encoding='UTF-8' standalone='yes'?>\n" + body.encode("utf-8")


def main() -> None:
    with zipfile.ZipFile(SOURCE) as archive:
        entries = {name: archive.read(name) for name in archive.namelist()}

    document = ET.fromstring(entries["word/document.xml"])
    body = document.find(W + "body")
    assert body is not None
    tables = body.findall(W + "tbl")

    # Remove the duplicate production table (keep the one with CITACIONES).
    production_tables = [t for t in tables if "ESPECTÁCULO / PRODUCCIÓN" in node_text(t)]
    if len(production_tables) == 2:
        body.remove(production_tables[0])

    for table in body.findall(W + "tbl"):
        text = node_text(table)

        if "CONTROL DE TIEMPOS" in text:
            for row in table.findall(W + "tr"):
                cells = row.findall(W + "tc")
                if len(cells) == 3:
                    row.remove(cells[2])
                if len(cells) >= 2 and "1.ª FUNCIÓN" in cell_text(cells[1]):
                    set_cell(cells[1], "FUNCIÓN")
            time_values = {
                "Inicio de show": "{{inicio_show}}",
                "Fin de 1.ª parte": "{{fin_primera_parte}}",
                "Duración 1.ª parte": "{{duracion_primera_parte}}",
                "Descanso": "{{descanso}}",
                "Inicio 2.ª parte": "{{inicio_segunda_parte}}",
                "Fin de show": "{{fin_show}}",
                "Duración 2.ª parte": "{{duracion_segunda_parte}}",
                "Duración total (sin descanso)": "{{duracion_sin_descanso}}",
                "Duración total (con descanso)": "{{duracion_con_descanso}}",
            }
            for row in table.findall(W + "tr"):
                cells = row.findall(W + "tc")
                if len(cells) >= 2:
                    label = cell_text(cells[0]).strip()
                    if label in time_values:
                        set_cell(cells[1], time_values[label])

        elif "AUSENCIAS / PERMISOS / ROTACIONES · 2.ª FUNCIÓN" in text:
            body.remove(table)
        elif "AUSENCIAS / PERMISOS / ROTACIONES" in text:
            cell = table.find(f".//{W}tc")
            if cell is not None:
                set_cell_titled(
                    cell,
                    "AUSENCIAS / PERMISOS / ROTACIONES",
                    "{{ausencias_permisos_rotaciones}}",
                )

        elif "INCIDENCIAS DE FUNCIÓN · 2.ª FUNCIÓN" in text:
            body.remove(table)
        elif "INCIDENCIAS DE FUNCIÓN" in text:
            cell = table.find(f".//{W}tc")
            if cell is not None:
                set_cell_titled(cell, "INCIDENCIAS DE FUNCIÓN", "{{incidencias_funcion}}")

        elif "PRESS & EVENTS" in text:
            body.remove(table)

        elif "ENSAYOS Y AJUSTES" in text:
            cell = table.find(f".//{W}tc")
            if cell is not None:
                set_cell_titled(cell, "ENSAYOS Y AJUSTES", "{{ensayos_ajustes}}")

        elif "NOTAS TÉCNICAS DE FUNCIÓN" in text:
            cell = table.find(f".//{W}tc")
            if cell is not None:
                set_cell_titled(cell, "NOTAS TÉCNICAS DE FUNCIÓN", "{{notas_tecnicas}}")

        elif "NOTAS ARTÍSTICAS DE FUNCIÓN" in text:
            cell = table.find(f".//{W}tc")
            if cell is not None:
                set_cell_titled(cell, "NOTAS ARTÍSTICAS DE FUNCIÓN", "{{notas_artisticas}}")

        elif "NOTAS / RETRASOS / AMONESTACIONES" in text:
            cell = table.find(f".//{W}tc")
            if cell is not None:
                set_cell_titled(
                    cell,
                    "NOTAS / RETRASOS / AMONESTACIONES",
                    "{{notas_retrasos}}",
                )

        elif "Dirección / dirección técnica" in text or "Reparto / personajes" in text:
            for cell in table.iter(W + "tc"):
                content = cell_text(cell)
                if "Dirección / dirección técnica" in content:
                    set_cell(cell, "{{equipo_tecnico}}")
                elif "Reparto / personajes" in content:
                    set_cell(cell, "{{equipo_artistico}}")

        elif "ESPECTÁCULO / PRODUCCIÓN" in text:
            for row in table.findall(W + "tr"):
                cells = row.findall(W + "tc")
                if len(cells) < 2:
                    continue
                label = cell_text(cells[0]).strip()
                value = cells[1]
                if label == "ESPECTÁCULO / PRODUCCIÓN":
                    set_cell(value, "{{titulo_funcion}}")
                elif label == "TEATRO / ESPACIO":
                    set_cell(value, "{{espacio}}     CIUDAD: {{ciudad}}")
                elif label == "FECHA":
                    set_cell(value, "{{fecha}}     N.º DE REPORTE / FUNCIÓN: {{numero_funcion}}")
                elif label == "RESPONSABLE DEL REPORTE":
                    set_cell(value, "{{responsable_reporte}}     TIPO: {{tipo_produccion}}")
                elif label == "CITACIONES":
                    set_cell(
                        value,
                        "EQUIPO TÉCNICO: {{citaciones_tecnico}}     "
                        "EQUIPO ARTÍSTICO: {{citaciones_artistico}}",
                    )

        elif "INCIDENCIAS PENDIENTES DE SEGUIMIENTO" in text:
            closure = {
                "INCIDENCIAS PENDIENTES DE SEGUIMIENTO": "{{incidencias_pendientes}}",
                "VALIDACIÓN / FIRMA": "{{firma}}",
            }
            for row in table.findall(W + "tr"):
                cells = row.findall(W + "tc")
                if len(cells) < 2:
                    continue
                label = cell_text(cells[0]).strip()
                if label.startswith("PERSONA RESPONSABLE DEL SEGUIMIENTO"):
                    set_cell(cells[1], "{{responsable_seguimiento}}     FECHA OBJETIVO: {{fecha_objetivo}}")
                elif label.startswith("REPORTE ELABORADO POR"):
                    set_cell(cells[1], "{{elaborado_por}}     HORA DE CIERRE: {{hora_cierre}}")
                elif label in closure:
                    set_cell(cells[1], closure[label])

    header = ET.fromstring(entries.get("word/header1.xml", b"<w:hdr/>"))
    for text in header.iter(W + "t"):
        text.text = ""

    entries["word/document.xml"] = to_xml(document)
    if "word/header1.xml" in entries:
        entries["word/header1.xml"] = to_xml(header)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in entries.items():
            archive.writestr(name, data)

    print(f"Written {OUTPUT}")


if __name__ == "__main__":
    main()
