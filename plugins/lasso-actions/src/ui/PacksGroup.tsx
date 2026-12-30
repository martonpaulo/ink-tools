/**
 * Settings › Language Packs (#728): one row per pack the catalog offers, its size shown before any
 * byte is fetched. Download asks in the host's dialog with the size, again for a new version and on
 * a metered network (`prepareDownload`), and a missing piece or a failure shows as the group's note,
 * never a silent no-op. The packs live in the shared folder, so every Ink Tools tool reads them.
 */
import React, {useCallback, useEffect, useState} from 'react';
import {
  downloadPack,
  installedPack,
  readInstalled,
  type InstalledCatalog,
  type PackHost,
  type PackNeedsHost,
  type PackResult,
  type RemotePack,
} from '@ink-tools/pack-store';
import {isLanguage, LANGUAGE_NAMES} from '@ink-tools/ink-core';
import {MY_LANGUAGE_NAMES} from '@ink-tools/ink-core/languages';
import {
  ActionRow,
  RowGroup,
  type ConfirmAsk,
  type Problem,
} from '@ink-tools/ui-kit';
import {packCopy} from '../copy';
import {
  packFailureProblem,
  packNeedsProblem,
  packQuestionText,
  sizeText,
} from '../packs';

/** What the group reads and calls; the app binds the tablet's, tests and renders their own. */
export type PackDeps = {
  catalog: () => Promise<PackResult<RemotePack[]>>;
  host: PackHost;
  needs: PackNeedsHost;
  ask: ConfirmAsk;
};

/**
 * Pack languages that My Languages does not offer, by their own name (#728: the published catalog
 * holds `it`). ink-core's MY_LANGUAGE_NAMES names the others; adding one there would add a My
 * Languages offer, and adding one to LANGUAGE_NAMES would add translation directions.
 * shortcut: one map here for the pack languages outside both; upgrade to native names in the
 * language registry once a third table would need them.
 */
const PACK_ONLY_NAMES: Readonly<Record<string, string>> = {it: 'Italiano'};

/** A pack's language by its own name, as Lookup's directions and My Languages name it (#529); else its code. */
export function packLanguageName(language: string): string {
  const base = language.split('-')[0];
  if (isLanguage(base)) {
    return LANGUAGE_NAMES[base];
  }
  return MY_LANGUAGE_NAMES[base] ?? PACK_ONLY_NAMES[base] ?? base.toUpperCase();
}

/** A row's state line: the size, with the installed version when there is one. */
export function packRowText(
  pack: RemotePack,
  installed: InstalledCatalog,
): string {
  const size = sizeText(pack.size);
  const current = installedPack(installed, pack.language);
  if (current === null) {
    return size;
  }
  return current.version === pack.version && current.sha256 === pack.sha256
    ? packCopy.installed(current.version, size)
    : packCopy.update(current.version, size);
}

/** Text of a problem as one note: what, why, then each step. */
const problemText = ({what, reason, fix}: Problem): string =>
  [what, reason, ...(fix && 'steps' in fix ? fix.steps : [])]
    .filter(Boolean)
    .join(' ');

type Listed = {packs: RemotePack[]; installed: InstalledCatalog};

export function PacksGroup({deps}: {deps: PackDeps}): React.JSX.Element {
  const [listed, setListed] = useState<Listed | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [packs, installed] = await Promise.all([
      deps.catalog(),
      readInstalled(deps.host),
    ]);
    // A list that cannot be read is no failed install: the note says only why (#728).
    if (!packs.ok) {
      return setProblem({what: packFailureProblem(packs).reason ?? ''});
    }
    if (!installed.ok) {
      return setProblem({what: packFailureProblem(installed).reason ?? ''});
    }
    setListed({packs: packs.value, installed: installed.value});
  }, [deps]);
  useEffect(() => {
    load();
  }, [load]);

  const download = async (pack: RemotePack) => {
    if (listed === null) {
      return;
    }
    setProblem(null);
    setBusy(pack.language);
    let dialogFailed = false;
    const ended = await downloadPack(pack, {
      host: deps.host,
      needs: deps.needs,
      installed: listed.installed,
      ask: async question => {
        const answer = await deps.ask(
          packQuestionText(question, packLanguageName(pack.language)),
          packCopy['button.download'],
          packCopy['button.cancel'],
        );
        dialogFailed = !answer.ok;
        return answer.ok && answer.value;
      },
    });
    setBusy(null);
    if (!ended.ok) {
      setProblem(packFailureProblem(ended));
    } else if (ended.value.kind === 'needs') {
      setProblem(packNeedsProblem(ended.value.missing, pack.size));
    } else if (dialogFailed) {
      // The question could not be shown, so nothing was fetched; say so rather than do nothing.
      setProblem(
        packFailureProblem({
          ok: false,
          code: 'HOST',
          message: 'the dialog could not be shown',
        }),
      );
    }
    await load();
  };

  const note = problem
    ? problemText(problem)
    : listed === null
    ? packCopy.loading
    : packCopy.caption;
  return (
    <RowGroup note={note}>
      {listed !== null && listed.packs.length === 0 && (
        <ActionRow
          title={packCopy.empty}
          action={{
            label: packCopy['button.download'],
            disabled: true,
            onPress: () => {},
          }}
        />
      )}
      {(listed?.packs ?? []).map(pack => {
        const current = installedPack(listed!.installed, pack.language);
        const upToDate =
          current !== null &&
          current.version === pack.version &&
          current.sha256 === pack.sha256;
        return (
          <ActionRow
            key={pack.language}
            title={packLanguageName(pack.language)}
            subtitle={
              busy === pack.language
                ? packCopy.downloading
                : packRowText(pack, listed!.installed)
            }
            action={{
              label: packCopy['button.download'],
              accessibilityLabel: `${
                packCopy['button.download']
              } ${packLanguageName(pack.language)}`,
              disabled: upToDate || busy !== null,
              onPress: () => {
                download(pack);
              },
            }}
          />
        );
      })}
    </RowGroup>
  );
}
