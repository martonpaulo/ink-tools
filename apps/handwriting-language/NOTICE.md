# Notice

Handwriting Language is licensed under GPL-3.0-or-later, as the repository is ([LICENSE](../../LICENSE)). It ships third-party data:

| Project | License | What Handwriting Language uses | Details |
| --- | --- | --- | --- |
| [Unicode CLDR](https://github.com/unicode-org/cldr-json) 49.0.0, the npm packages `cldr-core`, `cldr-misc-full` and `cldr-transforms` 49.0.0 | Unicode-3.0 | The language registry's Java copy it compiles from sn-adapter, `packages/sn-adapter/native/com/inktools/languages/LanguageData.java`: codes, grid letters and folding tables, written by `scripts/language_registry.py` ([#500](https://github.com/martonpaulo/ink-tools/issues/500)) | the language registry's pins, `registry/languages/sources.json` |
