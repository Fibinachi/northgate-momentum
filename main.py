"""Sandbox entrypoint for predicted-stocks-race-01 (program/v1, Python 3.13).

Copies PREDICTED.json from the repository root to /output/PREDICTED.json. The grader runs
this as `python3 -P -s /bot/main.py`, so the script's own folder is not on sys.path; nothing
here imports a sibling module, and it needs none.

The live strategy runs on the entrant's own machine via bot/runner.mjs. This sandbox runs
with no network and env_secrets: false, and nothing else it writes is scored.
"""

import os
import shutil

BOT_DIR = os.environ.get("MAKEFUN_BOT_DIR", "/bot")
OUTPUT_DIR = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")

os.makedirs(OUTPUT_DIR, exist_ok=True)
try:
    shutil.copyfile(os.path.join(BOT_DIR, "PREDICTED.json"),
                    os.path.join(OUTPUT_DIR, "PREDICTED.json"))
except OSError as err:
    raise SystemExit(f"PREDICTED.json could not be copied from {BOT_DIR}: {err}")
