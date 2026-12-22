#!/usr/bin/env bash
# Install the light native toolchain into the checkout's one .toolchain/, each archive checked
# against a pinned SHA-1: the one copy every plugin's native build runs (#40, #153; one owner since
# #295). Every plugin shares that folder, so a checkout keeps one copy of each file (#682); a zip
# is removed once unpacked, and its folder keeps the zip's SHA-1 in `.sha1`.
# Reuses ANDROID_HOME when it already holds build-tools 35.0.0 and platform 35 (a GitHub runner).
# Prints the paths native-build.cjs reads. `--sdk-only` installs and prints only build-tools and
# platform, for the sideloaded apps, which need no React Native (#682).
#
#   bash packages/native-build/native-toolchain.sh <plugin or app folder> [--sdk-only]
set -euo pipefail
# The folder is still checked, as every caller passes it; the files go to the checkout's root.
checkout="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${1:?the plugin or app folder}" >/dev/null
sdk_only="${2:-}"
[[ -z "$sdk_only" || "$sdk_only" == --sdk-only ]] || { echo "native-toolchain: unknown option $sdk_only" >&2; exit 2; }
# macOS and Ubuntu have shasum, a Perl script; Fedora has only sha1sum (#964).
if command -v sha1sum >/dev/null; then sha1=(sha1sum)
elif command -v shasum >/dev/null; then sha1=(shasum -a 1)
else echo "native-toolchain: install sha1sum or shasum, which check the downloads" >&2; exit 1; fi
dir="$checkout/.toolchain"
mkdir -p "$dir"

# One run at a time in the shared folder: plugins built at once wait here, then find it ready. A lock
# whose run is gone (killed, or another container's) is taken over; a live one is waited on for 10 min.
lock="$dir/.lock"
waited=0
until mkdir "$lock" 2>/dev/null; do
  holder="$(cat "$lock/pid" 2>/dev/null || true)"
  if [[ -n "$holder" ]] && ! kill -0 "$holder" 2>/dev/null; then rm -rf "$lock"; continue; fi
  waited=$((waited + 1))
  (( waited <= 600 )) || { echo "native-toolchain: $lock is held by process ${holder:-unknown} for 10 minutes" >&2; exit 1; }
  sleep 1
done
echo $$ > "$lock/pid"
trap 'rm -rf "$lock"' EXIT
# What an interrupted run left: a part download or a half-unpacked folder.
rm -rf "$dir"/*.part "$dir"/*.tmp

matches() { # file sha1
  local sum
  sum="$("${sha1[@]}" "$1")" && [[ "${sum%% *}" == "$2" ]]
}

fetch() { # url sha1 file
  local url="$1" sha="$2" file="$dir/$3"
  if [[ ! -f "$file" ]] || ! matches "$file" "$sha"; then
    local part="$file.part"
    curl -fsSL --retry 2 -o "$part" "$url"
    matches "$part" "$sha" || { echo "native-toolchain: SHA-1 mismatch for $url" >&2; rm -f "$part"; exit 1; }
    mv "$part" "$file"
  fi
}

unpacked() { # folder sha1: the folder holds the zip of that SHA-1, unpacked whole
  [[ -f "$dir/$1/.sha1" && "$(cat "$dir/$1/.sha1")" == "$2" ]]
}

unpack() { # url sha1 folder: download, check and unpack the zip into its folder, then drop the zip
  local url="$1" sha="$2" folder="$3" temp="$dir/$3.tmp"
  unpacked "$folder" "$sha" && return
  fetch "$url" "$sha" "$folder.zip"
  rm -rf "$temp" && mkdir "$temp"
  unzip -q "$dir/$folder.zip" -d "$temp"
  local top=("$temp"/*)
  [[ ${#top[@]} -eq 1 && -d "${top[0]}" ]] || { echo "native-toolchain: $folder.zip holds no single top folder" >&2; exit 1; }
  echo "$sha" > "${top[0]}/.sha1"
  rm -rf "${dir:?}/$folder" && mv "${top[0]}" "$dir/$folder" && rmdir "$temp"
  rm -f "$dir/$folder.zip"
}

sdk="${ANDROID_HOME:-}"
if [[ -n "$sdk" && -f "$sdk/build-tools/35.0.0/lib/d8.jar" && -f "$sdk/platforms/android-35/android.jar" ]]; then
  build_tools="$sdk/build-tools/35.0.0"
  platform="$sdk/platforms/android-35"
else
  # The build-tools archive for the host: its aapt2 is a native binary (#153). The macOS one is
  # universal (x86_64 and arm64), so it runs on Apple silicon without Rosetta. SHA-1 values from
  # Google's repository2-3.xml.
  case "$(uname -s)" in
    Darwin) host=macosx sha=93ab8ce91230e067b5add4bfa79919c52b27f072 ;;
    Linux) host=linux sha=2cfaa0bbb2336e9ec18ed3ecea84fa2e2af607bc ;;
    *) echo "native-toolchain: no build-tools archive for $(uname -s)" >&2; exit 1 ;;
  esac
  unpack "https://dl.google.com/android/repository/build-tools_r35_$host.zip" "$sha" "build-tools-$host"
  unpack https://dl.google.com/android/repository/platform-35_r02.zip 0bb560a90a7a2cbd0dd8348224d518b638fe7949 platform
  build_tools="$dir/build-tools-$host"
  platform="$dir/platform"
fi

echo "NATIVE_BUILD_TOOLS=$build_tools"
echo "NATIVE_ANDROID_JAR=$platform/android.jar"
[[ -z "$sdk_only" ]] || exit 0

# Google's mirror of Maven Central: repo1.maven.org rate-limits shared cloud IPs (HTTP 429).
fetch https://maven-central.storage-download.googleapis.com/maven2/com/facebook/react/react-android/0.79.2/react-android-0.79.2-release.aar \
  731432c6e8b55133710e3dd982933f59fc3f9048 react-android.aar
[[ -f "$dir/react-android.jar" ]] || { unzip -p "$dir/react-android.aar" classes.jar > "$dir/react-android.jar.part" && mv "$dir/react-android.jar.part" "$dir/react-android.jar"; }
# Compile-only: React Android's classes carry Kotlin annotations; without the Kotlin standard
# library javac warns «unknown enum constant AnnotationRetention.RUNTIME» (#32). PluginHost
# provides it at run time, so it is never packaged.
fetch https://maven-central.storage-download.googleapis.com/maven2/org/jetbrains/kotlin/kotlin-stdlib/2.0.21/kotlin-stdlib-2.0.21.jar \
  618b539767b4899b4660a83006e052b63f1db551 kotlin-stdlib.jar

echo "NATIVE_REACT_JAR=$dir/react-android.jar"
echo "NATIVE_KOTLIN_JAR=$dir/kotlin-stdlib.jar"
