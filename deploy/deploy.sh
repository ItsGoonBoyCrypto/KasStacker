#!/usr/bin/env bash
# KasStacker — build and push the static site to the server from this machine.
# (CI does the same on every push to main; this is the manual/backup path.)
#
#     deploy/deploy.sh            # build and upload
#     deploy/deploy.sh --dry-run  # build and list what would change
#
# The `kasstacker` account is upload-only (rrsync): "/" below IS the web root, and
# it accepts rsync and nothing else. Git Bash has no rsync, so there it runs in WSL.
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${KASSTACKER_DEPLOY_KEY_FILE:-$HOME/.ssh/kasstacker_deploy}"
RUN=()
command -v rsync >/dev/null || RUN=(wsl -e)

pnpm build
test -s dist/index.html

# The key goes in over stdin to a private temp file: ssh refuses a key read straight
# off a Windows drive, because every file there looks world-readable.
"${RUN[@]}" bash -c '
  set -e; umask 077; t=$(mktemp -d); trap "rm -rf $t" EXIT
  cat > "$t/key"
  echo "91.99.27.76 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJfnSpoEVWKpRQHL53ckkgHAHAYE1UdJ/jzrSSKQHPBX" > "$t/hosts"
  rsync -rlcz --delete --chmod=D755,F644 --itemize-changes "$@" \
    -e "ssh -i $t/key -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=$t/hosts" \
    dist/ kasstacker@91.99.27.76:/
' deploy "$@" < "$KEY"
echo "==> live: check https://kasstacker.org"
