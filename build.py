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
    def put(name, data):
        archive.writestr(ZipInfo(name), data.replace(b"\r\n", b"\n"), compress_type=ZIP_DEFLATED)

    put("manifest.json", (viewer / "manifest.json").read_bytes())
    put("SlothTale-LICENSE.txt", (root / "lib/SlothTale-LICENSE.txt").read_bytes())
    # Compose dialog scripts run independently of main.js.
    for entry in ("main.js", "ui/snapshot.ui.js"):
        code = [b';(function(exports){ "use strict";']
        for name in ("engine", "files", "stage", "manager", "pace", "round", "trail", "flow"):
            code.append((root / "lib" / (name + ".js")).read_bytes())
        code.extend([(viewer / entry).read_bytes(), b"})(exports);\n"])
        put(entry, b"\n".join(code))
print(target.name)
