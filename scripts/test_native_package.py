"""The light native build of each plugin with native code (#153).

- A failed native step leaves no `.snplg` without its `app.npk`: `buildPlugin.sh` writes a JS-only
  package first, and the tablet fails to load it.
- `packages/native-build/native-toolchain.sh` is the one toolchain script; no plugin keeps a copy
  (#295), so one fix reaches them all, and it installs into the checkout's one `.toolchain/` (#682).
"""

import json
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
import unittest
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOOLCHAIN = ROOT / "packages/native-build/native-toolchain.sh"
LINGO_TOOLCHAIN = ROOT / "apps/handwriting-language/scripts/toolchain.sh"


def native_plugins():
    return sorted(
        folder
        for folder in (ROOT / "plugins").iterdir()
        if (folder / "scripts/native-build.cjs").is_file()
    )


def toolchain_code():
    lines = TOOLCHAIN.read_text().splitlines()
    return "\n".join(line for line in lines if not line.lstrip().startswith("#"))


def packages_with_toolchain(temp, script):
    """`temp/packages`: every shared package as a link, but native-build a copy, as Node resolves a
    link to the real folder and its real toolchain, with `script` as its toolchain script."""
    packages = temp / "packages"
    packages.mkdir()
    for package in (ROOT / "packages").iterdir():
        if package.name != "native-build":
            (packages / package.name).symlink_to(package)
    shutil.copytree(ROOT / "packages/native-build", packages / "native-build")
    (packages / "native-build" / TOOLCHAIN.name).write_text(script)


def plugin_after_js_build(temp, plugin):
    """`plugin` in the checkout `temp` as `buildPlugin.sh` leaves it: its folder and its JS-only package."""
    # The same depth as in the repository: some builds read ../../../packages.
    root = temp / "plugins" / plugin.name
    (root / "scripts").mkdir(parents=True)
    for name in ("native-build.cjs", "host-tools.cjs"):
        shutil.copy(plugin / "scripts" / name, root / "scripts" / name)
    # buildPlugin.sh names the package after package.json; the display name in
    # PluginConfig.json may differ, as «Word Lookup» does for lookup (#176).
    name = json.loads((plugin / "package.json").read_text())["name"]
    (root / "package.json").write_text(json.dumps({"name": name}))
    shown = {"name": f"{name} display name"}
    (root / "PluginConfig.json").write_text(json.dumps(shown))
    generated = root / "build/generated"
    generated.mkdir(parents=True)
    (generated / "PluginConfig.json").write_text(json.dumps(shown))
    outputs = root / "build/outputs"
    outputs.mkdir()
    package = outputs / f"{name}.snplg"
    package.write_bytes(b"JS-only package from buildPlugin.sh")
    return root, package


# Stands for java, javac, jar and aapt2: it writes the archive a build step asks for.
FAKE_TOOL = """#!/usr/bin/env python3
import sys, zipfile
for option, value in zip(sys.argv, sys.argv[1:]):
    if option in ("--output", "-o"):
        with zipfile.ZipFile(value, "w") as archive:
            archive.writestr("classes.dex", "dex")
            archive.writestr("AndroidManifest.xml", "manifest")
"""


def fake_toolchain(temp):
    """Fake build tools in `temp/tools`, and the toolchain script that prints their paths."""
    tools = temp / "tools"
    for name in ("bin/java", "bin/javac", "bin/jar", "aapt2", "lib/d8.jar"):
        tool = tools / name
        tool.parent.mkdir(parents=True, exist_ok=True)
        tool.write_text(FAKE_TOOL)
        tool.chmod(0o755)
    jars = [f"NATIVE_{jar}={tools / 'lib/d8.jar'}" for jar in ("ANDROID_JAR", "REACT_JAR", "KOTLIN_JAR")]
    return "\n".join(f"echo '{line}'" for line in [f"NATIVE_BUILD_TOOLS={tools}", *jars])


class NativePackageTest(unittest.TestCase):
    def test_plugins_with_native_code_are_found(self):
        self.assertGreaterEqual(len(native_plugins()), 2)

    def test_failed_native_step_leaves_no_package(self):
        for plugin in native_plugins():
            with self.subTest(plugin=plugin.name), tempfile.TemporaryDirectory() as temp:
                # As the Linux archive's checksum failed on the Mac.
                packages_with_toolchain(pathlib.Path(temp), "echo toolchain failed >&2; exit 1\n")
                root, package = plugin_after_js_build(pathlib.Path(temp), plugin)
                result = subprocess.run(
                    ["node", "scripts/native-build.cjs", "--package"],
                    cwd=root, capture_output=True, text=True,
                )
                self.assertNotEqual(result.returncode, 0, result.stdout)
                self.assertIn("toolchain failed", result.stderr)
                self.assertFalse(package.exists(), f"{package.name} left without app.npk")

    def test_every_package_carries_the_licence_and_the_notices(self):
        # The GPL travels with each package, and so does each third-party notice (#913), for a
        # plugin with a NOTICE.md of its own and for one without.
        notices = [ROOT / "NOTICE.md", *sorted((ROOT / "packages").glob("*/NOTICE.md"))]
        fonts = [ROOT / "design/fonts/OFL-Figtree.txt", ROOT / "packages/picture-search/src/data/stroke-font-OFL.md"]
        own = {plugin.name: (plugin / "NOTICE.md").is_file() for plugin in native_plugins()}
        self.assertEqual(set(own.values()), {True, False}, "both cases are needed")
        for plugin in native_plugins():
            with self.subTest(plugin=plugin.name), tempfile.TemporaryDirectory() as name:
                temp = pathlib.Path(name)
                packages_with_toolchain(temp, fake_toolchain(temp))
                for shared in ("LICENSE", "NOTICE.md", "design"):
                    (temp / shared).symlink_to(ROOT / shared)
                root, package = plugin_after_js_build(temp, plugin)
                (root / "native").symlink_to(plugin / "native")
                carried = [*notices, *fonts]
                if own[plugin.name]:
                    shutil.copy(plugin / "NOTICE.md", root / "NOTICE.md")
                    carried.append(plugin / "NOTICE.md")
                result = subprocess.run(
                    ["node", "scripts/native-build.cjs", "--package"],
                    cwd=root, capture_output=True, text=True, env={**os.environ, "JAVA_HOME": str(temp / "tools")},
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                with zipfile.ZipFile(package) as archive:
                    self.assertEqual(archive.read("LICENSE"), (ROOT / "LICENSE").read_bytes())
                    notice = archive.read("NOTICE.txt").decode()
                    self.assertIn("app.npk", archive.namelist())
                for file in carried:
                    self.assertTrue(file.read_bytes().decode().strip() in notice, f"NOTICE.txt misses {file}")

    def test_no_plugin_keeps_its_own_toolchain_script(self):
        self.assertTrue(TOOLCHAIN.is_file(), TOOLCHAIN)
        for plugin in native_plugins():
            with self.subTest(plugin=plugin.name):
                self.assertFalse((plugin / "scripts/native-toolchain.sh").exists())

    def test_compile_path_holds_the_annotations_react_native_omits(self):
        # CI's javac 25 failed Image Editing on «unknown enum constant Mode.LOCAL» (#226): React
        # Native's classes carry Infer's @Nullsafe, which its jar does not ship.
        build = (ROOT / "packages/native-build/native-build.cjs").read_text(encoding="utf-8")
        stub = ROOT / "packages/native-build/compile-only/com/facebook/infer/annotation/Nullsafe.java"
        self.assertTrue(stub.is_file(), stub)
        self.assertIn("LOCAL", stub.read_text(encoding="utf-8"))
        self.assertRegex(build, r"'-cp', \[[^\]]*compileOnly\]")
        self.assertNotIn("compileOnly", build.split("'--classpath'", 1)[1].split("\n", 1)[0])

    def test_validate_workflow_compiles_the_native_code(self):
        # Cloud sessions have no Android SDK, so CI is the only place the Android Java compiles
        # before a hand-off (#235): each native plugin's validate job builds its package.
        for plugin in native_plugins():
            with self.subTest(plugin=plugin.name):
                workflow = ROOT / f".github/workflows/validate-{plugin.name}.yml"
                text = workflow.read_text()
                self.assertTrue("run: npm run build\n" in text, f"{workflow.name} never runs npm run build")
                checked = re.search(r"unzip -l build/outputs/\S+\.snplg \| grep -q app\.npk", text)
                self.assertTrue(checked, f"{workflow.name} never checks the package for app.npk")
                # A shared package whose Java the build compiles must trigger the job too.
                build = (plugin / "scripts/native-build.cjs").read_text()
                for package in sorted(set(re.findall(r"\.\./\.\./\.\./packages/([\w-]+)", build))):
                    watched = f"'packages/{package}/" in text
                    self.assertTrue(watched, f"{workflow.name} paths miss packages/{package}/")

    def test_workflows_cache_the_checkout_toolchain(self):
        # The toolchain is one folder per checkout (#682): a cache of a plugin's own .toolchain
        # restores and saves a folder no build writes.
        for workflow in sorted((ROOT / ".github/workflows").glob("*.yml")):
            with self.subTest(workflow=workflow.name):
                stale = re.findall(r"path: \S+/\.toolchain\b", workflow.read_text())
                self.assertEqual(stale, [], f"{workflow.name} caches a toolchain other than the checkout's .toolchain")

    def test_app_validate_workflow_builds_the_apk(self):
        apps = [
            folder
            for folder in (ROOT / "apps").iterdir()
            if (folder / "scripts/build.cjs").is_file() and any((folder / "src").rglob("*.java"))
        ]
        self.assertGreaterEqual(len(apps), 1)
        for app in apps:
            with self.subTest(app=app.name):
                workflow = ROOT / f".github/workflows/validate-{app.name}.yml"
                built = "run: node scripts/build.cjs\n" in workflow.read_text()
                self.assertTrue(built, f"{workflow.name} never builds the APK")

    def run_toolchain_offline(self, temp, plugin, system="/usr/bin:/bin"):
        """The toolchain script, copied into `temp`'s checkout, with an SDK that holds build-tools and
        platform and a `curl` that logs its output path and writes bytes no pinned SHA-1 matches.
        `system` is the PATH after that `curl`."""
        script = temp / "packages/native-build" / TOOLCHAIN.name
        if not script.exists():
            script.parent.mkdir(parents=True)
            shutil.copy(TOOLCHAIN, script)
            for jar in ("build-tools/35.0.0/lib/d8.jar", "platforms/android-35/android.jar"):
                (temp / "sdk" / jar).parent.mkdir(parents=True, exist_ok=True)
                (temp / "sdk" / jar).write_text("jar")
            bin_dir = temp / "bin"
            bin_dir.mkdir()
            curl = bin_dir / "curl"
            curl.write_text(
                '#!/usr/bin/env bash\n'
                'while [[ $# -gt 0 ]]; do [[ $1 == -o ]] && out=$2; shift; done\n'
                'echo "$out" >> "$(dirname "$0")/curl.log"; echo not the archive > "$out"\n'
            )
            curl.chmod(0o755)
        (temp / "plugins" / plugin).mkdir(parents=True, exist_ok=True)
        env = {"PATH": f"{temp / 'bin'}:{system}", "ANDROID_HOME": str(temp / "sdk")}
        return subprocess.run(
            [shutil.which("bash"), str(script), str(temp / "plugins" / plugin)],
            capture_output=True, text=True, env=env,
        )

    def run_lingo_toolchain_offline(self, temp, sdk):
        """The Lingo app's toolchain script in `temp`'s checkout, beside the shared one, with or
        without an `ANDROID_HOME` that holds build-tools and platform."""
        self.run_toolchain_offline(temp, "first")
        (temp / "bin/curl.log").unlink(missing_ok=True)
        script = temp / "apps/handwriting-language/scripts/toolchain.sh"
        script.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(LINGO_TOOLCHAIN, script)
        env = {"PATH": f"{temp / 'bin'}:/usr/bin:/bin"}
        if sdk:
            env["ANDROID_HOME"] = str(temp / "sdk")
        return subprocess.run(["bash", str(script)], capture_output=True, text=True, env=env)

    def test_lingo_app_reuses_the_checkout_toolchain(self):
        # The Lingo app kept its own copy of build-tools and platform (#682).
        with tempfile.TemporaryDirectory() as name:
            temp = pathlib.Path(name).resolve()
            result = self.run_lingo_toolchain_offline(temp, sdk=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout.splitlines(), [
                f"LINGO_APP_BUILD_TOOLS={temp / 'sdk/build-tools/35.0.0'}",
                f"LINGO_APP_ANDROID_JAR={temp / 'sdk/platforms/android-35/android.jar'}",
            ])
            self.assertFalse((temp / "bin/curl.log").exists(), "an SDK run downloads nothing")
            app = temp / "apps/handwriting-language"
            self.assertFalse((app / ".toolchain").exists())
            (temp / "sdk").rename(temp / "no-sdk")
            result = self.run_lingo_toolchain_offline(temp, sdk=False)
            self.assertNotEqual(result.returncode, 0, result.stdout)
            self.assertIn("SHA-1 mismatch", result.stderr)
            for path in (temp / "bin/curl.log").read_text().split():
                self.assertEqual(pathlib.Path(path).parent, temp / ".toolchain")
            self.assertFalse((app / ".toolchain").exists())

    def test_toolchain_refuses_an_unknown_option(self):
        with tempfile.TemporaryDirectory() as name:
            result = subprocess.run(["bash", str(TOOLCHAIN), name, "--sdk"], capture_output=True, text=True)
            self.assertEqual(result.returncode, 2)
            self.assertIn("unknown option --sdk", result.stderr)

    def test_toolchain_is_one_folder_per_checkout_and_refuses_a_wrong_sha1(self):
        # Each plugin kept its own 587 MB copy (#682): every plugin now downloads into one folder.
        with tempfile.TemporaryDirectory() as name:
            temp = pathlib.Path(name).resolve()
            for plugin in ("first", "second"):
                result = self.run_toolchain_offline(temp, plugin)
                self.assertNotEqual(result.returncode, 0, result.stdout)
                self.assertIn("SHA-1 mismatch", result.stderr)
                self.assertFalse((temp / "plugins" / plugin / ".toolchain").exists())
            fetched = (temp / "bin/curl.log").read_text().split()
            self.assertEqual(len(fetched), 2)
            for path in fetched:
                self.assertEqual(pathlib.Path(path).parent, temp / ".toolchain")
            # A mismatch keeps neither the file nor its part.
            self.assertEqual(sorted((temp / ".toolchain").iterdir()), [])

    def test_toolchain_clears_what_an_interrupted_run_left_and_a_dead_lock(self):
        # A part download, a half-unpacked folder and the lock of a run that is gone (#682 review).
        with tempfile.TemporaryDirectory() as name:
            temp = pathlib.Path(name).resolve()
            shared = temp / ".toolchain"
            (shared / ".lock").mkdir(parents=True)
            (shared / ".lock/pid").write_text("999999999")
            (shared / "react-android.aar.part").write_text("half")
            (shared / "platform.tmp").mkdir()
            result = self.run_toolchain_offline(temp, "first")
            self.assertIn("SHA-1 mismatch", result.stderr)
            self.assertEqual(sorted(path.name for path in shared.iterdir()), [])

    def test_toolchain_keeps_no_zip_beside_its_folder(self):
        code = toolchain_code()
        self.assertIn('rm -f "$dir/$folder.zip"', code)
        self.assertIn('unpacked "$folder" "$sha" && return', code)

    def test_toolchain_checks_with_the_sha1_tool_the_system_has(self):
        # Fedora has no shasum (#964). Each system holds the script's other commands and these sums.
        pinned = re.search(r"([0-9a-f]{40}) react-android\.aar", toolchain_code()).group(1)
        for sums in (["sha1sum"], ["shasum"], []):
            with self.subTest(sums=sums), tempfile.TemporaryDirectory() as name:
                temp = pathlib.Path(name).resolve()
                system = temp / "system"
                system.mkdir()
                for tool in ("bash", "cat", "dirname", "mkdir", "mv", "rm", "sleep", "uname", "unzip"):
                    # The system folders only: a cloud session puts a guard script for rm first on PATH (#987).
                    (system / tool).symlink_to(shutil.which(tool, path="/usr/bin:/bin") or shutil.which(tool))
                for tool in sums:
                    (system / tool).write_text(f'#!/bin/sh\necho "{pinned}  file"\n')
                    (system / tool).chmod(0o755)
                result = self.run_toolchain_offline(temp, "first", system)
                self.assertNotEqual(result.returncode, 0)
                if sums:
                    # The first file matches its pinned sum; the next one has another sum.
                    self.assertNotIn("mismatch for https://maven-central.storage-download.googleapis.com/maven2/com/facebook", result.stderr)
                    self.assertTrue((temp / ".toolchain/react-android.aar").exists(), result.stderr)
                else:
                    self.assertIn("install sha1sum or shasum", result.stderr)
                    self.assertNotIn("mismatch", result.stderr)
                    self.assertFalse((temp / "bin/curl.log").exists())


if __name__ == "__main__":
    unittest.main()
