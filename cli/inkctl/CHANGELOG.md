# Changelog

Each version of the PyPI package `inkctl`, newest first; the tag `inkctl-v<version>` releases it.

## 0.1.0 (not released yet)

- First package: `pipx install inkctl` installs the command, with its sign-in page's icon and styles and the Todoist and Google addresses it reads ([#982](https://github.com/martonpaulo/ink-tools/issues/982)).
- `inkctl --version` prints the package version.
- An installed package receives LocalSend files in `~/Downloads/inkctl`; a clone keeps `.scratch/localsend-received`.
- A command that needs a plugin the tablet does not have stops with exit code 16, `plugin_missing`, and says which plugin and where to download it.
