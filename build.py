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

    for name in ("manifest.json", "main.js"):
        put(name, (viewer / name).read_bytes())
    put("SlothTale-LICENSE.txt", (root / "lib/SlothTale-LICENSE.txt").read_bytes())
    # Compose dialog scripts run independently of main.js.
    code = [b';(function(exports){ "use strict";']
    code.extend((root / "lib" / name).read_bytes() for name in ("engine.js", "files.js", "manager.js"))
    code.extend([(viewer / "ui/snapshot.ui.js").read_bytes(), b"})(exports);\n"])
    put("ui/snapshot.ui.js", b"\n".join(code))
print(target.name)
