"""Gör om en 3MF- eller STL-modell till det format som 3D-visaren läser.

Används av ny_leverans.py vid status "modell". Kräver bara Pythons standardbibliotek.
Filformatet är samma som husminiatyr-exempel.json: en lista med delar, där varje
del har färg, punkter (float32) och trianglar (uint16 eller uint32) i base64.
"""

import base64
import gzip
import json
import re
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile
from array import array
from pathlib import Path

FARG = re.compile(r"^#[0-9a-fA-F]{6}")
ENHET = (1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0)


def _namn(tagg):
    return tagg.rsplit("}", 1)[-1]


def _attr(el, namn):
    """Läser ett attribut oavsett namnrymd (3MF använder p:path i Bambus filer)."""
    for k, v in el.attrib.items():
        if _namn(k) == namn:
            return v
    return None


def _matris(text):
    return tuple(float(x) for x in text.split()) if text else ENHET


def _kombinera(a, b):
    """Först a, sedan b (radvektorer, som i 3MF)."""
    ut = []
    for r in range(4):
        x, y, z = a[r * 3:r * 3 + 3]
        w = 1 if r == 3 else 0
        for k in range(3):
            ut.append(x * b[k] + y * b[3 + k] + z * b[6 + k] + w * b[9 + k])
    return tuple(ut)


def _flytta(p, m):
    x, y, z = p
    return tuple(x * m[k] + y * m[3 + k] + z * m[6 + k] + m[9 + k] for k in range(3))


def las_stl(fil):
    data = Path(fil).read_bytes()
    antal = struct.unpack_from("<I", data, 80)[0] if len(data) >= 84 else -1
    horn = []
    if len(data) == 84 + antal * 50:
        for t in range(antal):
            f = struct.unpack_from("<9f", data, 84 + t * 50 + 12)
            horn += [f[0:3], f[3:6], f[6:9]]
    else:
        for rad in data.decode("ascii", "ignore").splitlines():
            ord_ = rad.split()
            if ord_ and ord_[0] == "vertex":
                horn.append(tuple(float(x) for x in ord_[1:4]))
    if not horn:
        sys.exit(f"Hittar inga trianglar i {fil}")
    return horn, [tuple(range(i, i + 3)) for i in range(0, len(horn), 3)]


def las_3mf(fil, farger):
    """Returnerar [(färg, punkter, trianglar)]. Färgen tas ur `farger` (delens namn
    till hex) eller, för filer från Bambu Studio, ur projektets filament."""
    with zipfile.ZipFile(fil) as z:
        filer = {n.lstrip("/"): n for n in z.namelist()}
        objekt, bygg = {}, []
        for namn in filer:
            if not namn.endswith(".model"):
                continue
            rot = ET.fromstring(z.read(filer[namn]))
            for el in rot.iter():
                if _namn(el.tag) == "object":
                    objekt[(namn, el.get("id"))] = el
                elif _namn(el.tag) == "item" and namn == "3D/3dmodel.model":
                    bygg.append((el.get("objectid"), _attr(el, "path"), el.get("transform")))

        filament, extruder, delnamn = [], {}, {}
        if "Metadata/project_settings.config" in filer:
            filament = json.loads(z.read(filer["Metadata/project_settings.config"])).get("filament_colour", [])
        if "Metadata/model_settings.config" in filer:
            for obj in ET.fromstring(z.read(filer["Metadata/model_settings.config"])).iter("object"):
                egna = {m.get("key"): m.get("value") for m in obj.findall("metadata")}
                extruder[(obj.get("id"), None)] = egna.get("extruder")
                for d in obj.findall("part"):
                    meta = {m.get("key"): m.get("value") for m in d.findall("metadata")}
                    extruder[(obj.get("id"), d.get("id"))] = meta.get("extruder") or egna.get("extruder")
                    delnamn[(obj.get("id"), d.get("id"))] = meta.get("name")

    delar, saknar, malade = [], [], False

    def besok(modellfil, oid, matris, topp):
        nonlocal malade
        el = objekt.get((modellfil, oid))
        if el is None:
            sys.exit(f"3MF-filen hänvisar till objekt {oid} i {modellfil}, som inte finns")
        if el.get("type", "model") not in ("model", "solidsupport"):
            return
        for barn in el:
            if _namn(barn.tag) == "components":
                for c in barn:
                    besok((_attr(c, "path") or modellfil).lstrip("/"), c.get("objectid"),
                          _kombinera(_matris(c.get("transform")), matris), topp)
            elif _namn(barn.tag) == "mesh":
                punkter, trianglar = [], []
                for x in barn.iter():
                    t = _namn(x.tag)
                    if t == "vertex":
                        punkter.append(_flytta((float(x.get("x")), float(x.get("y")), float(x.get("z"))), matris))
                    elif t == "triangle":
                        trianglar.append((int(x.get("v1")), int(x.get("v2")), int(x.get("v3"))))
                        malade = malade or bool(_attr(x, "paint_color"))
                namn = el.get("name") or delnamn.get((topp, oid)) or f"objekt {oid}"
                farg = farger.get(namn)
                if not farg:
                    nr = extruder.get((topp, oid)) or extruder.get((topp, None))
                    if nr and nr.isdigit() and 0 < int(nr) <= len(filament):
                        farg = filament[int(nr) - 1]
                if not farg:
                    saknar.append(namn)
                delar.append((farg, punkter, trianglar))

    for oid, sokvag, transform in bygg:
        besok((sokvag or "3D/3dmodel.model").lstrip("/"), oid, _matris(transform), oid)
    if saknar:
        sys.exit('Färg saknas. Lägg till i "farger": ' + ", ".join(sorted(set(saknar))))
    if malade:
        sys.exit("Modellen är målad med penseln i Bambu Studio, och det kan visaren inte läsa. "
                 "Exportera varje färg som en egen STL och ange dem under delar.")
    return delar


def _packa(farg, punkter, trianglar):
    if not FARG.match(farg or ""):
        sys.exit(f"Ogiltig färg {farg!r}, skriv till exempel #ccced1")
    index, v, i = {}, array("f"), []
    for tri in trianglar:
        ny = []
        for h in tri:
            p = tuple(round(k, 3) for k in punkter[h])
            if p not in index:
                index[p] = len(index)
                v.extend(p)
            ny.append(index[p])
        if len(set(ny)) == 3:
            i += ny
    liten = len(index) <= 65535
    ix = array("H" if liten else "I", i)
    if sys.byteorder == "big":
        v.byteswap()
        ix.byteswap()
    return {
        "c": farg[:7].lower(),
        "v": base64.b64encode(v.tobytes()).decode(),
        "i": base64.b64encode(ix.tobytes()).decode(),
        "w": 2 if liten else 4,
    }


def las_modell(cfg, bas=Path(".")):
    """cfg är "modell" i kund.json. Returnerar gzippad base64 för sidan."""
    def hitta(namn):
        fil = Path(namn).expanduser()
        fil = fil if fil.is_absolute() else bas / fil
        if not fil.exists():
            sys.exit(f"Hittar inte modellfilen {fil}")
        return fil

    if str(cfg.get("fil", "")).endswith(".json"):
        data = json.dumps(json.loads(hitta(cfg["fil"]).read_text(encoding="utf-8")), separators=(",", ":"))
        return base64.b64encode(gzip.compress(data.encode(), 9, mtime=0)).decode()
    if cfg.get("fil"):
        ra = las_3mf(hitta(cfg["fil"]), cfg.get("farger", {}))
    else:
        ra = [(d["farg"], *las_stl(hitta(d["fil"]))) for d in cfg.get("delar", [])]
    if not ra:
        sys.exit('"modell" behöver "fil" (3MF) eller "delar" (STL med färg)')
    data = json.dumps({"parts": [_packa(*d) for d in ra]}, separators=(",", ":"))
    return base64.b64encode(gzip.compress(data.encode(), 9, mtime=0)).decode()
