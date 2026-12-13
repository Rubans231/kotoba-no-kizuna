#!/usr/bin/env bash
# Starts the app with a fresh database. The current one, with all progress, is
# moved to a dated backup next to it. Close the app first.
#
# You rarely need this. "migration N was previously applied but is missing"
# usually means an older branch is checked out: switch back to the newer one
# and nothing is lost. See docs/troubleshooting.md.

set -euo pipefail

IDENTIFIER="com.rubans231.kotobanokizuna"

case "$(uname -s)" in
  Linux*)
    CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}"
    DB_PATH="$CONFIG_DIR/$IDENTIFIER/kotoba.db"
    ;;
  Darwin*)
    DB_PATH="$HOME/Library/Application Support/$IDENTIFIER/kotoba.db"
    ;;
  *)
    echo "Unrecognized OS. On Windows, rename this file manually:"
    echo "  %APPDATA%\\$IDENTIFIER\\kotoba.db"
    exit 1
    ;;
esac

if [ -f "$DB_PATH" ]; then
  BACKUP="$DB_PATH.backup-$(date +%Y%m%d-%H%M%S)"
  for suffix in "" -journal -wal -shm; do
    if [ -f "$DB_PATH$suffix" ]; then
      mv "$DB_PATH$suffix" "$BACKUP$suffix"
    fi
  done
  echo "Moved the database to $BACKUP"
  echo "A new one is created the next time the app starts."
else
  echo "No database at $DB_PATH (nothing to do)."
fi
