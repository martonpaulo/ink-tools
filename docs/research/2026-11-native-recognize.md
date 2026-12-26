# Can a plugin trigger the native lasso «Recognize as Text»?

Status: research for [#613](https://github.com/martonpaulo/ink-tools/issues/613), 2026-11-29. One
agent-driven device round on the owner's Manta (firmware `Chauvet.E103.2610191001.2559_release`).
A throwaway Ink Tools Probe build was used: `main` `a123db04` plus a native `exec` and `broadcast`
call, never landed. It ran on the test note `Note/Tests/Recognize 613 2026-11-29.note`.

Marks, as in [`../supernote.md`](../supernote.md): **[measured]** on the tablet in this round;
**[source]** device data from the note app, with the class name; **[inference]** reasoned, not run.

## Answer in short

**A working route: simulated taps from the plugin's own native code.** The plugin host runs as
`android.uid.system` ([`2026-11-handwriting-language.md`](2026-11-handwriting-language.md)). So a
native module in a plugin can run `input tap`. The plugin lassoed the word «sol» with `lassoElements`,
then tapped the lasso «⋯» and then the «Recognize as Text» row. The note app turned the strokes into
a 72 pt text box «sol» at the word's place [measured].

Limits of that route:

- It needs a lasso selection of handwriting only. The row is grayed out for any other selection
  [source: the lasso menu enables it only when strokes alone are selected].
- It taps screen coordinates: «⋯» at (1028, 384) for a lasso at y 480-700, and the row at
  (839, 857). They move with the lasso's place, the rotation and the menu's layout. So a plugin must
  read the menu's place before each tap, and it has no view tree of the note app to read it from
  [inference].
- The note's screen must be on top. Each `input tap` takes about 1.0-1.3 s, so about 2.3 s in all
  [measured].
- What the person sees: the «⋯» menu opens, then closes. The Text tool becomes the chosen tool, and
  the new text box stays open for editing with its toolbar (font, size, bold) shown. The note app's
  own undo arrow is active [measured].
- Driving the screen by simulated touch as a product feature is out of scope for
  [#613](https://github.com/martonpaulo/ink-tools/issues/613). This answers only whether a route
  exists.

## Routes tried

| Route | Result | Evidence |
| --- | --- | --- |
| Library call (`sn-plugin-lib` 0.2.3) | **no** | The note app answers 86 plugin calls; none runs the lasso recognition [source: its plugin call table]. `recognizeElements` returns the text only and does not change the page: on the A27 strokes it answered «casa», «a», «g» and so on, with the page unchanged [measured]. |
| Intent | **no** | The note app's exported components take no recognition action [source: its manifest]. |
| Broadcast | **no** | The note app's broadcast receiver has no recognition command. The near one, `com.ratta.intent.action.STAR_RECOGNITION_TYPE`, only reloads the five-star setting [source]. The lasso action runs from the menu button's click alone (`onRecognitionSelect(1)`) [source]. |
| Accessibility click | **not a plugin route** | The plugin host declares no accessibility service, and a plugin cannot add one. A separate sideloaded app could hold one ([`2026-11-tap-gestures.md`](2026-11-tap-gestures.md)) [inference]. |
| Key event / simulated tap from the plugin | **yes** | `input keyevent 0` and `input tap` exit 0 from the plugin's process; the taps reached the note app and ran the action (above) [measured]. `am` and `cmd activity` fail there (exit 255) [measured]. |

## For a decision on a plugin button

- Rebuilding the conversion (`recognizeElements` plus a batch update), as Lasso Actions' Convert to
  Text does ([#306](https://github.com/martonpaulo/ink-tools/issues/306)), stays the supported path.
  It needs no screen coordinates and leaves the chosen tool as it was.
- The tap route gives the note app's own text box and undo, but it depends on the menu layout and
  leaves the Text tool chosen.
