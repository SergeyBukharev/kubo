#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# CI uses a fresh simulator. Prefer the newest available iOS runtime.
device=$(xcrun simctl list devices available -j | node -e '
  const devices=JSON.parse(require("node:fs").readFileSync(0,"utf8")).devices
  const ids=Object.keys(devices).filter(key=>key.includes("SimRuntime.iOS-"))
    .sort((a,b)=>b.localeCompare(a,"en",{numeric:true}))
  const model=ids.flatMap(key=>devices[key]).find(x=>x.name.startsWith("iPhone") && x.isAvailable)
  process.stdout.write(model?.udid || "")
')
if [[ -z "$device" ]]; then echo "No installed iPhone simulator runtime" >&2; exit 1; fi
tmp="$(mktemp -d "${TMPDIR:-/tmp}/kubo-sim.XXXXXXXX")"
ditto -x -k ios/out/Kubo-Simulator.zip "$tmp"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$tmp/Kubo.app"
xcrun simctl launch "$device" site.buharev.kubo
sleep 10
xcrun simctl io "$device" screenshot ios/out/level.png
xcrun simctl terminate "$device" site.buharev.kubo
xcrun simctl launch "$device" site.buharev.kubo --preview-room
sleep 12
xcrun simctl io "$device" screenshot ios/out/room.png
if cmp -s ios/out/level.png ios/out/room.png; then
  echo "The room and course did not produce distinct screens." >&2
  exit 1
fi
