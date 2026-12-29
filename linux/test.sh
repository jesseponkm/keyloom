#!/bin/bash
# Runs the launcher with a stand-in browser and a throwaway home folder. Usage: linux/test.sh (after npm run build)
set -euo pipefail
root=$(dirname "$(dirname "$(readlink -f "$0")")")
tmp=$(mktemp -d)
trap 'rm -rf "${tmp:?}"' EXIT
mkdir "$tmp/app" "$tmp/bin" "$tmp/home"
cp "$root"/linux/{keyloom,server.py} "$tmp/app/"
cp -r "$root/dist" "$tmp/app/ui"
chmod +x "$tmp/app/keyloom"
cat > "$tmp/bin/google-chrome" <<'B'
#!/bin/sh
echo "args: $*"
curl -s -o /dev/null -w 'page %{http_code} %{content_type}\n' http://localhost:47913/
curl -s -o /dev/null -w 'manifest %{content_type}\n' http://localhost:47913/manifest.webmanifest
B
chmod +x "$tmp/bin/google-chrome"
export HOME=$tmp/home PATH=$tmp/bin:/usr/bin:/bin
unset XDG_DATA_HOME XDG_CONFIG_HOME
check() { grep -q 'page 200 text/html' <<<"$1" && grep -q 'manifest application/manifest+json' <<<"$1" && grep -q -- '--app=http://localhost:47913/' <<<"$1"; }

check "$("$tmp/app/keyloom")"
"$tmp/app/keyloom" --install
installed=$HOME/.local/share/keyloom/keyloom
"$installed" --install # again, from the installed copy: must not delete itself
check "$("$installed")"
"$installed" --uninstall
[ -z "$(find "$HOME/.local" -type f)" ]
echo "launcher ok"
