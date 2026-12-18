"""Repaint the project-supplied zhishengji.glb without remeshing (Python + Pillow)."""
from io import BytesIO
import json
import math
from pathlib import Path
import struct
import sys
from PIL import Image, ImageDraw


def paint():
    # Side projection in the source mesh's local units, plus a strip for both rotors.
    image = Image.new("RGB", (1200, 600), "#313b40")
    pen = ImageDraw.Draw(image)
    orange, cream, dark = "#efae39", "#e3e7dc", "#323e40"
    pen.rectangle((0, 0, 1199, 512), "#829189")
    pen.polygon([(0, 0), (1199, 0), (1199, 179), (635, 161), (0, 186)], fill="#a2aea6")
    pen.polygon([(380, 212), (701, 320), (1199, 366), (1199, 512), (0, 512), (0, 286)], fill="#465655")
    pen.polygon([(0, 226), (425, 221), (687, 310), (1160, 355), (1148, 368), (676, 321), (420, 240), (0, 242)], fill=cream)
    pen.line([(0, 233), (424, 231), (681, 318), (1140, 362)], fill=orange, width=6)
    pen.rectangle((0, 0, 106, 37), orange)
    pen.rectangle((0, 41, 106, 48), dark)
    for x in (202, 226):
        pen.polygon([(x, 172), (x+15, 172), (x-6, 250), (x-21, 250)], fill=orange)
    # Panel seams, vent slats and cabin door handles.
    for x in (312, 466, 548):
        pen.line((x, 170, x+2, 280), fill="#62716c", width=2)
    pen.rounded_rectangle((746, 176, 866, 347), radius=17, outline=dark, width=3)
    pen.rounded_rectangle((880, 170, 1037, 351), radius=38, outline=dark, width=3)
    for x in (758, 895):
        pen.rounded_rectangle((x, 277, x+21, 283), radius=2, fill=dark)
    for x in range(649, 724, 9):
        pen.line((x, 131, x+7, 159), fill=dark, width=5)
    pen.rectangle((0, 430, 1199, 512), fill="#263033")
    pen.rectangle((0, 373, 1199, 386), fill="#5e6e6c")
    pen.rectangle((704, 341, 758, 367), fill=dark)
    for y in (346, 354, 362):
        pen.line((708, y, 755, y), fill="#969f98", width=2)
    pen.rectangle((0, 522, 130, 599), "#636f72")
    pen.rectangle((1070, 522, 1084, 599), cream)
    pen.rectangle((1098, 522, 1199, 599), orange)
    out = BytesIO()
    image.resize((1024, 512), Image.Resampling.LANCZOS).save(out, "PNG", optimize=True)
    return out.getvalue()


def convert(src, dest):
    if src.resolve() == dest.resolve():
        raise ValueError("Choose a separate output path")
    raw = src.read_bytes()
    size = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20+size])
    buf = bytearray(raw[28+size:])
    names = [n["name"].split(":")[-1] for n in doc["nodes"]]
    if names != ["Glass", "Tail_Rotor", "Top_rotor", "Helicopter"] or doc.get("images"):
        raise ValueError("Expected the untextured four-node zhishengji.glb")
    views = doc["bufferViews"]

    def attribute(prim, key):
        a = doc["accessors"][prim["attributes"][key]]
        view = views[a["bufferView"]]
        assert a["componentType"] == 5126 and "byteStride" not in view
        offset = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        return offset, a["count"]

    for node, name in zip(doc["nodes"], names):
        if name == "Glass":
            continue
        prim = doc["meshes"][node["mesh"]]["primitives"][0]
        pos, count = attribute(prim, "POSITION")
        uv, n = attribute(prim, "TEXCOORD_0")
        assert count == n
        for i in range(count):
            x, y, z = struct.unpack_from("<fff", buf, pos+12*i)
            if name == "Helicopter":
                u, v = (850+y)/1200, (500+z)/600
            else:
                u = math.hypot(x, y, z) / (638 if name == "Top_rotor" else 135)
                v = .94
            struct.pack_into("<ff", buf, uv+8*i, u, v)
    image = paint()
    doc["images"] = [{"bufferView": len(views), "mimeType": "image/png"}]
    views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": len(image)})
    buf.extend(image)
    doc["buffers"][0]["byteLength"] = len(buf)
    doc["samplers"] = [{"wrapS": 33071, "wrapT": 33071, "minFilter": 9987, "magFilter": 9729}]
    doc["textures"] = [{"source": 0, "sampler": 0}]
    glass, body = doc["materials"]
    glass["pbrMetallicRoughness"].update(baseColorFactor=[.021, .062, .089, 1],
                                         metallicFactor=.37, roughnessFactor=.135)
    body["pbrMetallicRoughness"].update(baseColorTexture={"index": 0}, baseColorFactor=[1]*4,
                                        metallicFactor=.23, roughnessFactor=.44)
    meta = json.dumps(doc, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 4)
    buf += bytes(-len(buf) % 4)
    dest.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28+len(meta)+len(buf), len(meta), b"JSON") +
                     meta + struct.pack("<I4s", len(buf), b"BIN\0") + buf)


if __name__ == "__main__":
    convert(Path(sys.argv[1]), Path(sys.argv[2]))
