"""Verify the shipped package and run the same offline tests on source and package."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZipFile

root = Path(__file__).resolve().parent
version = json.loads((root / "viewer/manifest.json").read_bytes())["version"]
package = Path("dist") / f"simple-RP-tracker-{version}.toolpkg"
entries = {"manifest.json", "main.js", "ui/snapshot.ui.js", "SlothTale-LICENSE.txt"}


def contents(file):
    with ZipFile(file) as z:
        if len(z.infolist()) != len(entries) or set(z.namelist()) != entries or z.testzip():
            raise ValueError(f"Unexpected or damaged package: {file}")
        return {name: z.read(name) for name in entries}


if __name__ == "__main__":
    env = {k: v for k, v in os.environ.items() if k not in ("TRACKER_PLAYTEST", "TRACKER_BUILT")}
    subprocess.run(["node", "check.cjs"], cwd=root, env=env, check=True)
    with tempfile.TemporaryDirectory() as temp:
        sandbox = Path(temp)
        for folder in ("lib", "viewer"):
            shutil.copytree(root / folder, sandbox / folder)
        shutil.copyfile(root / "build.py", sandbox / "build.py")
        subprocess.run([sys.executable, "build.py"], cwd=sandbox, env=env, check=True)
        shipped = contents(root / package)
        if shipped != contents(sandbox / package):
            raise ValueError("Rebuild the release using build.py. The installed files differ from source.")
        unpack = sandbox / "unpacked"
        for name, data in shipped.items():
            dest = unpack / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
        env["TRACKER_BUILT"] = str(unpack)
        subprocess.run(["node", "check.cjs"], cwd=root, env=env, check=True)
    print("PASS: verified the shipped package against a fresh build.")
