#!/usr/bin/env bash
# =============================================================================
# aaPanel — Modern SaaS redesign · one-command installer
#
# Usage (as root, on a fresh or existing aaPanel server):
#   bash <(curl -fsSL https://raw.githubusercontent.com/saolyhour404-dev/aapanel-saas/main/install-saas.sh)
#
# What it does:
#   1. If aaPanel is not installed yet, runs the official non-interactive
#      aaPanel installer (-y) to set up the base panel and Python environment.
#   2. Downloads the Modern SaaS redesign files (theme, shell, login page and
#      localized login copy) from the public GitHub repository.
#   3. Backs up every file it replaces, applies the redesign and injects the
#      new CSS/JS into the installed index_new.html without overwriting it.
#   4. Restarts the panel service and prints the panel address.
#
# Compatible with the same Linux distributions aaPanel supports
# (Ubuntu 20/22/24, Debian 11/12, Rocky/AlmaLinux/CentOS 8/9, x86_64).
# =============================================================================
set -euo pipefail

REPO_OWNER="saolyhour404-dev"
REPO_NAME="aapanel-saas"
REPO_BRANCH="main"
RAW_BASE="${AAPANEL_SAAS_RAW_BASE:-https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}}"
PANEL_DIR="${AAPANEL_SAAS_PANEL_DIR:-/www/server/panel}"
BACKUP_ROOT="${AAPANEL_SAAS_BACKUP_ROOT:-/www/backup/aapanel-saas}"

C_RESET=$'\033[0m'
C_GREEN=$'\033[32m'
C_CYAN=$'\033[36m'
C_YELLOW=$'\033[33m'
C_RED=$'\033[31m'
C_BOLD=$'\033[1m'

say()  { printf '%s==>%s %s\n' "$C_CYAN" "$C_RESET" "$*"; }
ok()   { printf '%s  ✓%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf '%s  !%s %s\n' "$C_YELLOW" "$C_RESET" "$*"; }
fail() { printf '%sERROR:%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; exit 1; }

# -----------------------------------------------------------------------------
# Root check — transparently re-run through sudo when possible
# -----------------------------------------------------------------------------
if [ "$(id -u)" -ne 0 ] && [ "${AAPANEL_SAAS_ALLOW_NONROOT:-0}" != "1" ]; then
  if command -v sudo >/dev/null 2>&1; then
    say "Root privileges are required — re-running the installer with sudo..."
    SELF_TMP="$(mktemp /tmp/aapanel-saas-install.XXXXXX.sh)"
    if command -v curl >/dev/null 2>&1; then
      curl -fsSL --retry 3 --connect-timeout 20 "${RAW_BASE}/install-saas.sh" -o "$SELF_TMP" \
        || { rm -f "$SELF_TMP"; fail "Could not download the installer for sudo."; }
    elif command -v wget >/dev/null 2>&1; then
      wget -q --timeout=20 --tries=3 -O "$SELF_TMP" "${RAW_BASE}/install-saas.sh" \
        || { rm -f "$SELF_TMP"; fail "Could not download the installer for sudo."; }
    else
      fail "curl or wget is required."
    fi
    exec sudo bash "$SELF_TMP" "$@"
  fi
  fail "Please run this installer as root (or install sudo)."
fi

# -----------------------------------------------------------------------------
# Download helper
# -----------------------------------------------------------------------------
if command -v curl >/dev/null 2>&1; then
  download() {
    curl -fsSL --retry 3 --retry-delay 2 --connect-timeout 20 "$1" -o "$2"
  }
elif command -v wget >/dev/null 2>&1; then
  download() {
    wget -q --timeout=20 --tries=3 -O "$2" "$1"
  }
else
  fail "curl or wget is required."
fi

WORK_DIR="$(mktemp -d /tmp/aapanel-saas.XXXXXX)"
cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

printf '\n%s╔══════════════════════════════════════════════════════════════╗%s\n' "$C_CYAN" "$C_RESET"
printf '%s║        aaPanel — Modern SaaS redesign installer              ║%s\n' "$C_CYAN" "$C_RESET"
printf '%s╚══════════════════════════════════════════════════════════════╝%s\n\n' "$C_CYAN" "$C_RESET"

# -----------------------------------------------------------------------------
# 1. Base aaPanel installation
# -----------------------------------------------------------------------------
if [ ! -f "${PANEL_DIR}/BT-Panel" ]; then
  if [ -d "$PANEL_DIR" ] && [ -n "$(ls -A "$PANEL_DIR" 2>/dev/null || true)" ]; then
    fail "${PANEL_DIR} exists but does not look like an aaPanel installation. Aborting to avoid overwriting data."
  fi

  say "No aaPanel installation found. Installing the official aaPanel base first..."
  printf '    This is non-interactive (%s-y%s) and may take 5–15 minutes on a fresh server.\n\n' "$C_BOLD" "$C_RESET"

  INSTALLER="${WORK_DIR}/aapanel-install.sh"
  if ! download "${RAW_BASE}/install.sh" "$INSTALLER"; then
    warn "Could not fetch install.sh from GitHub; falling back to aapanel.com..."
    download "https://www.aapanel.com/script/install_6.0_en.sh" "$INSTALLER" \
      || fail "Could not download the aaPanel installer."
  fi

  bash "$INSTALLER" -y

  if [ ! -f "${PANEL_DIR}/BT-Panel" ]; then
    fail "aaPanel installation did not complete (missing ${PANEL_DIR}/BT-Panel)."
  fi
  ok "Official aaPanel base installed."
else
  say "Existing aaPanel installation detected at ${PANEL_DIR} — keeping your data and services."
fi

# -----------------------------------------------------------------------------
# 2. Download the redesign overlay
# -----------------------------------------------------------------------------
STAGE="${WORK_DIR}/overlay"
mkdir -p "${STAGE}/lang"

download_required() {
  download "$1" "$2" || fail "Download failed: $1"
}

say "Downloading the Modern SaaS redesign files from GitHub..."
download_required "${RAW_BASE}/BTPanel/static/vite/css/saas-theme.css" "${STAGE}/saas-theme.css"
download_required "${RAW_BASE}/BTPanel/static/vite/js/saas-shell.js" "${STAGE}/saas-shell.js"
download_required "${RAW_BASE}/BTPanel/static/css/login-saas.css" "${STAGE}/login-saas.css"
download_required "${RAW_BASE}/BTPanel/templates/default/login.html" "${STAGE}/login.html"

LANGS="ar cht de en fa fra ind it kor lo pt ru spa tur uk vie zh"
for lang in $LANGS; do
  download_required "${RAW_BASE}/BTPanel/static/vite/lang/${lang}/login.json" "${STAGE}/lang/${lang}.json"
done

# Basic integrity checks before touching the installed panel
for f in "${STAGE}/saas-theme.css" "${STAGE}/saas-shell.js" "${STAGE}/login-saas.css" "${STAGE}/login.html"; do
  [ -s "$f" ] || fail "Downloaded file is empty: $f"
done
grep -q 'saas-auth__brand' "${STAGE}/login.html" || fail "Downloaded login template is not the redesigned version."
grep -q 'saas-topbar' "${STAGE}/saas-shell.js" || fail "Downloaded shell script is not the redesigned version."
ok "Redesign files downloaded."

# -----------------------------------------------------------------------------
# 3. Backup files that will be replaced
# -----------------------------------------------------------------------------
TEMPLATE_DIR="${PANEL_DIR}/BTPanel/templates/default"
[ -d "$TEMPLATE_DIR" ] || fail "Template directory not found: ${TEMPLATE_DIR}"

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="${BACKUP_ROOT}/${STAMP}"
mkdir -p "${BACKUP_DIR}/static/vite/css" \
         "${BACKUP_DIR}/static/vite/js" \
         "${BACKUP_DIR}/static/css" \
         "${BACKUP_DIR}/templates" \
         "${BACKUP_DIR}/lang"

backup_if_exists() {
  src="$1"
  dst="$2"
  if [ -f "$src" ]; then
    mkdir -p "$(dirname "$dst")"
    cp -p "$src" "$dst"
  fi
}

say "Backing up replaced files to ${BACKUP_DIR}..."
backup_if_exists "${TEMPLATE_DIR}/login.html" "${BACKUP_DIR}/templates/login.html"
backup_if_exists "${TEMPLATE_DIR}/index_new.html" "${BACKUP_DIR}/templates/index_new.html"
backup_if_exists "${PANEL_DIR}/BTPanel/static/vite/css/saas-theme.css" "${BACKUP_DIR}/static/vite/css/saas-theme.css"
backup_if_exists "${PANEL_DIR}/BTPanel/static/vite/js/saas-shell.js" "${BACKUP_DIR}/static/vite/js/saas-shell.js"
backup_if_exists "${PANEL_DIR}/BTPanel/static/css/login-saas.css" "${BACKUP_DIR}/static/css/login-saas.css"
for lang in $LANGS; do
  backup_if_exists "${PANEL_DIR}/BTPanel/static/vite/lang/${lang}/login.json" "${BACKUP_DIR}/lang/${lang}.json"
done
ok "Backup complete."

# -----------------------------------------------------------------------------
# 4. Apply the redesign overlay
# -----------------------------------------------------------------------------
say "Applying the redesign..."
mkdir -p "${PANEL_DIR}/BTPanel/static/vite/css" \
         "${PANEL_DIR}/BTPanel/static/vite/js" \
         "${PANEL_DIR}/BTPanel/static/css" \
         "${PANEL_DIR}/BTPanel/static/vite/lang"

install -m 0644 "${STAGE}/saas-theme.css" "${PANEL_DIR}/BTPanel/static/vite/css/saas-theme.css"
install -m 0644 "${STAGE}/saas-shell.js"  "${PANEL_DIR}/BTPanel/static/vite/js/saas-shell.js"
install -m 0644 "${STAGE}/login-saas.css" "${PANEL_DIR}/BTPanel/static/css/login-saas.css"
install -m 0644 "${STAGE}/login.html"     "${TEMPLATE_DIR}/login.html"

for lang in $LANGS; do
  mkdir -p "${PANEL_DIR}/BTPanel/static/vite/lang/${lang}"
  install -m 0644 "${STAGE}/lang/${lang}.json" "${PANEL_DIR}/BTPanel/static/vite/lang/${lang}/login.json"
done

# Inject the theme stylesheet + shell script into the installed index template.
# The template itself is patched in place, so newer upstream versions of
# index_new.html keep working instead of being replaced by an older copy.
INDEX_TPL="${TEMPLATE_DIR}/index_new.html"
[ -f "$INDEX_TPL" ] || fail "Missing index template: ${INDEX_TPL}"

if grep -q 'saas-theme.css' "$INDEX_TPL"; then
  ok "index_new.html already references the redesign assets — skipping injection."
else
  PYTHON_BIN=""
  for candidate in "${PANEL_DIR}/pyenv/bin/python" "${PANEL_DIR}/pyenv/bin/python3" "/usr/bin/python3" "$(command -v python3 2>/dev/null || true)"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ] && "$candidate" -c 'import sys' >/dev/null 2>&1; then
      PYTHON_BIN="$candidate"
      break
    fi
  done
  [ -n "$PYTHON_BIN" ] || fail "Python interpreter not found to patch index_new.html."

  "$PYTHON_BIN" - "$INDEX_TPL" <<'PYEOF'
import io
import sys

path = sys.argv[1]
with io.open(path, 'r', encoding='utf-8') as fh:
    html = fh.read()

if 'saas-theme.css' not in html:
    snippet = (
        '\t\t<!-- Modern SaaS redesign layer -->\n'
        '\t\t<link rel="stylesheet" crossorigin href="/static/vite/css/saas-theme.css">\n'
        '\t\t<script defer src="/static/vite/js/saas-shell.js"></script>\n'
    )
    anchor = None
    for line in html.splitlines(True):
        if 'vite/css/app.css' in line and '<link' in line:
            anchor = line
            break
    if anchor is not None:
        addition = ('' if anchor.endswith('\n') else '\n') + snippet
        html = html.replace(anchor, anchor + addition, 1)
    elif '</head>' in html:
        html = html.replace('</head>', snippet + '</head>', 1)
    else:
        raise SystemExit('Could not find the app.css link or </head> in index_new.html')
    with io.open(path, 'w', encoding='utf-8', newline='') as fh:
        fh.write(html)
PYEOF
  ok "Injected the theme stylesheet and shell script into index_new.html."
fi

ok "Redesign files applied."

# -----------------------------------------------------------------------------
# 5. Restart the panel service
# -----------------------------------------------------------------------------
if [ "${AAPANEL_SAAS_SKIP_RESTART:-0}" != "1" ]; then
  say "Restarting the aaPanel service..."
  if [ -x /etc/init.d/bt ]; then
    /etc/init.d/bt restart || fail "Failed to restart aaPanel via /etc/init.d/bt."
  elif command -v bt >/dev/null 2>&1; then
    bt restart || fail "Failed to restart aaPanel via bt."
  else
    warn "Could not find /etc/init.d/bt. Restart the panel manually once installation finishes."
  fi
fi

# -----------------------------------------------------------------------------
# 6. Summary
# -----------------------------------------------------------------------------
PORT=""
AUTH_PATH=""
[ -f "${PANEL_DIR}/data/port.pl" ] && PORT="$(tr -d '[:space:]' < "${PANEL_DIR}/data/port.pl")"
[ -f "${PANEL_DIR}/data/admin_path.pl" ] && AUTH_PATH="$(tr -d '[:space:]' < "${PANEL_DIR}/data/admin_path.pl")"

PROTO="http"
[ -f "${PANEL_DIR}/data/ssl.pl" ] && PROTO="https"

SERVER_IP=""
if command -v curl >/dev/null 2>&1; then
  SERVER_IP="$(curl -fsS --connect-timeout 5 https://api.ipify.org 2>/dev/null || true)"
fi

printf '\n%s╔══════════════════════════════════════════════════════════════╗%s\n' "$C_GREEN" "$C_RESET"
printf '%s║          Modern SaaS redesign installed successfully!        ║%s\n' "$C_GREEN" "$C_RESET"
printf '%s╚══════════════════════════════════════════════════════════════╝%s\n\n' "$C_GREEN" "$C_RESET"

if [ -n "$PORT" ]; then
  printf '  %sPanel address:%s %s://%s:%s%s\n' "$C_BOLD" "$C_RESET" "$PROTO" "${SERVER_IP:-<SERVER_IP>}" "$PORT" "${AUTH_PATH:-}"
  if [ -z "$SERVER_IP" ]; then
    printf '  (Replace <SERVER_IP> with your server public IP.)\n'
  fi
fi
printf '  %sBackup of replaced files:%s %s\n' "$C_BOLD" "$C_RESET" "$BACKUP_DIR"
printf '\n  %sTip:%s Hard-refresh the browser (Ctrl+F5 / Cmd+Shift+R) after logging in\n' "$C_YELLOW" "$C_RESET"
printf '       so the new dashboard styles and login page load immediately.\n\n'
