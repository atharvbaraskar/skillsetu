#!/bin/sh
# Daily logical backup of the database (custom format, restorable with pg_restore), kept for
# 14 days in the v2_backups volume on the server's encrypted boot volume. Copy one off the
# server regularly (docs/DEPLOYMENT_GUIDE.md). It contains personal data: never put it in Git.
set -eu
umask 077
while true; do
  stamp=$(date -u +%Y%m%d-%H%M)
  if pg_dump -Fc -f "/backups/skillsetu-$stamp.dump.partial"; then
    mv "/backups/skillsetu-$stamp.dump.partial" "/backups/skillsetu-$stamp.dump"
    echo "{\"event\":\"backup\",\"file\":\"skillsetu-$stamp.dump\"}"
  else
    rm -f "/backups/skillsetu-$stamp.dump.partial"
    echo '{"event":"backup_failed"}'
  fi
  find /backups -name 'skillsetu-*.dump' -mtime +14 -delete
  sleep 86400
done
