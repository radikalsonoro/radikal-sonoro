#!/usr/bin/env python3
"""Actualiza lastmod de las páginas principales del sitemap a hoy (Europe/Madrid).
Uso en la pasada diaria, tras regenerar noticias/lanzamientos/agenda:
    python3 scripts/actualizar-sitemap.py [ruta/sitemap.xml]
"""
import re, sys
from datetime import datetime
from zoneinfo import ZoneInfo

path = sys.argv[1] if len(sys.argv) > 1 else "sitemap.xml"
today = datetime.now(ZoneInfo("Europe/Madrid")).date().isoformat()
xml = open(path, encoding="utf-8").read()
# Solo URLs principales (weekly/daily); las mensuales/anuales conservan su fecha.
xml = re.sub(
    r"(<lastmod>)\d{4}-\d{2}-\d{2}(</lastmod><changefreq>(?:weekly|daily)</changefreq>)",
    r"\g<1>" + today + r"\g<2>",
    xml,
)
open(path, "w", encoding="utf-8").write(xml)
print(f"sitemap lastmod -> {today} ({path})")
