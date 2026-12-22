# Install Ink Tools on a Supernote

How a person outside the project installs, updates and removes an Ink Tools plugin on a Supernote
tablet, and installs the other tools ([#373](https://github.com/martonpaulo/ink-tools/issues/373)). Read the notice first.

## Contents

- [Before you install](#before-you-install)
- [What you can install](#what-you-can-install)
- [Install a plugin](#install-a-plugin)
- [Update a plugin](#update-a-plugin)
- [Remove a plugin](#remove-a-plugin)
- [Install the Mac app](#install-the-mac-app)
- [For developers](#for-developers)

## Before you install

<!-- risk-notice:start: written by scripts/risk_notice.py from docs/risk-notice.md -->
<p><strong>Ink Tools is independent.</strong> It is not made, affiliated with, endorsed or reviewed by Ratta. «Supernote» is a trademark of its owner and names the device only.</p>
<p>Some tools use parts of the tablet's software that Ratta does not document. A firmware update can change those parts and break a feature until we fix it. Each tool on the tablet checks for that when it starts. It then says which of its features an update turned off.</p>
<p>No tool needs root or modified firmware. Use these tools at your own risk, and keep a backup of your notes before you install or update one.</p>
<!-- risk-notice:end -->

## What you can install

A tool gets a stable release only when it is ready: the README marks it Beta or Working and no
open P0 or P1 issue names it. Each release lists the permissions the tool asks for and every
network service it sends data to.

| Tool | Stable release | File | Why not yet |
| :--- | :--- | :--- | :--- |
| Smart Pen | yes, from `0.1.0` | `SmartPen-<version>.snplg` | |
| Import & Export | yes, from `0.1.0` | `Relay-<version>.snplg` | |
| Lasso Actions | not yet | | an open P1 issue: [#13](https://github.com/martonpaulo/ink-tools/issues/13) |
| Account Sync | not yet | | in progress |
| Image Editing | not yet | | in progress |
| Puzzles | not yet | | in progress: no game yet ([#376](https://github.com/martonpaulo/ink-tools/issues/376)) |
| Handwriting Language | not yet | `lingo-app-<version>.apk` | test builds ship as prereleases signed with its release key ([#494](https://github.com/martonpaulo/ink-tools/issues/494)); it is a sideloaded app, not a plugin |
| Ink Pages | no, retired | `Ink-Pages-<version>.zip` | the Mac app gets no new release; a web version is in development |
| Ink Tools Helper, Ink Tools Probe | no release | | developer tools for this project, never offered to others |

Every other build on the [releases page](https://github.com/martonpaulo/ink-tools/releases) is a
prerelease for testing.

## Install a plugin

1. Download the plugin's `.snplg` file from [inktools.martonpaulo.com](https://inktools.martonpaulo.com/#tools).
2. Copy the file into the tablet's `MyStyle` folder, over a USB cable or Supernote Cloud.
3. On the tablet, open **Settings** › **Apps** › **Plugins** › **Select Plugin Package**, choose the file and tap **Install**.
4. Open the plugin. When the tablet asks for a permission, choose **Always Allow**.

## Update a plugin

Copy the new `.snplg` into `MyStyle` and install it the same way. Choose the file with the new version in its name.

## Remove a plugin

Open **Settings** › **Apps** › **Plugins**, tap the plugin, then tap **Uninstall**. Your notes stay as they are.

## Install the Mac app

The Ink Pages Mac app is retired and gets no new feature. A web version for macOS and Linux is in development. The last beta stays available. It needs a Mac with macOS 26 or later, on Apple silicon or Intel, and opens `.note` files that are already on your Mac, to read them.

1. Download the ZIP from the Ink Pages card at inktools.martonpaulo.com.
2. Open the ZIP and move the app to the Applications folder.
3. Open the app from the Applications folder.

## For developers

A developer with [Homebrew](https://brew.sh) can install the same signed last beta of the retired Ink Pages Mac app
with one command, and `brew upgrade` installs each new version
([#445](https://github.com/martonpaulo/ink-tools/issues/445)):

```bash
brew install --cask martonpaulo/tap/ink-pages
```

Whoever installed the app under its earlier name, `note-editor`, gets Ink Pages with `brew upgrade`
([#931](https://github.com/martonpaulo/ink-tools/issues/931)).
