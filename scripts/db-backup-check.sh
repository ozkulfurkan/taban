#!/usr/bin/env bash
# Yedek dosyasının (pg_dump custom biçimi) açılabildiğini ve ana tabloları içerdiğini denetler.
# Kullanım: scripts/db-backup-check.sh <dosya.dump>
set -euo pipefail
f="$1"
size=$(stat -c %s "$f")
[ "$size" -gt 10000 ] || { echo "::error::Yedek dosyası çok küçük ($size bayt)"; exit 1; }
list=$(pg_restore --list "$f")
for t in Company User SoleOrder Invoice; do
  echo "$list" | grep -qE "TABLE DATA public \"?$t\"? " || { echo "::error::Yedekte $t tablosu yok"; exit 1; }
done
echo "Yedek tamam: $(numfmt --to=iec "$size"), $(echo "$list" | grep -c 'TABLE DATA') tablo"
