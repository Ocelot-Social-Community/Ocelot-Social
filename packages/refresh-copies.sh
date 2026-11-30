#!/bin/sh
# Runs in the backend and webapp containers of docker-compose.override.yml, before their
# `npm install`. They use copies of the packages in their node_modules (install-links=true), and npm
# keeps a copy that is there, however old. An outdated one is removed here, so that it is installed
# anew.
#
# Deliberately not part of the `packages` service: whoever runs backend and webapp on the host would
# lose the copies there with nothing installing them again.
set -eu

# fingerprint <folder> <path>...: checksums of these paths, to compare a copy with its source.
fingerprint() {
  (
    cd "$1"
    shift
    find "$@" -type f ! -name .DS_Store -exec sha256sum {} + | sort -k 2
  )
}

for package in branding ui; do
  source="${PACKAGES_DIR:-/packages}/$package"
  copy="node_modules/@ocelot-social/$package"
  # A service without this package, or without a copy of it yet.
  if [ ! -d "$source/dist" ] || [ ! -d "$copy" ]; then
    continue
  fi
  # What both packages ship. branding also ships scripts/, while ui keeps its own to itself.
  paths="package.json dist"
  if [ -d "$copy/scripts" ]; then
    paths="$paths scripts"
  fi
  # $paths unquoted on purpose: one argument per path.
  # shellcheck disable=SC2086
  if [ ! -d "$copy/dist" ] || [ "$(fingerprint "$source" $paths)" != "$(fingerprint "$copy" $paths)" ]; then
    echo "packages/$package: removing the outdated copy in node_modules"
    rm -rf "$copy" node_modules/.package-lock.json
  fi
done
