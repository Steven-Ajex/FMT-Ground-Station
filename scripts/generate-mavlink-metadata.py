"""Generate shared receive metadata from firmware's generated MAVLink C headers.
Usage: python3 scripts/generate-mavlink-metadata.py /path/to/FMT-Firmware
Only the supported receive messages are exported. No firmware files are modified.
"""
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
firmware = Path(sys.argv[1])
source = (firmware / 'src/lib/mavlink/v2.0/common/common.h').read_text()
supported = {int(value) for value in re.findall(r'const MAVLINK_MSG_ID_\w+: u32 = (\d+)', (root / 'src-tauri/src/mavlink.rs').read_text())}
entries = re.findall(r'\{\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*\d+,\s*\d+,\s*\d+\s*\}', source)
metadata = {int(msg): [int(crc), int(min_len), int(max_len)] for msg, crc, min_len, max_len in entries if int(msg) in supported}
# ArduPilot extension, absent from FMT's common dialect. Source pinned in fixture README.
metadata[193] = [71, 22, 26]
missing = supported - metadata.keys()
if missing:
    raise SystemExit(f'Missing message metadata: {sorted(missing)}')
(root / 'src/protocol/mavlink-metadata.json').write_text(json.dumps(dict(sorted(metadata.items())), indent=2) + '\n')
