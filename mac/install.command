#!/usr/bin/python3
"""Register the score helper for this user and this Chrome extension only."""
import json
import shutil
from pathlib import Path
from host import ORIGIN

support = Path.home() / "Library/Application Support"
helper = support / "Z-Prac"
hosts = support / "Google/Chrome/NativeMessagingHosts"
helper.mkdir(mode=0o700, parents=True, exist_ok=True)
hosts.mkdir(parents=True, exist_ok=True)
path = helper / "host.py"
shutil.copyfile(Path(__file__).with_name("host.py"), path)
path.chmod(0o700)
manifest = {"name": "com.bhavya.z_prac", "description": "Publish timed scores to the public Z-Prac GitHub log",
            "path": str(path), "type": "stdio", "allowed_origins": [ORIGIN]}
target = hosts / "com.bhavya.z_prac.json"
target.write_text(json.dumps(manifest, indent=2) + "\n")
target.chmod(0o600)
print("Z-Prac helper installed. Load or reload the extension in Chrome.")
