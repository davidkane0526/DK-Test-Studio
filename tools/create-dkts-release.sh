#!/usr/bin/env bash
# Create (or refresh) the DKTS GitHub Release from verified packages.
# Used by the build workflow and by the "publish after approval" workflow.
# Usage: tools/create-dkts-release.sh <packages-dir> <source-commit> <aNNN> <android-signer>
# Needs GH_TOKEN and GITHUB_REPOSITORY. The app version comes from package.json of the checked-out commit.
set -euo pipefail
out="$1" CORE_SHA="$2" UI_REV="$3" SIGNING_STATUS="$4"
[[ "${GITHUB_REF:-}" == refs/heads/main && "$CORE_SHA" == "$(git rev-parse HEAD)" ]] || {
  echo "Release requires the exact checked-out DKTS source on main." >&2; exit 1;
}
app_version="$(node -p "require('./package.json').version")"
tag="dkts-v${app_version}-$UI_REV"
title="DK Test Studio V${app_version} $UI_REV"
test -f "$out/DKTS-Windows-V${app_version}-$UI_REV.exe"
test -f "$out/DKTS-Windows-Setup-V${app_version}-$UI_REV.exe"
test -f "$out/DKTS-Android-V${app_version}-$UI_REV.apk"
(cd "$out" && sha256sum -c SHA256SUMS.txt)
cat > release-notes.txt <<EOF
Source commit: $CORE_SHA
Version: V${app_version} $UI_REV
Build identity: $UI_REV
Android versionCode: $((100000+${UI_REV#a}))
Revision counter source: ui-update.yml run_number for this exact source commit.
Architecture: Genuine DKDS Core, staged read-only and branded by DKTS.
Windows: DKTS Setup (installs for the current user) and portable package with the stable application identity, both signed by the DK Studio certificate.
Android: studio.dk.test, signed with the pinned DKTS certificate ($SIGNING_STATUS).
Capability database: DKTS-4200A-Hardware-Capability-Database-v1.json (SHA-256 verified).
Includes the complete Git source archive and standalone DKDS plugin for this commit.
A CSS-only change includes this complete package and a verified CSS bundle in this same Release when available.
Real 4200A output and physical-device measurement remain unaccepted.
UI and native updater code paths are SHA/signature/version guarded; end-to-end physical-device rollback acceptance remains pending.
EOF
if gh release view "$tag" --repo "$GITHUB_REPOSITORY" >/dev/null 2>&1; then
  gh release upload "$tag" "$out"/* --clobber --repo "$GITHUB_REPOSITORY"
  gh release edit "$tag" --repo "$GITHUB_REPOSITORY" --title "$title" --notes-file release-notes.txt
else
  gh release create "$tag" "$out"/* --repo "$GITHUB_REPOSITORY" --target "$CORE_SHA" \
    --title "$title" --notes-file release-notes.txt --prerelease --latest=false
fi
echo "Published DKTS Release: https://github.com/$GITHUB_REPOSITORY/releases/tag/$tag" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
