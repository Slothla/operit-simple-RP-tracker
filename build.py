"""Package only the files loaded by Operit, with stable timestamps."""
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parent
viewer = root / "viewer"
manifest = json.loads((viewer / "manifest.json").read_bytes())
target = root / "dist" / ("simple-RP-tracker-" + manifest["version"] + ".toolpkg")
target.parent.mkdir(exist_ok=True)
with ZipFile(target, "w") as archive:
    for name in ("manifest.json", "main.js", "ui/snapshot.ui.js"):
        data = (viewer / name).read_bytes().replace(b"\r\n", b"\n")
        archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
print(target.name)
