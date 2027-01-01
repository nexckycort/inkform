#!/usr/bin/env bash
set -euo pipefail

apk=$(realpath "${1:?Pass a release APK containing x86_64 libraries}")
output=$(mktemp -d)
echo "APKsim reports: $output"
# The native preview arrives after the React view tree has settled.
docker run --rm --entrypoint sh --network none --cpus 2 --memory 3g \
  -v "$apk:/work/inkform.apk:ro" -v "$output:/reports" \
  inkform-apksim:local -ec '
    sed -i "/stage = .capture./a\            time.sleep(5)" /opt/apksim/scripts/smoke.py
    exec apksim smoke "$@"
  ' smoke inkform.apk --devices 800x1200@1.25,1200x800@1.25,phone \
  --expect text=Inkform --out /reports/studio --timeout 75 -j 1

for screen in "$output"/studio/screen-*.png; do
  # The built-in artwork has a scarlet sun. The controls have no large red regions.
  magick "$screen" -resize 400x400 -fx 'r>0.72 && b<0.25 && g<0.25 ? 1 : 0' \
    -format '%[fx:mean]' info: | awk '{if ($1 < 0.001) exit 1}'
done
