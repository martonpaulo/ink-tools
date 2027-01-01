# What we know about the Supernote

The one place for facts about the device that every plugin, tool and design uses. Each fact says
how it is known: **[measured]** on the owner's tablet, **[official]** from Ratta's docs or
changelog, **[reported]** by other developers, **[inference]**. Add a fact here when a session
learns one; a plugin's own brief keeps only what is specific to it.

## Contents

- [Public wording](#public-wording)
- [The owner's tablet](#the-owners-tablet)
- [Screen and units](#screen-and-units)
- [Grays and colors](#grays-and-colors)
- [Designing for the screen](#designing-for-the-screen)
- [Plugins](#plugins)
- [Files and sync](#files-and-sync)
- [Note file format](#note-file-format)
- [Network and ADB](#network-and-adb)

## Public wording

The repository is public: write a device fact by what it is and how it was seen («observed device
behavior», «device data», «measured on the tablet»), never by the method used on vendor software,
and name a vendor internal only where code needs it; `registry/items/` is the one home of internal
names. `scripts/public_wording.py` holds the forbidden terms and fails on them (gate `wording`,
[#408](https://github.com/martonpaulo/ink-tools/issues/408)).

## The owner's tablet

| Fact | Value | How known |
| :--- | :--- | :--- |
| Screen | 1920 x 2560 px, density 300 | [measured] `adb shell wm size`, `wm density`, 2026-11-14 |
| Model | Manta (A5 X2): `ro.product.board` reads `A5X2`, `getDeviceType()` = `5`. `ro.product.model` reads `Supernote Nomad`, a firmware identifier, not the model | [measured] 2026-11-14 and 2026-11-25; [official] SDK source for the type |
| Android | 11 | [measured] `ro.build.version.release` |
| Firmware | Chauvet 3.31.45, build `Chauvet.E103.2610191001.2559_release` | [measured] `ro.build.display.id`, 2026-11-14 |

The owner's tablet is the Manta. `ro.product.model` reads «Supernote Nomad»: a firmware identifier
shared with the Nomad line, not the model (owner, 2026-11-26). Never take the model from it. Read `ro.product.board` (`A5X2` is the Manta, `A6X2`
the Nomad) or `getDeviceType()`, as `inkctl status` does ([#284](https://github.com/martonpaulo/ink-tools/issues/284)).

## Screen and units

- Manta: 1920 x 2560 px, 10.7 inch, 3:4, about 299 ppi, so 1 mm is about 11.8 px [official specs,
  arithmetic in [`research/plugin-brief/brief.md`](research/plugin-brief/brief.md)].
- Nomad: 1404 x 1872 px, 7.8 inch, 3:4, about 300 ppi [official specs only; never measured: the
  owner's tablet is the Manta, [#284](https://github.com/martonpaulo/ink-tools/issues/284)]. Handwriting Language's
  button place is tested on both screens, each turned both ways
  ([#244](https://github.com/martonpaulo/ink-tools/issues/244)).
- A floating window of a sideloaded app follows a screen turn: Handwriting Language's button,
  saved at the lower leading corner, sat at (0, 1800) on the turned 2560 x 1920 screen and back at
  (0, 2440) after [measured, `user_rotation` 1 then 0, 2026-11-25,
  [#244](https://github.com/martonpaulo/ink-tools/issues/244)].
- Turning the Manta over adb does not hold: the firmware resets `user_rotation` to 0 at once
  [measured, Manta, 2026-12-09]. The turned layout is checked by renders, not on the tablet
  ([rule](architecture.md#device-checks-and-layouts)).
- A page has the same 1920 x 2560 size; `getPageSize` answers it [measured, build 0.1.0 (3)].
- The note's toolbar is a band 116 px wide at the left of the page, in portrait (y 0 to 1843) and in
  landscape (y 0 to 1557 of 1920). Writing Posture (Settings › Display & Input › Gestures) does not
  move it: set to the left-hand picture, the toolbar stayed at x 0 to 116. The note's own
  Toolbar Position (the gear in the note's sidebar) moves it to one of four places, each band
  116 px: left x 0 to 116 and right x 1804 to 1920, both y 0 to 1843; top y 0 to 116 and bottom
  y 2444 to 2560, both x 0 to 1557, with the page bar moved to the top (y 0 to 116) when the
  toolbar is at the bottom. There is no option to hide it [measured, Manta, portrait, 2026-11-28,
  [#577](https://github.com/martonpaulo/ink-tools/issues/577)].
- The note's page bar covers a portrait page's bottom 116 px, from y 2444 of 2560 (about 9.8 mm): a
  Puzzles footer line drawn lower lost the bottom of its «g», «9» and «,» under it [measured,
  Manta, Puzzles 0.1.0 beta 1, 2026-11-27, [#553](https://github.com/martonpaulo/ink-tools/issues/553)].
  So a Puzzles page keeps its footer above the bar (`PAGE_MM.pageBar` and `PAGE_MM.bottom` in
  `packages/puzzle-core/src/page/look.ts`); the bar on a landscape page is not measured yet and
  takes the same margin [inference]. Layout 2 left only half a millimeter of paper over the bar, and
  the owner's photo of a Kakuro page showed the rule line against it, so layout 3 keeps 2.5 mm
  (`PAGE_MM.barClearance`) [measured, owner photo, 2026-11-28].
- Stroke points from `getElements` are page pixels [measured, Probe, 2026-11-17,
  [#206](https://github.com/martonpaulo/ink-tools/issues/206)]. The pen digitizer (EMR) spans 21632 x
  16224 on the Manta page, its x running down the page and its y from the right edge to the left
  (`PointUtils.getRealMaxX`, `getRealMaxY` and `emrPoint2Android` in sn-plugin-lib 0.2.3, which
  says points are pixels after 0.1.65) [official source].
- The points of an `event_pen_up` element are in EMR units, not page pixels: the first stroke read
  raw 6627..7033 x 11625..12059 and converted to 493..544 x 784..832 page px with the formula of
  `PointUtils.emrPoint2Android` [measured, Real-Time Conversion 0.1.0 beta 2, 2026-11-17, firmware
  `Chauvet.E103.2610191001.2559`, [#206](https://github.com/martonpaulo/ink-tools/issues/206)].
  A plugin converts them once, through `sn-adapter`'s `readEmrRange` and `emrToPage`.
- EMR points follow the screen, whatever the page: they convert to screen pixels with the display
  size, and a page made for another Supernote model (an A5X or A6X page, 1404 x 1872, on a Manta)
  is scaled to fill the screen, so screen pixels scale to the page's own by page side over screen
  side. Converting with the page size alone put a shape 516 px to the left on such a page
  [reported, Snap 0.9.4 release notes, a measured fact; not yet seen on our tablets,
  [#269](https://github.com/martonpaulo/ink-tools/issues/269)]. `sn-adapter` reads the display
  size with `PluginCommAPI.getPageDisplaySize`, deprecated in sn-plugin-lib 0.2.3 for `getPageSize`
  but the one call that answers the screen [inference; a device round confirms it on such a note].
- `recognizeElements` accepts only the page's own elements, from `getElements`: on the pen-up
  elements it failed for every word with «Recognition failed. Please try again!» [measured, beta
  2]; on the same strokes read from the page it answered («converted 4 characters from 4 strokes»)
  [measured, Real-Time Conversion 0.1.0 beta 5, 2026-11-17,
  [#206](https://github.com/martonpaulo/ink-tools/issues/206)].
- A pen-up element's uuid is not the uuid `getElements` gives the same stroke: none of a word's 4
  strokes was found by uuid in a page read of 4 elements [measured, Real-Time Conversion 0.1.0
  beta 3, 2026-11-17, [#206](https://github.com/martonpaulo/ink-tools/issues/206)]. In sn-plugin-lib
  0.2.3 the uuid is the key of the element's native point cache (`ElementDataAccessor`), made for
  each event or read [official source]. So a pen-up stroke is found in a page read by its bounds in
  page pixels: beta 5 found 6 of 7 and 1 of 8 page elements that way [measured, 2026-11-17].
- `batchUpdatePageElements` refuses a text box whose `textRect` holds a non-integer, with
  «`elements[0].textBox.textRect.right` must be an integer» [measured, Real-Time Conversion 0.1.0
  beta 5, 2026-11-17, [#206](https://github.com/martonpaulo/ink-tools/issues/206)].
- With no pen event running, `batchUpdatePageElements` redraws the page by itself, about 100 ms
  after it answers. While Real-Time Text converts during writing, the page is not drawn again until
  the next page change or reload [measured, 2026-11-29 and owner pen test 2026-11-17,
  [#206](https://github.com/martonpaulo/ink-tools/issues/206)]. The answer is `true` in both cases.
  `reloadFile` draws the page again in about 340 ms. A plugin's native code can also send the note
  app's flash-screen broadcast, which draws the page in about 190 ms. A reload started on the real
  pen's pen down answers in 550 ms and reloads the page's layers [measured, owner pen round
  2026-12-03]. Each route, with its
  timing: [`research/2026-11-page-redraw.md`](research/2026-11-page-redraw.md)
  ([#612](https://github.com/martonpaulo/ink-tools/issues/612)).
- A plugin's native code can run `input tap` (the host runs as the system uid), which can press the
  note app's own lasso «Recognize as Text». No library call, intent or broadcast does that
  ([`research/2026-11-native-recognize.md`](research/2026-11-native-recognize.md),
  [#613](https://github.com/martonpaulo/ink-tools/issues/613)).
- `modifyButtonRes` never changes a sidebar button on screen; unregistering and registering the
  button again does, at once
  ([`research/2026-11-sidebar-button-state.md`](research/2026-11-sidebar-button-state.md),
  [#614](https://github.com/martonpaulo/ink-tools/issues/614)).
- A design board for this screen is 3:4; the study sheets use 794 x 1059 CSS px boards and export
  to the Manta page.
- `adb shell screenrecord` does not make a usable video: its MP4 output fails as the file closes
  (exit 240 or 134), and its raw H.264 output plays with no timing. A run of `inkctl screen`
  captures, one every 1.4 s or so, held for their measured times, is the video route
  (`scripts/site_capture.py`) [measured, Manta, tablet shift 35, 2026-11-29,
  [#414](https://github.com/martonpaulo/ink-tools/issues/414)].

## Grays and colors

- The screen shows **16 gray levels**; PDFs are shown in 16 grays since firmware 3.31.45
  [official changelog].
- **Pen colors** (handwriting only): `#000000`, `#9D9D9D`, `#C9C9C9`, `#FEFEFE` [official,
  plugin API types
  [Stroke](https://docs.supernote.com/en/api-reference/supernote-plugin/types/stroke) and
  [PenInfo](https://docs.supernote.com/en/api-reference/supernote-plugin/types/pen-info)].
- **Ratta's own tones** (no brand color; grays and one dark blue):

  | Hex | Where | How known |
  | :--- | :--- | :--- |
  | `#EFEFEF`, `#E5E5E5` | supernote.com background, secondary background | [official] site theme |
  | `#050504`, `#000000`, `#4A4A4A` | site accent, text, headings | [official] site theme |
  | `#919DA9` | site gray-blue button | [official] site theme |
  | `#383838` | ink in the Supernote Partner app icon | [measured] App Store image |
  | `#4F4C5D` | Vegan Leather Folio, Dark Blue | [measured] product photo |
  | `#484848`, `#BBBDBC`, `#D4D4D4` | Canvas Folio gray, Half Folio light gray, Vegan Leather White | [measured] product photos |
  | `#CCCDCC` | the Manta's e-ink screen in product photos | [measured] product photo |

  Photo-measured values are a median of a flat area and can shift with the photo's light. Sources
  and links: [#97](https://github.com/martonpaulo/ink-tools/issues/97).

## Designing for the screen

Rules that held on the owner's study sheets (2026-11-13) and the plugin screens:

- Use only a few grays, far apart: text, rules and borders black; context text `#444`; strong
  fill `#aaa`; highlight `#ccc`; soft panels `#eee`; background white. Never a tint as the only
  cue.
- Pastel and yellow fills turn white on the screen; a color must also differ in lightness.
- Lines never thinner than 1 px (1.5 px for borders); body text about 14 px on a 794 px board
  (about 8 pt on the Manta), 12 px the floor; photos in gray with a little more contrast.
- No handwritten font, never italic; Atkinson Hyperlegible reads well.
- One item per line; frames only where they carry meaning.
- Study sheets: content only in the top half; the bottom half is for handwriting.
- Plugin screens: touch target at least 10 mm, text at least 3 mm; the tokens live in
  `packages/ui-kit` and a test refuses smaller sizes ([#93](https://github.com/martonpaulo/ink-tools/issues/93)).
- A press on a row's label in the tablet's own Settings [measured, Manta, 2026-11-28, tablet queue
  rows 78 and 112]: a choice list (Display & Input › Font Size) chooses a row by a press anywhere on
  it, label included; a switch row (Display & Input › Auto Refresh) turns only by its switch, never
  by its label or the empty middle of its row. `ChoiceList` follows the native choice rows
  ([#554](https://github.com/martonpaulo/ink-tools/issues/554)); ui-kit's `SwitchRow` turns by a
  press anywhere on its row, which differs from the native switch row (checked on Smart Pen's
  Settings: a press on the title turns the setting).
- The tablet's own screens, measured (tabs, selected and disabled states, toolbars, popovers,
  dialogs, thumbnails, sizes, radii and spacing):
  [`research/2026-12-supernote-native-ui.md`](research/2026-12-supernote-native-ui.md)
  [measured, Manta, 2026-12-03].

## Plugins

- Install: copy the `.snplg` to `MyStyle/`, then Settings > Apps > Plugins > Select Plugin Package,
  which opens «Select Plugin» at `Supernote >> MyStyle`; pick the file, then «Install» at the top
  right. The Plugins page has no «Add Plugin», only «Go to InkHub» and «Select Plugin Package»; a
  plugin's on switch is the «ON» on its own page, not in the list [measured, Manta, device round 7,
  2026-11-26, [#373](https://github.com/martonpaulo/ink-tools/issues/373)].
  Reinstalling from the existing entry reinstalls the host's managed copy, not the new file
  [reported]; a versioned file name avoids picking the wrong one.
- Limits: 30 installed, 10 enabled [official, 3.29.44 announcement]. PluginHost 1.00.2610150 holds both in
  code: `PluginManager.PLUGIN_ENABLE_MAX_NUM = 10`, and enabling an 11th fails with error 201
  `ERROR_MAX_ENABLE_NUM`; `PluginInstallManager.PLUGIN_MAX_NUM` caps installed plugins at 30
  [device data, PluginHost 1.00.2610150, 2026-11-25]. Third-party plugins share the 10, so Ink Tools
  keeps at most 8 enabled ([`decisions.md`](decisions.md), [#304](https://github.com/martonpaulo/ink-tools/issues/304)).
- A plugin's view runs its start code once per plugin-host process: going back and opening the
  view again does not re-run it; `am force-stop com.ratta.supernote.pluginhost` starts a fresh
  process [measured, 2026-11-14, [#91](https://github.com/martonpaulo/ink-tools/issues/91)].
- A plugin can open a TCP listener and accept a connection over Wi-Fi, with the screen on and off
  [measured, 2026-11-14, [#91](https://github.com/martonpaulo/ink-tools/issues/91)].
- HTTPS `fetch` works; cleartext `http://` fails at once [measured, `brief.md`].
- PluginHost's network security policy refuses cleartext to the platform HTTP client too: a native
  module's `HttpURLConnection` POST to an `http` LocalSend receiver failed with «Cleartext HTTP
  traffic to <ip> not permitted» [measured, 2026-11-29, [#637](https://github.com/martonpaulo/ink-tools/issues/637)]. Android does not apply that
  policy to a plain `java.net.Socket` [documented, `NetworkSecurityPolicy`], so Device Link sends
  over `http` through its own socket client (`PlainHttp.java`); a send that arrives on the tablet
  is still to be measured.
- A plugin's Java can load another app's code: `createPackageContext("com.ratta.settings",
  CONTEXT_INCLUDE_CODE | CONTEXT_IGNORE_SECURITY)`, then its class loader loads the vendor's
  `RattaSwitch` and makes an instance, inside PluginHost [measured, firmware 3.31.45, 2026-11-25,
  [#287](https://github.com/martonpaulo/ink-tools/issues/287)]. Shown in a plugin view, it is not tried; Ink Tools does not use it, since its controls stay
  at the highest dependency level that serves ([`architecture.md` › Layer rules](architecture.md#layer-rules)).
- React Native's `URL` parses a string, but its getters throw: Account Sync 0.1.0-beta.10's To-Do
  pass failed with `URL.protocol is not implemented` [measured, 2026-11-17,
  [#209](https://github.com/martonpaulo/ink-tools/issues/209)]. React Native 0.79.2's
  `Libraries/Blob/URL.js` throws on every getter but `href`, and its `URLSearchParams` has only the
  constructor, `append` and `toString`. Tablet code takes `parseUrl` of `sync-core`; the `url` rule
  of `scripts/boundaries.py` refuses `new URL(` there.
- Plugin call times on the owner's tablet, one «Insert best picture» for «apple», Ink2Pic
  0.1.0-dev.17 [measured, 2026-11-14, [#19](https://github.com/martonpaulo/ink-tools/issues/19)]: `recognizeElements` 0.9 to 1.7 s,
  `insertPageElements` 0.1 to 0.3 s, re-lasso 0.4 to 0.6 s, writing the PNG under 20 ms, a 200 px
  contour conversion 0.16 to 0.25 s, measuring 12 page-1 thumbnails 5.7 s.
- A plugin's file calls reach only a whitelist of shared paths: Ink2Pic 0.1.0-dev.18 listing
  `/storage/emulated/0/.ink2pic-symbols` failed with `SecurityException: Plugin [...] is not allowed
  to access sdcard path outside whitelist` [measured, 2026-11-15, [#23](https://github.com/martonpaulo/ink-tools/issues/23)].
- Lasso buttons of all plugins share one «⋯» list under the lasso toolbar; each row's icon shows
  at about 60 px [measured, 2026-11-15 screenshot, [#107](https://github.com/martonpaulo/ink-tools/issues/107)]. A button takes one icon, so each plugin
  ships one 96 x 96 PNG per button, which the tablet scales down to that size (owner D43 A).
- Native launcher icons are 48 dp vector drawables on a 48 viewport: outline strokes 4 wide,
  black, no fill, round caps and joins, centerlines within 4 to 44 [measured, 2026-11-25, Settings,
  To-Do, Calendar, Email and Digest, pulled with `adb pull` and read with `aapt2 dump xmltree`;
  Note and Document are 64 px bitmaps with 4 px strokes; InkHub is the one filled icon,
  [#271](https://github.com/martonpaulo/ink-tools/issues/271)]. `design/icons/native.json` records them and `design/icons/icons.json` draws every Ink Tools icon to them.
- The Note app's toolbar and lasso icons are 64 px bitmaps with 4 px strokes whose ink keeps a
  median 11 px from the box on every side (17%) [measured, 2026-11-25, 71 icons of
  `com.ratta.supernote.note` that draw on white, [#271](https://github.com/martonpaulo/ink-tools/issues/271)]; 32 of their 41 single-stroke icons
  measure 4 px across a stroke, anti-aliasing summed [measured, 2026-11-25].
- The official plugins' icons fill more of their box than the Note app's toolbar icons: the Sticker
  plugin's `icon.png` (0.1.124, shipped inside PluginHost's APK) is 48 px, its ink spans 44 px with a
  2 px margin, and its stroke is 4 px. Settings > Plugins scales every plugin's icon file into the
  same box of about 57 screen px, where Sticker and Palette spanned 52 px with a 4.6 px stroke and
  the Ink Tools icons drawn to the toolbar values 34 to 36 px with a 3.6 px stroke [measured, Manta,
  2026-11-26, [#450](https://github.com/martonpaulo/ink-tools/issues/450)]. Each plugin icon is built
  from Tabler glyphs, scaled so its ink spans the Sticker icon's 44 of 48 on its longer side (a
  quarter pixel under) and centered, with a stroke of 4 of 48
  ([`decisions.md`](decisions.md#decision-index)).
- `PluginManager.unregisterButton(id)` of an id the plugin does not hold never answers: the JS
  promise stays pending forever [measured and device data, 2026-11-17, Image Editing 0.1.0 beta 11,
  [#226](https://github.com/martonpaulo/ink-tools/issues/226)]. `PluginButtonManager.unregisterPluginButtonInternal`
  throws `Throwable("Plugin button is not exists!")`, and its caller answers
  `promise.resolve(th)`, a Java `Throwable` the React Native bridge cannot pass. A plugin that
  awaits such a call before `registerButton` never registers its button, so the lasso menu shows
  no row for it. Register first, and never await an unregister of an id this runtime did not
  register itself.
- A lasso button registered while the plugin already runs shows in that list at once, and
  `insertText` puts a text box on the page [measured, 2026-11-15, [#115](https://github.com/martonpaulo/ink-tools/issues/115)].
- The Note app's own text box (toolbar › Text › New Text Box) offers exactly the sizes 36, 40,
  44, 48, 52, 68, 72 and 86, and a new box starts at 72; its bar has no color or tone control
  [observed device behavior, Manta, firmware 2559, 2026-12-01,
  [#509](https://github.com/martonpaulo/ink-tools/issues/509)]. The registry item
  `notefile.text-box-font-sizes` holds the list.
- A text box wraps a word its frame cannot hold on one line, and the wrapped line is drawn below
  the frame: Smart Pen's lasso box, four average letters (0.55 of the font size each) and one font
  size wide, drew «mes» and «a» on two lines, while «hola» and «luna», narrower letters, stayed on
  one. The typed letters have Roboto's shapes and spacing, «mesa» about 2.4 font sizes wide at
  about 103 px [measured, Manta, tablet row 140, 2026-11-28,
  [#590](https://github.com/martonpaulo/ink-tools/issues/590)]. So ink-core's `typedWidth` counts
  each letter at its Roboto width; the box's inner padding is [unverified].
- A text box draws its typed text in Roboto Regular, the Roboto 2 of Android (version 2.001047), at the
  record's font size in page pixels, anti-aliased in the screen's grays [measured on the tablet's own drawing,
  2026-12-26, [#976](https://github.com/martonpaulo/ink-tools/issues/976)]. Method: each box the tablet drew in
  the fixtures, one line each (`content.note` page 1 and the two boxes of `elements-tablet.note` at 40 px,
  `realtime-text-tablet.note` at 84 px), taken from the page's layer and fitted against Roboto drawn by
  Pillow 13 and by the core's portable drawing, a quarter pixel at a time:
  - The text's ink is as wide and as tall as Roboto's to 1 px (405 by 30 px for «Notebook editor fixture»,
    170 by 46 px for «casa»); the tablet draws «fi» as one ligature, and kerning changes no width by more
    than 1 px, so the portable drawing leaves both out.
  - The first letter's pen sits 0.475 to 0.494 font sizes right of the frame's left edge; the core uses
    0.48. The first baseline sits 1.055 to 1.072 font sizes below the frame's top: Roboto's highest point
    (`head` top, 2163 of 2048 units) rounded up to a whole pixel, 43 px at 40 and 89 px at 84, as Android's
    whole-pixel font metrics give.
  - A line holds the frame's width less twice that inset, 0.96 font sizes, and breaks after its last space
    that fits, or inside a word longer than a line: this gives every break measured on the tablet,
    «mes» and «a» but whole «hola» and «luna» in a box 3.2 font sizes wide
    ([#590](https://github.com/martonpaulo/ink-tools/issues/590)), «not» and «es» for «notes» at 40 px in 110 px
    ([#820](https://github.com/martonpaulo/ink-tools/issues/820)).
  - The frame keeps the height the writer gave it (53 px at 40, 111 px at 84 in the fixtures), which a one-line
    box of Roboto fills: 1.32 font sizes. A wrapped box draws its second line 47 px below the first at 40 px
    (`wrapped-text-tablet.note`, a box 330 px wide that broke «Wrapped text» and «box at forty»)
    [measured, Manta, 2026-12-27, [#976](https://github.com/martonpaulo/ink-tools/issues/976)]. Roboto 2's own line
    metrics, 2146 and 555 units each rounded up, give 53 px; an ascender of 1900 and a descender of 500 units each
    rounded to the nearest pixel, as Android's whole-pixel font metrics are, give 47, and the core takes them. Other
    sizes are [unverified]. Without kerning, each of these two lines ends 2 px from the tablet's.
  - Drawn so, each box's ink starts and ends within 1 px of the tablet's, and with each pixel counted as ink
    at half its gray, 187 of the tablet's 3,090 ink pixels differ at 84 px and 290 to 607 of 1,761 to 3,326
    at 40 px, all at the letters' edges: at most 0.013 % of the page.
  - Sizes 8, 12 and 24 are not text box sizes: the Note app offers 36 to 86 px (above), so the rule is
    measured at 40 and 84 px, the sizes the fixtures hold.
- A text box keeps the bold, italic and alignment a plugin inserts it with: Device Link's `text`
  element, with `bold`, `italic` and `align` on the element itself, sent sn-plugin-lib's `TextBox`
  fields, and each box showed its style, kept it after the note closed and opened again (the same
  pixels, `magick compare -metric AE` 0), and read back the fields it was sent with `getElement`
  [measured, Manta, firmware 2559, Device Link and inkctl from `main` `48a1e2aa`, tablet shifts 31
  and 32, 2026-11-29, [#404](https://github.com/martonpaulo/ink-tools/issues/404)]:

  | Style | Field sent | Read back | On the page |
  | :--- | :--- | :--- | :--- |
  | Plain | none | `textBold` 0, `textItalics` 0, `textAlign` 0 | plain, left |
  | Bold | `textBold` 1 | `textBold` 1 | bold |
  | Italic | `textItalics` 1 | `textItalics` 1 | italic |
  | Bold italic | `textBold` 1, `textItalics` 1 | both 1 | bold and italic |
  | Center | `textAlign` 1 | `textAlign` 1 | centered in its box |
  | Right | `textAlign` 2 | `textAlign` 2 | against the box's right edge |

  `textAlign` is 0 left, 1 center, 2 right; each box was `type` 500 at `fontSize` 40. A font was
  not sent, so a font per box is [unverified]. A heading is no text style: the tablet's headings are
  titles of lassoed strokes (`setLassoTitle`), so a Markdown heading reaches the heading list only
  as a title, not as a text box's style.
- A text box titled in the same insert is a Heading the note lists: Device Link's `insertElements`
  with two text boxes sent with `heading` 1 and 2 (64 and 56 px, bold) on the open note drew the
  Heading 1 band and the Heading 2 hatch over them in 2172 ms, and the note's heading list showed
  both by their typed text, «Markdown heading 404» and «Second level», each on page 1 [measured,
  Manta, firmware 2559, Device Link from `main` `d058813d`, 2026-12-02,
  [#404](https://github.com/martonpaulo/ink-tools/issues/404)]. The list is the «Headings» tab of
  the toolbar's contents button (`toc`, beside «Keywords» and «Stars»); a toolbar may hide it, and
  Preferences › Toolbar › Main Toolbar adds it back.
- The lasso calls (`getLassoElements`, `getLassoRect`) need `plugin.permission.FILE:READ` declared
  and granted: without it they fail with code 1503, «File read permission has not been requested»,
  and the log shows `PluginSec DENY reason=sdcard_no_read` for the note's path [measured, 2026-11-16,
  Lingo 0.0.1 code 1, [#128](https://github.com/martonpaulo/ink-tools/issues/128)].
- A plugin that registers four lasso buttons gets four rows in the «⋯» list, each with its text
  name and no icon; the list ends after the last plugin row [measured, 2026-11-16, Lingo,
  [#128](https://github.com/martonpaulo/ink-tools/issues/128)].
- After a no-view lasso button inserts its text, the lasso is gone [measured, 2026-11-16, Lingo].
- The lasso stays through a plugin view that a lasso button opens: closed with ×, the view leaves
  the lasso box and its toolbar on the page [measured, Manta, 2026-12-14, Lasso Actions «Make
  Heading…», [#820](https://github.com/martonpaulo/ink-tools/issues/820)].
- A bold typed text box sized from the average character share (0.55 of the font size) wraps a
  short word: «notes» at 40 px in a 110 px box drew «not» and «es» on two lines; ink-core's
  `typedWidth` plus a font size each side holds it [measured, Manta, 2026-12-14,
  [#820](https://github.com/martonpaulo/ink-tools/issues/820)].
- Two plugins with native modules installed side by side: whether PluginHost gives each its own
  React host and class loader is not known [to test, [#142](https://github.com/martonpaulo/ink-tools/issues/142)]. Each plugin that ships
  the Java of `com.ink2pic.files` registers its modules under its own names (Lookup's
  `LookupFiles` and `LookupImage`), so no name is registered twice in one host either way.
- Every enabled plugin loads into one PluginHost process: after a host restart the log shows
  `getPackages packageName:<ReactPackage>` then `load pluginKey:<key>` for each plugin in turn
  (Lookup's `LookupFilesPackage`, Relay's `RelayPackage`, Retouch's `RetouchPackage`), with no
  `ClassNotFound`, `NoSuchMethod`, duplicate-class or `already registered` line [measured,
  2026-11-16, [#142](https://github.com/martonpaulo/ink-tools/issues/142)].
- Pen input in a plugin view: `sn-plugin-lib` 0.2.3 types every motion with `toolType` 0
  unknown, 1 finger or 2 EMR pen (`event/PluginEvent.ts`), and a plugin view is an ordinary React
  Native view, so its touch responder is taken to get the pen as a pointer [inference, to measure,
  [#226](https://github.com/martonpaulo/ink-tools/issues/226), [#134](https://github.com/martonpaulo/ink-tools/issues/134)]. Image Editing's editor draws Erase and Crop marks that way; the
  marks drawn on the page and lassoed with the picture stay as the fallback.
- A lasso button whose `editDataTypes` do not match the lasso stays in the «⋯» list, in gray, and
  does nothing; it is not hidden [measured, 2026-11-16, a lassoed text box]. A button for pictures
  alone (`[2]`) is gray for a lasso of a picture with ink over it (`trailNum 6, bitmapNum 1`), so
  every type the lasso holds must be listed [measured, Image Editing 0.1.0 beta 17, Manta,
  2026-11-27, [#522](https://github.com/martonpaulo/ink-tools/issues/522)]; that a button for every
  type (`[0, 1, 2, 3, 4, 5]`) is live for every lasso. A row is live exactly when its list holds
  every type the lasso holds; it needs no type the lasso lacks. Each lasso row registers the types
  of what its action works on, from sn-adapter's `lassoTypes`, and the rows read on the Manta:

  | Lasso (what the tablet counts) | `[0]` Lookup, Send Text | `[0, 3]` Headings | `[0, 2, 5]` Image Editing | every type: Merge, Send Selection |
  | :--- | :--- | :--- | :--- | :--- |
  | Strokes alone (`trailNum`) | live | live | live | live |
  | A sticker from «Insert Sticker» (`trailNum 4`: strokes) | live | live | live | live |
  | A picture alone (`bitmapNum 1`) | gray | gray | live | live |
  | A picture with ink over it (`trailNum 2, bitmapNum 1`) | gray | gray | live | live |
  | A text box | gray | live | gray | live |
  | A geometric shape (`polygonNum 1, geometryNum 1`) | gray | gray | live | live |

  So a row for `[2]` would be live for a picture alone only, and one for `[0, 2]` for strokes,
  stickers and pictures with or without ink. A row for `[0, 2, 5]` is live for strokes alone, so
  Image Editing shows what it needs there [measured, a test note with each kind, rows read from
  screen captures of the «⋯» list, Manta, firmware 2559, builds of `main` dc17dce8, 2026-12-10,
  [#756](https://github.com/martonpaulo/ink-tools/issues/756)].
- A plugin's declared permissions stay «Ask Every Time» until the plugin calls
  `requestPermission`: no dialog shows without that call, and every file call fails. Settings ›
  Apps › Plugins › the plugin › Permissions sets each one to Allow, Ask Every Time or Don't Allow
  [measured, Relay, [#163](https://github.com/martonpaulo/ink-tools/issues/163)]. An update
  by `inkctl plugin install` keeps the granted permissions [measured, Lookup beta 1 to beta 4].
- `requestPermission` answers inside the press that called it: after Always Allow › OK it gave
  `2` before the press ended, so the same press can read the permission again and go on
  [measured, Image Editing from `main` `314c5f4f`, Manta, firmware 2559, 2026-11-29,
  [#538](https://github.com/martonpaulo/ink-tools/issues/538)].
- A plugin's native server socket accepted LocalSend connections while `INTERNET` was still «Ask
  Every Time» [measured, Relay «Receive», 2026-11-16]: the `INTERNET` gate may cover only
  outgoing sockets.
- The Mac's LocalSend answers a tablet's multicast announce by `POST /api/localsend/v2/register`
  to the announcer on 53317, and sent no multicast answer while nothing served that port [measured,
  Relay 0.1.0 beta 3 «Send Page», 2026-11-16, [#98](https://github.com/martonpaulo/ink-tools/issues/98)]. Relay's send discovery now serves `/register`
  for its window.
- A send from the tablet to the Mac's saved LocalSend target made no offer on the Mac: with
  LocalSend listening on TCP 53317, the tablet's TCP check of that port answered closed while the
  macOS firewall was on, and «Send Text» showed «not reachable» [measured, Device Transfer 0.1.0
  beta 5 and 6, 2026-11-17, [#98](https://github.com/martonpaulo/ink-tools/issues/98)]. The firewall was not the only cause: with
  LocalSend permitted through it, beta 9 still showed «not reachable» [measured, 2026-11-25].
- LocalSend 1.18.2 requires a TLS client certificate on 53317: a client that presents none gets
  the TLS 1.3 alert 116 «certificate required» at its first read, and any valid self-signed one
  is accepted; its request names only its own certificate as an authority [measured, `openssl
  s_client` to the Mac's LocalSend 1.18.2, 2026-11-25, [#98](https://github.com/martonpaulo/ink-tools/issues/98)]. Its source makes the
  certificate optional only while web share is on, and trusts a `register` only when the claimed
  `fingerprint` is the client certificate's SHA-256 (`packages/core/src/http/server/`). A LocalSend
  client presents its own identity's certificate; Device Link presents the `Identity.java`
  certificate it receives with, so its fingerprint matches [measured on the Mac: `PinnedClient`
  got 200 from `register` with it and an `IOException` without it; the tablet's send is
  unverified until the next device round].
- The first write of a file that does not exist yet in shared storage left it empty while the call
  reported success; the next write over that file worked [measured, Lookup settings,
  [#162](https://github.com/martonpaulo/ink-tools/issues/162)]. Creating the file empty, closing
  it, then opening it again to write gives the full content on the first save: Word Lookup 0.2.0
  beta 10 wrote all 259 bytes of a new `MyStyle/Lookup/settings.json`, and the switch set before
  a PluginHost restart was the one read after it [measured, Manta, 2026-11-16,
  [#162](https://github.com/martonpaulo/ink-tools/issues/162)].
- A plugin that declares only `FILE:READ` reads a file it did not write under
  `/storage/emulated/0/.data/plugin/`, and its delete throws `SecurityException: Plugin [...] has no
  DELETE permission` [measured, Account Sync 0.1.0 beta 7, [#116](https://github.com/martonpaulo/ink-tools/issues/116)]. So a one-shot drop file there, which `adb shell`
  writes and the plugin takes and deletes, needs `plugin.permission.FILE:DELETE` granted: with it,
  Account Sync 0.1.0 beta 10 moved both sign-in secrets in and left the folder empty [measured,
  2026-11-17, [#116](https://github.com/martonpaulo/ink-tools/issues/116)].
- `/storage/emulated/0/<Plugin>/` is outside the whitelist: `mkdirs` is denied
  (`sdcard_not_in_whitelist`), and `File.delete` throws a `SecurityException` that the host
  suppresses in a native thread, so the JS call never settles [measured, Relay,
  [#164](https://github.com/martonpaulo/ink-tools/issues/164)].
- `lassoElements(rect)` selected the text boxes inside the rect but not a picture that crossed its
  bottom edge [measured]; that an element must lie wholly inside is [inference].
- A pen stroke drawn over a picture joins the picture's lasso: a closed rectangle stroke inside a
  200 x 200 picture, lassoed by the picture's rect, gave `getLassoElementTypeCounts`
  `{"trailNum":1,"bitmapNum":1}`, and the «⋯» list kept Image Editing's rows next to the stroke
  rows [measured, Manta, 2026-11-17, [#132](https://github.com/martonpaulo/ink-tools/issues/132)].
  Image Editing's Crop and Erase rely on two facts not yet measured, each logged on its press: a lassoed
  stroke's points read in page pixels, as a page read's do (points off the page are taken as EMR),
  and each lassoed stroke has its `numInPage` [unverified, [#132](https://github.com/martonpaulo/ink-tools/issues/132), [#134](https://github.com/martonpaulo/ink-tools/issues/134)].
- `batchUpdatePageElements(nums, [], page, null)` with an empty insert list answers
  `106 Invalid API parameters` within 3 to 10 ms, whatever the numbers (one stroke or six, with no
  lasso active), and deletes nothing; the same numbers with one new stroke in the list delete and
  insert, and `deletePageElements(nums, page, null)` deletes them alone (130 ms for five strokes
  over a picture, the picture kept) [measured, Manta, firmware 2559, 2026-11-29,
  [#556](https://github.com/martonpaulo/ink-tools/issues/556)]. So Crop's and Erase's pen guide is
  deleted with `deletePageElements`, and sn-adapter's `batchUpdatePageElements` refuses an empty
  insert list before the host sees it.
- `lassoElements(rect)` with an inserted picture's rect also selects the handwriting strokes under
  the picture, and a delete of that selection removes them [measured, pen round, 2026-11-16,
  Lookup 0.2.0 beta 4, [#168](https://github.com/martonpaulo/ink-tools/issues/168)].
- A stroke a plugin inserted with `insertPageElements` is not removed by `deleteLassoElements`:
  after `lassoElements(rect)` around it alone, the delete answered true, a new lasso still held the
  stroke, and `getLastElement` still named it by its number, saved first or not. A
  `deletePageElements` of that number removed it, and a later `insertGeometry` left the geometry
  alone, in the file too, after the note was closed and opened again. So a replayed stroke goes by
  its number in Smart Shapes. Whether the real pen's stroke behaves the same waits for a pen check
  [measured, Manta, 2026-11-27, [#477](https://github.com/martonpaulo/ink-tools/issues/477)].
- Reading a page's elements one by one for their rects costs about 8 to 11 ms per element (3
  elements in 24 ms, 5 in 54 ms); a test page of 69 to 90 elements ran past a 300 ms budget every
  time [measured, 2026-11-16, Lookup 0.2.0 beta 4,
  [#152](https://github.com/martonpaulo/ink-tools/issues/152)].
- Reading every element of a 540-stroke page at once (two bridge calls per stroke, all in flight)
  crashed the Note app with SIGSEGV in 2 of 2 runs, while the same page read one element after the
  other took under 3 s and did not crash [measured, 2026-11-17, Lookup 0.2.0 beta 21, firmware
  `Chauvet.E103.2610191001.2559`, [#221](https://github.com/martonpaulo/ink-tools/issues/221)].
  sn-adapter keeps at most `OCCUPIED_READS_IN_FLIGHT` (4) reads in flight [unverified on the device].
- `recognizeElements` on one lassoed handwritten word took 2.6 s in Lookup 0.2.0 beta 4 [measured,
  pen round, 2026-11-16, [#19](https://github.com/martonpaulo/ink-tools/issues/19)]; 963 to 999 ms
  on the Manta's «apple» fixture in Word Lookup 0.2.0 beta 27 [measured, 2026-11-25].
- One character per grid cell, written as synthetic ink by `inkctl ink write` at about 70 % of the
  cell's height and read with Lasso Actions' «Convert to Text» (`recognizeElements`), language
  `es_ES` [measured, Manta, firmware `Chauvet.E103.2610191001.2559`, device round 8, 2026-11-26,
  [#378](https://github.com/martonpaulo/ink-tools/issues/378)]:

  | Cell | Digits 1 to 9 right | Letters A to Z right, case folded | Total |
  | :--- | :--- | :--- | :--- |
  | 7 mm (83 px) | 8 of 9 | 20 of 26 | 28 of 35 |
  | 10 mm (119 px) | 6 of 9 | 18 of 26 | 24 of 35 |
  | 15 mm (178 px) | 5 of 9 | 13 of 26 | 18 of 35 |

  Capitals come back lower case; I, L, Q, G, Y and X were misread, and O, V and some 8 gave no
  text. At 15 mm some cells gave no text box near the cell, which may be the round's matching by
  position. Through the screen (lasso, menu, conversion) a cell took 10.3 to 11 s, not the call's
  own time. The strokes are one machine font, so the rates say little about handwriting.
- The owner's handwriting, one character per 12.7 mm (149 px) cell of a 9 by 9 grid page, read
  with `recognizeElements` from a plugin with no screen, once per cell and once per row, language
  `es_ES` [measured, Manta, firmware `Chauvet.E103.2610191001.2559`, device round R13,
  2026-11-26, [#378](https://github.com/martonpaulo/ink-tools/issues/378)]:

  | Characters | Per cell, exact | Per cell, case folded | Wrong | No text | One call per row |
  | :--- | :--- | :--- | :--- | :--- | :--- |
  | Digits 1 to 9, the 5 erased | 7 of 8 | 7 of 8 | 0 | 1 (8) | 8 of 8 |
  | Capitals A to Z | 18 of 26 | 20 of 26 | 2 (A as «^», S as «5») | 4 (O, U, V, X) | 26 of 26 |

  A row read in one call gave every character, with its spaces only partly kept: «1 2 3 46789»,
  «S T U VW X Y Z». A cell alone took 252 to 560 ms, about 250 ms when it gave no text; a row of
  8 to 9 cells took 797 to 1171 ms. So read a row in one call, and a single cell only to place a
  row's characters; a cell that gives no text is unread, never wrong.
- Read alone, a cell of a 12 x 12 Kakuro page (118 px cells, synthetic ink) gave «◦» for an 8 of
  two stacked loops and «/» for a 1 with a flag, both well inside their cells, while the same
  shapes read as 8 and 1 in other cells of the page [measured, Puzzles from `main` `25ff3afd`,
  Manta, tablet row 160, 2026-11-28, [#584](https://github.com/martonpaulo/ink-tools/issues/584)];
  puzzle-core's `normalizeRead` folds both.
- A two-digit number written in one 16 x 16 sudoku cell (synthetic ink, `inkctl ink write`) read
  as one letter: «11» as «M» twice in 12 mm cells, «14» as «H» in a 9 mm cell, while 8 of 10 other
  two-digit values read right [measured, Puzzles s28 page 2, Manta, 2026-11-29,
  [#634](https://github.com/martonpaulo/ink-tools/issues/634)]; `normalizeRead` folds the whole
  read «M» to 11 and «H» to 14 for the number alphabet only.
- A smaller synthetic «11» (`--size 38`) in a 9 mm 16 x 16 cell gave no text at all, whole
  [measured, Puzzles s28 page 3, `314c5f4f`, Manta, 2026-11-29,
  [#635](https://github.com/martonpaulo/ink-tools/issues/635)]; a number cell that gives no text
  is read again one stroke group at a time, cut at the widest horizontal gap.
- PluginHost's JS runs plain text work far slower than a Mac: picture-search's text scorers took
  about 120 ms per pass over 12 results, and its first ranking in a fresh JS instance (after an
  install) took 1057 ms for 18 results, against 87 ms later on the same instance [measured,
  2026-11-25, Word Lookup 0.2.0 beta 26 and 27, firmware `Chauvet.E103.2610191001.2559`,
  [#19](https://github.com/martonpaulo/ink-tools/issues/19)]. Score once and reuse it.
  Most of that cost was building patterns and parsing a data file, not the scoring: under the
  Hermes VM React Native 0.79.2 ships (`sdks/hermesc/osx-bin/hermes`), each `new RegExp` with
  `\p{L}` and the `iu` flags took 2 to 9 ms to build, and 11 were built per `readIntent` call. Build
  a pattern once at module load, and parse only the part of a bundled index a call needs. With both
  in beta 30 the first ranking took 192 ms for those 18 results, and 60 ms for 17 [measured,
  2026-11-25, Word Lookup 0.2.0 beta 30, [#19](https://github.com/martonpaulo/ink-tools/issues/19)].
- The built-in Sticker plugin pastes a sticker as strokes and leaves it selected in a «pasted»
  state. `getLassoRect` then answers the selection's local rect (`{-40, 0, 140, 181}` for a sticker
  shown near (870, 1190); `{0, 0, 214, 180}`, with no negative side, for one at the Manta's page
  center), and Back leaves the note and drops the pasted sticker [measured,
  [#165](https://github.com/martonpaulo/ink-tools/issues/165)].
- A finger drag (`adb shell input swipe`) on a lassoed selection does not move it [measured].
  Paste needs the pen too: after the lasso toolbar's Cut, the lasso tool's menu shows only «Clear
  clipboard», and a finger or `input stylus` tap or long press in lasso mode pastes nothing. So
  moving or resizing a selection on the tablet stays a pen step; the toolbar's Edit Text Box opens
  with `inkctl click`, and `input text` types into it [measured, 2026-11-27, Manta,
  [#264](https://github.com/martonpaulo/ink-tools/issues/264)].
- With the real pen, the tablet's own lasso moves and resizes what a plugin inserted: a rectangle
  (`GEO_polygon`), an ellipse, a picture and a text box titled in the same insert, all through Device
  Link's `insertElements`, and Smart Pen's 3 x 4 table, one `GEO_polygon`
  [observed, owner's pen, Manta, 2026-12-31,
  [#871](https://github.com/martonpaulo/ink-tools/issues/871),
  [#851](https://github.com/martonpaulo/ink-tools/issues/851),
  [#876](https://github.com/martonpaulo/ink-tools/issues/876)]. A word of an inserted text box with no
  title was changed by hand on the tablet the same day. A pull of a corner scales both sides alike:
  the rectangle 400 x 200 became 495 x 247, the ellipse 400 x 240 became 463 x 278, the picture
  400 x 260 became 421 x 274, the text box 500 x 76 became 618 x 93 and the table grew by 1.08. A
  shape's line gets thicker by the same factor (width 400 to 494), and a text box's font grows with
  it (56 to 69.5 px), its Heading band too [measured in the note's file]. Whether the lasso offers to
  turn a shape is [unverified].
- One pass of the pen eraser over an inserted picture and an inserted rectangle cut a gap in the
  rectangle and left the picture whole [observed, owner's pen, Manta, 2026-12-31,
  [#911](https://github.com/martonpaulo/ink-tools/issues/911)]. The cut leaves the marks that
  [the note format research](research/2026-11-note-format.md) lists; the picture's record is unchanged.
- The tablet's Undo and what a plugin did [measured, Manta, firmware 2605, 2027-01-01,
  [#849](https://github.com/martonpaulo/ink-tools/issues/849)]; the results by action are in
  [`undo.md`](undo.md):
  - The Undo button is black when there is a step and gray when there is none. A toolbar may hide it.
  - Lookup's inserts, Smart Pen's table and Lasso Actions' Headings leave steps. A picture placed by
    Import & Export and every edit of its helper leave none.
  - An insert made while a word is lassoed, then one Undo: the insert goes, and the lassoed word is no
    longer drawn. Its strokes stay in the file, and the page stays without them after it is closed and
    opened. A lasso around the place draws them again, for good. Seen with injected ink and with real
    pen ink ([#1015](https://github.com/martonpaulo/ink-tools/issues/1015)).
  - Send Page, with its save, keeps the steps: a tap after it brought a deleted word back
    ([#296](https://github.com/martonpaulo/ink-tools/issues/296)).
- The Stars tab of the contents button has one row for each page with a five-star mark, not one for each
  mark: a page with three marks and a page with one gave «Total 2 pages» [measured, Manta, 2026-12-31,
  [#349](https://github.com/martonpaulo/ink-tools/issues/349)]. A mark is a `fiveStarsSignal` record and
  one `FIVESTAR` value of its page block (its five points in screen units, then `1`).
- The Back key does not close a plugin's full view (Lookup and Relay Settings, Relay «Receive»):
  the view stays until the plugin calls `closePluginView` or the host restarts [measured,
  2026-11-16]. A plugin's own Settings view, a host window, stays over Settings after
  `am force-stop com.ratta.settings`; Back closed it there. Image Editing's Settings view opened
  from its permission path did not close on Back, and Home, then opening a note, left it
  [measured, 2026-11-17, [#204](https://github.com/martonpaulo/ink-tools/issues/204)]; with its «Close» button (Image Editing beta 8) it
  closes back to Settings [measured, 2026-11-17, [#224](https://github.com/martonpaulo/ink-tools/issues/224)].
- React Native's `hardwareBackPress`, and so `BackHandler`, never reaches a plugin view: PluginHost
  1.00.2610150 (the Manta's) shows every plugin's root view in one `PluginContainer`, a
  `FrameLayout` added with `WindowManager.addView` as a `TYPE_PHONE` overlay (type 2002, flags
  `0x520`, focusable), never in an Activity. React Native emits the event only from
  `ReactInstanceManager.onBackPressed` or `ReactHostImpl.onBackPressed`, which only `ReactActivity`
  and `ReactFragment` call, and no PluginHost class overrides `dispatchKeyEvent`, sets a key
  listener or calls `onBackPressed` [device data, PluginHost, 2026-11-25; measured: no
  `ReactNativeJS` line on Back, 2026-11-17 and 2026-11-25,
  [#204](https://github.com/martonpaulo/ink-tools/issues/204)]. A full view's way out is its own
  visible «Close». The window is focusable and a window hands a key to its focused view, so Image
  Editing 0.1.0 beta 15 makes its React root view focusable, focuses it on each show and turns Back
  into `hardwareBackPress` ([#226](https://github.com/martonpaulo/ink-tools/issues/226)); that code is now sn-adapter's
  `BackKeyModule`, which every plugin with a full view registers under its own name and arms
  once per root view with ui-kit's `useArmOnRoot`
  ([#300](https://github.com/martonpaulo/ink-tools/issues/300)). With it, `input keyevent 4` closes
  only the view, and the note under it stays the resumed activity, on Account Sync's, Lasso
  Actions', Smart Pen's and Device Link's Settings, Device Link's «Receive» and Image Editing's
  editor [measured, Manta, 2026-11-26 and 2026-11-27, log `INKTOOLS ImageEditingBack: back key:
  listening`, then `back key`].
- A plugin view is a window, never an activity: while Puzzles is open over a note the resumed
  activity stays `NoteInsidePagesActivity`, and PluginHost adds a full-screen `TYPE_PHONE`,
  translucent window that takes the focus (`addWindow … com.ratta.supernote.pluginhost`); × removes
  it, while a view hidden after an action (`onVisibilityChange visibility:8`) keeps its window.
  An app's `APPLICATION_OVERLAY` window, such as Handwriting Language's button, stays above it in
  the z-order and takes the presses over it, so that app removes its button while PluginHost's
  window is listed and no keyboard is open [measured, Manta, 2026-11-28, `dumpsys window`, the
  app's watcher logged `plugin=true` 0.16 s after the open and `plugin=false` about 1.4 s after ×,
  [#557](https://github.com/martonpaulo/ink-tools/issues/557)].
- Android's text Cut/Copy/Paste bar never shows in a plugin view: a long press selects text but no
  bar appears, so a plugin field cannot paste [measured, Manta, firmware 2559, 2026-12-09,
  [#681](https://github.com/martonpaulo/ink-tools/issues/681)].
- A plugin view without that module does not keep Back: on Device Link 0.2.0 beta 1, Back on
  «Receive» closed the view and the note under it, which left the task stack [measured, Manta,
  device round 9, 2026-11-26, [#300](https://github.com/martonpaulo/ink-tools/issues/300)].
- A plugin's native thread outlives its view: the LocalSend receiver kept no socket only because
  the view's × called its stop; with the view closed, native promises still resolve in the
  plugin's JavaScript, while a JS timer does not fire [measured, Manta, device round 9,
  2026-11-26, [#289](https://github.com/martonpaulo/ink-tools/issues/289),
  [#249](https://github.com/martonpaulo/ink-tools/issues/249)]. `isBackground` in the plugin list
  stays 0 for Device Link.
- Device Link's LocalSend receiver goes on taking items with its view closed [measured, Manta,
  firmware 2559, Device Link 0.2.0 beta 1, 2026-11-27, tablet queue rows 45 and 47,
  [#289](https://github.com/martonpaulo/ink-tools/issues/289)]:
  - «Receive», then the view closed with × or with Back: a picture and a text the Mac sends within
    the window both land in the open note. A second Receive tap shows the running receive with Stop.
  - «Receive in the background» on, the view never opened: the receiver starts with the plugin, and
    a text or a picture sent to an open note lands with its toast. After an update over itself it
    listens again with no tap; the Wi-Fi radio off for 10 s and on leaves its port open and the
    switch on. Stop in the Receive view ends it, and Settings then reads off.
  - With no note open, a text was lost and the receive hung: every later send got the receiver's
    500 (no JavaScript answer in `RelayModule.DECIDE_MS`) and Stop did nothing, until PluginHost
    restarted. No «no note open» line was logged, so the page-size read is the likely call that
    never answered (an inference). Device Link now gives a page read `PAGE_READ_MS` (4.5 s, on the
    native tick) and keeps the item for the next open note; its device check is tablet queue row 58.
  - After 10 minutes with the screen off (Wi-Fi on, the cable in, the tablet asleep), the
    background receiver still answered `/api/localsend/v2/info` and took a text in 2 s. With the
    screen off no note counts as open, so the text waited (`receive: no note open: the item
    waits`) and went in at the next «Receive» tap once the note showed again [measured, Manta,
    firmware 2559, Device Link built from `main` d27fb306, 2026-12-02,
    [#289](https://github.com/martonpaulo/ink-tools/issues/289)].
  - Not measured: an iPhone send, and the battery cost over one hour (the cable charges the tablet).
- A plugin's detail page in Settings › Apps › Plugins has a «Settings» row only when the plugin has
  a config button: on Probe's page, which has none, «Uninstall» sits where Account Sync's page has
  «Settings» (y about 920), and a blind tap there opened the uninstall dialog [measured, 2026-11-17,
  [#214](https://github.com/martonpaulo/ink-tools/issues/214)]. Read `plugin_detail_title` before any tap on that page.
- PluginHost exports only its launcher `StubActivity`, a `com.ratta.supernote.plugin.action.DEBUG`
  receiver and a messenger service; no intent opens one plugin's view [measured, `dumpsys
  package`, [#139](https://github.com/martonpaulo/ink-tools/issues/139)].
- A plugin opens a web link with React Native's `Linking.openURL`: it sends a `VIEW` intent, and
  Android shows its «Open with» chooser (Browser, EinkBro). With Browser picked «Just once», GitHub
  asked for a sign-in, as the tablet's browser had no GitHub session [measured, Manta, Lasso Actions
  built from `main` 6622eab, `dumpsys activity`, 2026-12-05,
  [#659](https://github.com/martonpaulo/ink-tools/issues/659)].
- So a plugin's own action runs by a file, not an intent: inkctl writes `action.json` in a folder
  the plugin reads, and the plugin reads it on a timer in PluginHost
  (`packages/sn-adapter/src/official/actions.ts`, `inkctl plugin action`); a plugin with no action
  yet is pressed with `inkctl click` on its named element
  ([#283](https://github.com/martonpaulo/ink-tools/issues/283)).
- A request left in `action.json` outlives PluginHost: when the host stopped 0.08 s after the
  request arrived, the plugin read the file after the restart and ran it. So an action can run after
  its sender gave up, and an edit carries an id that makes it run once [measured, Manta, firmware
  2605, 2026-12-16, Import & Export 0.2.0 beta 4,
  [#888](https://github.com/martonpaulo/ink-tools/issues/888)].
- PluginHost stopped 0.19 s and 0.34 s after a text insert was requested left the text box in the
  note in 2 of 2 tries, while the plugin's record of the edit still said `started`: that state does
  not mean the note is unchanged. Sent by Ink Pages with the cable cut between the request and the
  answer, an insert gave one text box, with Undo, after the cable came back [measured, Manta,
  firmware 2605, 2026-12-16, Import & Export 0.2.0 beta 4,
  [#888](https://github.com/martonpaulo/ink-tools/issues/888)].
- Stopping PluginHost (`am force-stop`) can turn off Ink Tools Helper's foreground service. Once
  Helper has changed a plugin (`enable`), its process is ended with the host's and Android does not
  start the service again, while `enabled_accessibility_services` still lists it: `dumpsys
  accessibility` names it under «Crashed services», and the app in front is no longer told. Taking
  it out of that list, waiting 1 s and putting it back started it [measured, Manta, firmware 2605,
  2026-12-16, Helper 0.1.0 beta 9, [#888](https://github.com/martonpaulo/ink-tools/issues/888)].
- A plugin's JS timer (`setInterval`) does not fire while PluginHost shows none of that plugin's
  views: with no view open, `inkctl plugin action` got no answer in 100 s, also after a host
  restart, and with Account Sync's Settings open the same request answered in 8 to 11 s. A native
  event does reach the JavaScript with no view: the provider observer started a sync pass from the
  home screen [measured, Manta, device round 5, 2026-11-26,
  [#283](https://github.com/martonpaulo/ink-tools/issues/283), [#296](https://github.com/martonpaulo/ink-tools/issues/296)].
  So the plugins' timers tick from a native `Handler` (sn-adapter `TickModule`), which counts
  uptime and so waits while the tablet sleeps [inference; device check on
  [#283](https://github.com/martonpaulo/ink-tools/issues/283)].
- InkHub's Upload Item form on the tablet, category Plugins: subcategory (Writing, Drawing,
  Reading, Utility, Game, Other), license, the package, up to 6 thumbnails in a 3:4 slot, picked
  from the tablet's own folders (Document, EXPORT, MyStyle, Note, SCREENSHOT, INBOX). It states no
  pixel size or file type [measured, 2026-11-15, [#100](https://github.com/martonpaulo/ink-tools/issues/100)].
- The Upload Item form does not scroll from `adb shell input swipe` or `input motionevent`; taps
  work [measured, 2026-11-15].
- `recognizeElements` has no language parameter [official signature]; it uses the device
  handwriting language, which the Note app reads freshly on each recognition call, so a change
  applies on the next call with no note reopen [source, firmware `Chauvet.E103.2610191001.2559`,
  [#151](https://github.com/martonpaulo/ink-tools/issues/151)]. The SDK has no call that
  reads or writes that language; `registerLangListener` reports the system UI language only
  [official, [#146](https://github.com/martonpaulo/ink-tools/issues/146)].
- Content providers: calendar and To-Do answer query, insert and delete from a plugin; the
  Knowledge (Digest) provider rejects the guessed URIs and refuses delete [measured, [#42](https://github.com/martonpaulo/ink-tools/issues/42), [#59](https://github.com/martonpaulo/ink-tools/issues/59)].
- The Digest is the Room table `knowledge` of `content://com.ratta.supernote.knowledge.provider`:
  PluginHost may insert (`knowledge/insert`), query and update; `isTrustedCaller` lists five Ratta
  packages, not PluginHost, and guards every delete, tags, restores and the sync state, so a delete
  is refused before its URI is read. `source_type` 4 («self add») shows as «custom source», with no
  note or document. An entry holds text only: `content` of 1 to 15,000 characters, `comment_str`
  up to 2,000, a collection, `metadata` JSON and an optional `.mark` file; there is no image column
  [source, device data, 2026-11-17, [#42](https://github.com/martonpaulo/ink-tools/issues/42)]. An insert from a plugin is
  [unverified: not yet run on the tablet].
- A deleted Digest entry stays as a `knowledge` row with `state = 1`, and the plugin-facing calls
  by identifier skip it: `knowledge/count/by_unique_identifier/<id>` counts and
  `knowledge/update/by_unique_identifier` updates only rows with `state != 1`, while
  `knowledge/insert` checks no identifier. So a count of 0 for an entry the person deleted makes
  Account Sync insert a new, visible entry, never update the hidden one. Only the
  `…_include_deleted` URIs see deleted rows [source, SupernoteKnowledge 1.00.153, Manta firmware
  3.31.45, 2026-12-14, [#763](https://github.com/martonpaulo/ink-tools/issues/763)].
- The To-Do app lists only `tasks_table` rows with `deleted = 0`: 278 rows inserted with `deleted`,
  `sort`, `taskId` and their siblings NULL were in its lists' counts as 0, and the one row the native
  sync rewrote (`taskId` set, `deleted = 0`, `sort = 0`, `hasSync = 1`) was the only one shown
  [measured, Account Sync 0.1.0 beta 15, [#212](https://github.com/martonpaulo/ink-tools/issues/212)]. Account Sync now writes every column a native
  insert fills (the descriptor's `insertDefaults` and `insertNow`) and its own `taskId`. A list
  whose `taskListId` Account Sync made (`inktools…`) kept it after the native sync (`hasSync = 1`).
  A task with an empty `taskListId` is an unfiled task, the app's own Inbox [observed device behavior of
  `DataBaseTools.insert`; a pulled unfiled task is not yet seen on the tablet].
- After a pass of Account Sync 0.1.0 beta 15, the native To-Do cloud sync left 5 extra rows in a
  list Account Sync made: `hasSync = 1`, a `taskId` of its own, and the list, title and due time of
  a pulled row that kept its `inktools…` `taskId` [measured rows, Account Sync 0.1.0 beta 18; their
  origin inferred, [#212](https://github.com/martonpaulo/ink-tools/issues/212)]. The repair soft-deletes such a twin (`deleted = 1`), so
  it is never read as a tablet-only task.
- A task made from a lasso on a note page («New Task» in the lasso list) holds its page link in
  `links`: Base64 of one JSON object, such as
  `{"appName":"note","fileId":"F2026…","filePath":"/storage/emulated/0/Note/Tests/Picture 571 2026-12-02.note","page":1,"pageId":"P2026…"}`,
  where `page` counts from 1 (1 for the first page, 2 for the second), and `fileId` and `pageId` are
  the note's own ids. The row was written with `taskId` set and `hasSync = 1` at once; a task with
  no link has `links` NULL. Such a row set to `deleted = 1` was gone from the table 17 minutes later
  [measured, Manta, firmware 2559, 2026-12-02,
  [#680](https://github.com/martonpaulo/ink-tools/issues/680)].
- The native To-Do cloud sync uploads each row with `hasSync = 0`, and Supernote Cloud refuses a
  task whose `detail` is longer than 255 Unicode code points: it answers
  `{"success":false,"errorCode":"500"}`, and the tablet stops the whole sync and shows «To-Do Sync
  Failed». A detail of 255 «a» synced; 256, 500, 1,000 and 1,792 failed; 255 «ç» (510 UTF-8 bytes)
  and 128 «😀» (256 UTF-16 units) synced, so the limit counts code points, not bytes or UTF-16 units.
  Every failing sync of 2026-12-01 had a pulled Todoist task with a description of about 1.8 kB
  queued [measured, Manta, firmware 2559, 2026-12-09,
  [#676](https://github.com/martonpaulo/ink-tools/issues/676)]. So Account Sync writes a detail cut
  to the registry's `textMax` with a closing «…», never splitting a character, and keeps the
  service's whole text; a list title is held to the same limit [inference, not measured].
- A To-Do row in `tasks_table` or `task_group_table` is removed by `deleted = 1`, which hides it
  from the app's lists: Account Sync's old «Inbox» list, soft-deleted that way, left the app while
  its tasks moved to the unfiled Inbox [measured, Account Sync 0.1.0 beta 18, 2026-11-17,
  [#212](https://github.com/martonpaulo/ink-tools/issues/212)]. That the app itself deletes only this way is [inference, from the
  `deleted = 0` filter].
- The calendar's `data_info` delete removes no row, whether selected by `title = ?` [measured,
  Account Sync 0.1.0 beta 11, [#43](https://github.com/martonpaulo/ink-tools/issues/43)] or by the row id the insert returned: beta 21 left one active
  «Account Sync dry insert» row at each plugin host start [measured, 2026-11-17, [#213](https://github.com/martonpaulo/ink-tools/issues/213)]. So
  Account Sync's probe never inserts: its test write is an update selected by `id = -1`, which
  matches no row, and it runs only in a sync pass that needs a module that is on, never when the
  host loads Account Sync [[#43](https://github.com/martonpaulo/ink-tools/issues/43)]. Its Calendar writer updates and cancels a pulled event by its row id.
- The calendar provider never deletes a row: `CalendarContentProvider.delete` calls
  `DataBaseTools.delete`, whose body is `return 0;` [source, device data, `SupernoteCalendar.apk`,
  firmware `Chauvet.E103.2610191001.2559`, [#43](https://github.com/martonpaulo/ink-tools/issues/43)]. The app removes a synced event by
  `status = 'cancelled'` and a new `lastModifiedTime`; `adb shell content update` with that status
  on 7 test rows hid them from the Calendar app, and the rows stay in the table [measured,
  2026-11-17, [#43](https://github.com/martonpaulo/ink-tools/issues/43)]. Account Sync removes an event the same way.
- The Calendar app's month dots (`DataBaseTools.getDuringEvent`) and day list (`getTodayEvent`)
  read every `data_info` row with `status = 'confirmed' AND recurrence is null` in one loop inside
  one `try`, and for an `isAllDay` 1 row call `DateUtils.getLongDate(startDate)`, which is
  `startDate.split("-")` on a `yyyy-MM-dd` text [source, device data, `SupernoteCalendar.apk`,
  firmware `Chauvet.E103.2610191001.2559`, [#28](https://github.com/martonpaulo/ink-tools/issues/28)]. An all-day row with `startDate` NULL throws
  `NullPointerException` and the loop drops it and every later row: Account Sync 0.1.0 beta 23 and
  24 showed one event of 217, and filling `startDate` and `endDate` on the 29 all-day rows showed
  all of them [measured, 2026-11-17, [#28](https://github.com/martonpaulo/ink-tools/issues/28)]. These queries filter on no calendar and no
  `eventId` [source]. A native all-day row holds Google's `start.date` and exclusive `end.date` in
  `startDate` and `endDate` [source]. So an all-day row Account Sync writes carries both dates as
  `yyyy-MM-dd`, a timed row leaves them NULL, and the repair fills them on older rows by row id.
  Account Sync keeps `eventId` NULL and the link in `calendarId` (`inktools:` and both ids)
  [[#28](https://github.com/martonpaulo/ink-tools/issues/28)].
- The native Google sync (`GoogleSync.getAllEvents`) reads only `tag = 'event'` rows and uploads one
  with no `eventId` to Google [source, [#28](https://github.com/martonpaulo/ink-tools/issues/28)], so Account Sync's `tag=task` rows never reach
  Google.
- The Calendar app logs `getDuringEvent list size:N` and `GetTodayData: todayList size:N` each time
  it opens, which checks what it shows with no screen read; `am force-stop
  com.ratta.supernote.calendar`, then `am start -n com.ratta.supernote.calendar/.MainActivity`,
  restarts it [measured, 2026-11-17, [#28](https://github.com/martonpaulo/ink-tools/issues/28), [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- The calendar's `data_info` insert refuses a row without `tag`, then one without
  `lastModifiedTime` (`SQLiteConstraintException: NOT NULL constraint failed`, one column per
  refusal) [measured, Account Sync 0.1.0 beta 5 and 7, [#43](https://github.com/martonpaulo/ink-tools/issues/43)]. A native row fills `calendarId`, `tag`
  (`task`), `state` (0), `readOnly`, `isAllDay` (0), `title`, `startTime`, `endTime`,
  `lastModifiedTime` (epoch ms) and `status`, and holds null in every other column [measured, one
  row, 2026-11-17, [#43](https://github.com/martonpaulo/ink-tools/issues/43)]; the descriptor's `requiredOnInsert` lists the filled ones.
- A lassoed picture can be read and replaced in place [measured, 2026-11-16, Probe 0.0.1 code 5,
  firmware `Chauvet.E103.2610191001.2559`, [#130](https://github.com/martonpaulo/ink-tools/issues/130)]:
  - `getLassoElements` gives the picture element (type 200) with its `numInPage`, `layerNum` and
    `picture.rect` in page pixels. Its `picture.picturePath` names a file under
    `/storage/emulated/0/.data/plugin/` that the plugin cannot open (`exists` false, `copyFile`
    ENOENT), so the element gives no pixels.
  - `generateLassoPreview(path)` writes the lassoed area as an RGBA PNG to a whitelisted path, at
    page-pixel size with about 6 px of margin per side (a 400 x 300 picture gave 412 x 311). That is
    the pixel read: it shows everything inside the lasso, and the size is the picture's size on the
    page, not the source file's size.
  - Both writes put a new PNG at the same rect, on the screen at once: `modifyPageElements` with the
    lassoed element and a new `picture.picturePath`, and `batchUpdatePageElements([numInPage],
    [new picture element])`, which deletes and inserts in one call.
  - The host copies each inserted PNG into `.data/plugin/` under a new name, so the plugin's own file
    can be removed after the write. `pageNum` read 0 before the write and 1 after, on page 1 of 1.
- A picture read with `PluginFileAPI.getElement` cannot be moved by a modify [measured, Manta,
  2026-11-26, device round 13, [#312](https://github.com/martonpaulo/ink-tools/issues/312)]:
  - its `picturePath` is a new `.data/plugin/<milliseconds>.png` on every read, and no file exists
    there, so a modify that sends it back is refused, code 1211 «PNG file does not exist»;
  - its `pageNum` reads -1, -2 or 0 on successive reads of the same page-1 element, and a modify
    below 0 is refused, code 107, so a modify sets `pageNum` to the page index;
  - a modify with a PNG that exists and a moved rect is accepted on the open and on a closed note,
    but the page then draws the picture twice, at the old and the new rect, also after a reopen.
    So Device Link moves a picture as a new picture at the new rect, then deletes the old one.
- Each plugin read of a picture element makes the host write a copy of that picture, a
  `<milliseconds>.png` at the root of `.data/plugin/`, which the host never removes: 828 such files
  had piled up on the Manta from 2026-11-07. One `getLassoElements` over a lasso holding pictures
  made one new file, with the same MD5 as the picture on the page; an insert, and a lasso with no
  element read, made none [measured, Probe and Image Editing, Manta, tablet shift 29, 2026-11-29,
  [#641](https://github.com/martonpaulo/ink-tools/issues/641)]. No note refers to such a copy: the
  saved note holds its pictures' PNG data itself, no file of the `Note` folder names `data/plugin`,
  and a note still showed its picture after the copy its read made was deleted. A plugin lists that
  root with `FileUtils.listFiles` (117 ms for 850 files) and deletes a copy with
  `FileUtils.deleteFile` (5 ms) with `FILE:DELETE` on Allow; with «Ask Every Time» the delete showed
  no question and gave no answer in 20 s [measured, Probe, Manta, tablet shift 32, 2026-11-29,
  [#641](https://github.com/martonpaulo/ink-tools/issues/641)]. The copy is not the file the
  element's `picture.picturePath` names: Image Editing deleted the three paths its reads named,
  each delete answered true, and the three copies those reads made stayed, under other ms names
  [measured, Image Editing from `main` `3e4bd9a1`, Manta, tablet shift 33, 2026-11-29,
  [#641](https://github.com/martonpaulo/ink-tools/issues/641)]. So Image Editing keeps the start
  time of its first read that held a picture and, after its last read, lists the root once and
  removes the ms-named PNGs whose name's time is at or after it (less 1 s), only while
  `hasPermission` answers `FILE:DELETE` held (sn-adapter `official/hostCopies.ts`); every older
  file there stays. In the editor the last read of a tap is the one that shows the edited picture
  again, 0.4 s after the edit's own end in that round, so the drop runs after it and at close.
  Every other reader that can meet a picture (Send Selection and the editor of Device Link, Lookup,
  Picture Search, Headings, Smart Shapes) reads through sn-adapter's `getLassoElementsDropping` or
  `getElementDropping`, which remove the copies of that one read at once, by the same rule
  ([#1048](https://github.com/martonpaulo/ink-tools/issues/1048); the device check is not run yet,
  and Smart Pen does not declare FILE:DELETE, so there the removal does nothing).
- Lasso Actions' «Merge Into Picture» on an 8 mm ruled page [measured, Lasso Actions 0.2.0 beta 34
  from `main` `938afdf3`, Manta, firmware `Chauvet.E103.2610191001.2559`, 2026-12-14,
  [#712](https://github.com/martonpaulo/ink-tools/issues/712)]:
  - The lasso preview holds only the lassoed elements: the picture of a lasso over a word, a picture
    and a text box shows no ruled line, and the picture of 4 lassoed strokes of a 9-stroke word
    shows only those 4, though the other strokes lie inside its 180 x 180 px rect.
  - Only the lassoed elements go: after three merges of part of a page, a lasso over the whole page
    counted every element left outside the lassos (strokes, a text box) and one picture per merge.
  - The host's copy of the inserted picture is a 1-channel gray PNG, and the page draws the ruled
    lines across a picture and kept a stroke under the picture's rect visible. The padding hides
    nothing: see the next round.
  - The tablet's own Undo does not bring the originals back: pressed after a merge on page 2, it
    changed nothing on page 2 and opened page 1, and the picture stayed. It did not take back the
    strokes and text boxes the plugin had inserted on that page either.
  - A merge whose lasso holds a picture leaves one host copy (see the bullet above), as its
    `getLassoElements` reads the picture; «Undo Merge» removes it.
- «Merge Into Picture» and «Undo Merge» on a blank page [measured, Lasso Actions 0.2.0 beta 34
  from `main` `7bab0867`, Manta, the same firmware, 2026-12-14,
  [#712](https://github.com/martonpaulo/ink-tools/issues/712)]:
  - A lasso over 9 strokes, a text box, a polygon and a picture became one picture: a lasso again
    counted one picture, and the screen inside the lasso, before and after, differed in 0 pixels
    besides the lasso handles.
  - The lasso read gives each element `pageNum` -1, and the write refuses it, code 107 (the bullet
    above on `pageNum`): the first build's «Undo Merge» failed on it, and `7bab0867` sets the page.
  - «Undo Merge» then put back all 13 elements (9 strokes, 1 text box, 1 polygon, 1 geometry, 1
    picture), the screen differed in 0 pixels from the one before the merge, and the log said
    «host copies: removed 2 of 2»: `.data/plugin/` listed the same files as before the merge.
  - A lasso holding a heading shows the warning before the merge; its Cancel changed nothing: the
    lasso counts and `.data/plugin/` stayed the same.
  - A picture's white hides nothing under it: a merged «i», its picture grown to 180 x 180 px over
    the left 40 px of a black 200 px picture, left that strip black, and a plain white 100 px
    picture inserted over the black one's middle left it black too (0 pixels changed), though a
    lasso counted 3 pictures.
- A plugin can put ink and pictures on the open page and lasso them with no pen [measured,
  2026-11-16, a throwaway probe on sn-plugin-lib 0.2.3, [#148](https://github.com/martonpaulo/ink-tools/issues/148)]:
  - A stroke: `createElement(0)`, then for each point `stroke.points.add(i, {x, y})`,
    `stroke.pressures.add(i, 2000)` and `stroke.flagDraw.add(i, true)` in page pixels, then
    `insertPageElements([stroke], page, null)`. 151 points took 718 ms to add and 80 ms to insert;
    the zigzag showed as ink with `penType` 10 and `thickness` 400.
  - `createElement(0)` gives `stroke.penType` 0, and `insertPageElements` refuses such a stroke
    with code 302 «Invalid pen type» (logcat `readableMap2Stroke error penType:0`), whatever pen the
    note shows; setting `penType` before the insert is required [measured, 2026-11-25, Manta,
    [#249](https://github.com/martonpaulo/ink-tools/issues/249)].
  - A picture: `createElement(200)` with `picture.picturePath` a PNG under `MyStyle/` and
    `picture.rect`, then `insertPageElements`: 245 ms.
  - `lassoElements(rect)` around either one selects it in 184 to 299 ms: `getLassoElementTypeCounts`
    gives `{bitmapNum: 1}` or `{trailNum: 1}`, the lasso toolbar shows, and every «⋯» row,
    other plugins' rows included, can then be pressed with `inkctl click`.
  - `insertPageElements` on the open note needs `FILE:WRITE` granted: without it, code 1501.
  - `insertPageElements(elements, page, 0)` writes into any page of the open note, not only the
    shown one [measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
  - On 2026-11-17, `createElement(200)` in a plain plugin had no `picture` object (`Cannot set
    property 'picturePath' of undefined`), and `PluginNoteAPI.insertImage(path)` put the picture
    on the current page, placed by the host near the page center [measured, [#214](https://github.com/martonpaulo/ink-tools/issues/214)]. Why
    this differs from the probe of 2026-11-16 above is [unverified].
- `PluginFileAPI.insertNotePage` needs a template name from `PluginCommAPI.getNoteSystemTemplates()`
  (for example `style_white`): the name `getNotePageTemplate` returns (`style_white_a5x2`) fails with
  «802 Background template file does not exist!» [measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- `insertNotePage({notePath, page, template})` also takes the full path of a plugin-made 1920 x 2560
  grayscale PNG in `MyStyle/` as `template`: it inserts a page with that picture as its background
  (`{"result":true}`), and the page's style then reads `user_<file name>` as a
  template picked by hand. The bare name (`user_<file name>`, `<file name>` or `<file name>.png`)
  fails with 802. `createNote({template: <that path>, mode: 0, isPortrait: true})` takes the same
  path. With no note open, every file call answered 118 «The handwriting app is not open».
  A lasso over the whole page takes only the ink, never the background: after a lasso delete, a
  close and a reopen the background is intact. The background is stored in the note
  (`STYLE_user_<file name><md5>` in the footer), so it survives a sync and opens without the PNG
  [measured, Manta, firmware `Chauvet.E103.2610191001.2559`, device round 8, 2026-11-26,
  [#377](https://github.com/martonpaulo/ink-tools/issues/377)]. Whether the pen eraser leaves it
  intact is [unverified].
- In the note the tablet made that way (`custom-template-tablet.note`), the page's `PAGESTYLEMD5` is
  `<md5>_<number>`, where `<md5>` is the MD5 of the stored background, an 8-bit grayscale PNG of
  1920 x 2560, and the footer key is `STYLE_<PAGESTYLE><PAGESTYLEMD5>` [measured, 2027-01-01,
  [#340](https://github.com/martonpaulo/ink-tools/issues/340)]. What the number is (24184 there, for a
  PNG of 58718 bytes) is [unverified].
- `insertNotePage`'s `page` is the index, from 0, that the new page takes; the page there and
  every later one move down. Four inserts at `page` 0, 1, 2 and 3 into a one-page note put the
  four new pages first, in call order, and the note's own page last; so a page after the current
  one takes `getCurrentPageNum() + 1` (sn-adapter's `insertPageAfter`). A 2560 x 1920 background
  inserted into a portrait note shows upright but scaled to the page's width: 10 mm cells measure
  about 7.5 mm, with white bands above and below [measured, Manta, device round 11, 2026-11-26,
  [#379](https://github.com/martonpaulo/ink-tools/issues/379)].
- No call sets an existing page's background, so a page takes a new one only by an insert and a
  removal [measured, Manta, firmware 2559, 2026-12-02, Device Link's helper on the open note,
  [#662](https://github.com/martonpaulo/ink-tools/issues/662)]:
  - `removeNotePage` of the empty current page, then `insertNotePage` at its index: 35 ms and
    89 ms, the plugin's JavaScript kept running, the new page took the removed one's place with a
    new `PAGEID`, and the screen showed page 1.
  - On a one-page note `removeNotePage` answers success but keeps the page (the count read 0), so
    the insert at index 0 put the new page before it: two pages.
  - `insertNotePage` at the current index plus one, then `removeNotePage` of the current page: 61
    and 48 ms, the new page in the current page's place on a one-page note and in the middle of a
    three-page note alike, and the screen showed that page. This order is the one that works on
    every note.
- After a turn with the note's page bar (› or ‹), `getCurrentPageNum` read at the next press
  answers the page on screen, from 0: Puzzles turned from page 1 to page 2 logged `adding … after
  page 1` and put the new page after page 2, and turned back to page 1 said that page had no puzzle
  [measured, Puzzles 0.1.0 beta 1, Manta, 2026-11-27,
  [#542](https://github.com/martonpaulo/ink-tools/issues/542)]. A page read kept from before the
  turn is what went wrong there, not the call.
- A successful `insertNotePage` from a plugin's full view reloads the note and ends the plugin's
  JavaScript: the view closed, the code after the call never ran (its PNG stayed), and the next
  press of the plugin's button showed the last frame, «Loading…», with
  `Calling JS function after bridge has been destroyed` in the system log, until Close and a new
  press [measured, Manta, device round of 2026-11-27, [#386](https://github.com/martonpaulo/ink-tools/issues/386)].
  Puzzles closes its view before the insert and deletes its page files at the next game view.
- A call sent while the Note app still reloads the note after `insertNotePage` can kill the Note
  app: with the view closed, two inserts 0.6 s apart and an `insertText` 0.3 s after the second, the
  Note app logged the box (`insertText adaptTextBoxHeight`) while it loaded the new pages, then
  aborted 0.8 s later (`std::out_of_range` in the binder thread that took the call); the plugin's
  call met `DeadObjectException`, the two new pages stayed blank and the tablet fell back to the last
  app. The reload of that three-page note took 1.3 s from the second insert [measured, Manta,
  tablet row 141, 2026-11-28, [#593](https://github.com/martonpaulo/ink-tools/issues/593)]. So
  Device Link waits `PAGE_SETTLE_MS` after each insert and writes its text only after the last
  one, with the whole text saved beside the note first.
- `insertNotePage` on the open note drops the ink written on it since its last save: three notes
  inked page by page with an insert between pages kept no stroke at all, while inserting every page
  first, then writing, kept all of it [measured, Manta, device round 5, 2026-11-26,
  [#263](https://github.com/martonpaulo/ink-tools/issues/263)]. So Probe's `insertPage` saves the
  note first (`saveCurrentNote`) and inserts nothing when the save fails.
- A stroke `insertPageElements` puts on the open page is not in the note's file until the next save:
  the file kept its hash 3 s and 13 s after the answer, and the next edit, which saves first, wrote
  it; a text box was in the file at once. So Device Link's edit helper saves once more after its last
  write on the open note [measured, Manta, firmware 2559, 2026-12-15,
  [#880](https://github.com/martonpaulo/ink-tools/issues/880)].
- A plugin's `insertPageElements` on the open page writes and draws the page from the page data
  the plugin side holds, not from what the screen shows, so it undoes the person's own edits made
  since that data was read [measured, Manta, firmware `Chauvet.E103.2610191001.2559_release`,
  Lasso Actions 0.2.0 beta 33 and Probe 0.0.2 beta 14, 2026-11-27,
  [#524](https://github.com/martonpaulo/ink-tools/issues/524)]:
  - an element removed with the lasso toolbar's Delete comes back at the next insert, from Lasso
    Actions' «Insert Image», a button since removed ([#754](https://github.com/martonpaulo/ink-tools/issues/754)), or from Probe's `inkctl ink write` alone;
  - an export with `saveCurrentNote` first still holds the deleted element, so that save does not
    write a lasso Delete to the file;
  - closing the note saves the Delete, yet the next plugin insert after reopening brings the
    element back, and from then on it stays, also after a close and a reopen;
  - in the owner's round an erase and a paste the Note app had not placed came back the same way.
  The official docs ask for `saveCurrentNote` before a write on the open note, and it does lay a
  pasted piece on the page (Lasso Actions' paste above), so sn-adapter's four open-page writes
  (`insertPageElements`, `modifyPageElements`, `deletePageElements`, `batchUpdatePageElements`)
  save first and change nothing when the save fails (`official/openPage.ts`). With that save, a
  lasso Delete stays gone through an insert from each inserting plugin (Lasso Actions' «Insert
  Image», an Image Editing edit, Device Link's helper insert, a replayed Smart Pen shape), and
  also through a close, a reopen and a second insert [measured, Manta, firmware 2559, builds of
  `main` at `7d90d4db`, tablet queue row 38, 2026-11-27,
  [#524](https://github.com/martonpaulo/ink-tools/issues/524)]. In that run Probe's own `ink write`,
  which does not save first, did not bring the element back either, after the other plugins' saves
  in the same session; so the old page state the insert drew from is one no save has refreshed
  [inference]. An erase and an unplaced paste through the save are still [unverified].
- From which page state an insert without a save draws stays [inference]: the last state a save
  wrote to the plugin side's page data, which the note app's own edits since then do not update
  (the element a lasso Delete removed came back from it,
  [#524](https://github.com/martonpaulo/ink-tools/issues/524)). It cannot be measured yet: the
  plugin API reads the page only through `getElements`, which may answer from that same data, and
  no device round has compared it with the file after an erase made with no save
  [#536](https://github.com/martonpaulo/ink-tools/issues/536).
- The plugin API reports no state for a selection the note app has pasted and not placed:
  sn-plugin-lib 0.2.3's `PluginCommAPI`, `PluginNoteAPI`, `PluginFileAPI` and its `Element` model
  name no paste, clipboard or floating selection; `getLassoRect`, `getLassoElements` and
  `getLassoElementTypeCounts` answer for any lasso alike, and `Element.status` is documented only
  as «Stroke status», with no values [official types, read 2026-11-28,
  [#536](https://github.com/martonpaulo/ink-tools/issues/536)]. So no test can tell an insert on
  an unplaced paste apart; the save-first write is the one guard.
- Strokes Probe's `ink write` puts on a page, with no save after them, are lost when the hardware
  Back closes the note: a word written on a new note was gone after Back and a reopen, and the note
  app logged `onStop` and `onDestroy` with no `saveNoteData`. A Device Link helper insert, which
  saves first, survived the same Back and reopen. So a device round that writes with Probe saves
  or inserts through a saving plugin before it closes the note [measured, Manta, builds of `main`
  at `d433a20f`, 2026-11-27, [#536](https://github.com/martonpaulo/ink-tools/issues/536)].
- Right after a plugin's `PluginCommAPI.jumpToPage`, the next press of the plugins button is lost;
  a wait of about 4 s before it works, and 1.5 s was too short on a page with a picture [measured,
  Probe, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- The tablet holds and draws a lasso at least 180 px tall, centered on what it took: a received text
  box lassoed by a rect from y 432 to 523 was held from y 388 to 568, and a word from y 300 to 408
  from 289 to 469. So a short element placed PLACE_GAP under writing gets a lasso frame over that
  writing; ink-core's `lassoClearance` keeps the drawn frame clear [measured, Manta, firmware 2559,
  2026-12-02, [#684](https://github.com/martonpaulo/ink-tools/issues/684)].
- A Lasso Actions or Device Link insert leaves the inserted picture lassoed, but a plugin command
  run after it clears the lasso: `getLassoElementTypeCounts` then answers 904 [measured, Probe,
  2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)]. Lasso again by the element's rect before pressing a row.
- `setLassoTitle`'s two greys are named the other way round: style 2 (`lightGrey`) writes
  `TITLESTYLE` 1157254 and draws a mid gray band (157 of 255 in a screen capture), style 3
  (`darkGrey`) writes 1201000 and draws a light gray band (201); black writes 1000254, the hatch
  1000000 [measured, Lasso Actions 0.2.0 beta 34, Manta, 2026-12-29, [#1029](https://github.com/martonpaulo/ink-tools/issues/1029)].
- `setLassoTitle` clears the lasso once it makes the title: from a lasso row, a `resizeLassoRect`
  right after it answered `904 No lasso action has been performed` [measured, Lasso Actions 0.2.0
  beta 33, Manta, 2026-11-26, [#252](https://github.com/martonpaulo/ink-tools/issues/252)]. Headings lassoes the title's strokes again by their rect before it moves
  them; whether that lasso keeps the title is [unverified].
- In a warm Heading 2 press, the lasso again after `setLassoTitle` is the slowest step: 551 to
  684 ms over six presses on one page, against 255 to 384 ms for the title, 33 to 57 ms for the reads
  and 28 to 103 ms for the move, 949 to 1169 ms in all, and both host steps grew as the page gained
  headings [measured, Lasso Actions from `main` `48a1e2aa`, Manta, tablet shift 32, 2026-11-29,
  [#252](https://github.com/martonpaulo/ink-tools/issues/252)]. No wait of the plugin's own is in
  it: Headings sends `lassoElements` as soon as the title answers, sn-plugin-lib 0.2.3's
  `CommAPIModule.lassoElements` passes the rect straight to the host and answers on the host's
  callback, and the rect is the one already read, so the whole step is the host's. The step cannot
  be dropped: the title clears the lasso, and a move sent before the title was lost (above). Against
  184 to 299 ms for a `lassoElements` on a page with nothing else on it (above), that the host's
  lasso costs more with each title on the page, the stale ones of each move included, is
  [inference].
- `resizeLassoRect` keeps the lasso on the moved strokes, and `setLassoTitle` then makes them a
  title where they are; `getLassoRect` right after the move still answered the box before it
  [measured, Ink Tools Probe 0.0.2 beta 14 and Lasso Actions 0.2.0 beta 33, Manta, 2026-11-26,
  [#252](https://github.com/martonpaulo/ink-tools/issues/252)]. That held only with a second press between the move and the title: in one
  lasso row press, `resizeLassoRect` then `setLassoTitle` 15 to 46 ms later answered success and
  left the title at its old place, unmoved, on 6 of 7 presses [measured, Lasso Actions 0.2.0
  beta 33, Manta, 2026-11-26, [#252](https://github.com/martonpaulo/ink-tools/issues/252)]. Headings titles first, then lassoes and moves.
- Device Link's edit operations, `setHeading` among them, take `page` from 0 and `nums` from 1,
  while `inkctl note element` takes both from 1 [measured, tablet shift 33, 2026-11-29,
  [#404](https://github.com/martonpaulo/ink-tools/issues/404)]. A `setHeading` on a page that is
  not the one shown names both bases in its refusal.
- `setLassoTitle` from Device Link's `setHeading` (`lassoElements` of the elements' union rect,
  then the title) set a text box's title (873 ms) and removed it (221 ms). On the strokes of a
  word written by `inkctl ink write`, with a received picture placed over the word, it answered
  «The lasso selection is not a stroke, geometry, or plain text library data», and the lasso of
  one stroke's point rect answered «Invalid selection area» [measured, Device Link from `main`
  `3ff67e73`, Manta, tablet row 156, 2026-11-28, [#345](https://github.com/martonpaulo/ink-tools/issues/345)].
  So the title takes strokes, shapes and text but no picture in the lasso, and the strokes over
  the picture joined its selection, as a stroke drawn over a picture does (above); that a lasso
  of a stroke's points alone holds no whole element is [inference]. `setHeading` refuses a named
  picture and lassoes 24 px past the points; strokes with nothing under them are [unverified].
- A Heading's title block takes an element number on its page: after `setHeading` on element 1, a
  second `setHeading` on element 1 met the title block («not a stroke, geometry, or plain text»),
  and a picture that was element 7 became element 8 [measured, Device Link `ef31bc51`, Manta,
  tablet row 164, 2026-11-28, [#606](https://github.com/martonpaulo/ink-tools/issues/606)]. So
  `setHeading` answers `numsMoved`, and a request that names numbers on that page after it is
  refused: read the page again first. Where the block's number sits is [unverified].
- One `setHeading` names at most 64 elements (Device Link's `LIMITS.elements`); 64 strokes took
  2477 ms on a 506-stroke page, 6 strokes 1032 ms [measured, Manta, tablet row 166, 2026-11-28].
  A longer selection is one operation naming only the strokes at its edges, since the title is set
  on the lasso of their union rect, which selects every element wholly inside it; the refusal of 65
  numbers says so ([#607](https://github.com/martonpaulo/ink-tools/issues/607)). One operation
  naming strokes 1 and 100 of a 5 x 20 grid made one level 1 Heading of all 100 strokes, saved as
  one `TITLERECT` 92,293,1382,284, in 742 ms [measured, Manta, 2026-11-29]. Two operations make
  two Headings, and the first
  moves every later element number by one
  ([#606](https://github.com/martonpaulo/ink-tools/issues/606)).
- `resizeLassoRect` scales the whole lasso rect, with the space NOTE's lasso holds around its ink:
  a title sent to x 96 to 352 saved its `TITLERECT` at 101 to 347, and one stretched to 96 to 1824
  saved 121 to 1803, about 5 px a side at the old scale [measured, Lasso Actions 0.2.0 beta 33,
  Manta, 2026-11-26, [#252](https://github.com/martonpaulo/ink-tools/issues/252)]. Headings' «Full Width» puts the target
  box itself on the margins, so its edges stay clear of the toolbar bands and its ink lands inside
  by that space at the new scale ([#577](https://github.com/martonpaulo/ink-tools/issues/577)).
- A plugin's type 1 button (`registerButton(1, ...)`) shows in NOTE's toolbar «Plugins» menu, with
  Run Command, Snap and Send Page. Opening that menu clears a lasso: a lassoed drawing, then the
  menu and Image Editing's button, and `getLassoElements` answered `904 No lasso action has been
  performed. Cannot call the API!` [measured, Image Editing 0.1.0 beta 13, Manta, 2026-11-25,
  [#248](https://github.com/martonpaulo/ink-tools/issues/248)]. Whether a button pinned to the toolbar keeps a lasso is [unverified].
- A lasso «⋯» row (`registerButton(2, ...)`, any `editDataTypes`) keeps the lasso, unlike a sidebar
  button: from Ink Tools Probe's lasso row, `getLassoRect` answered the lassoed strokes' box in
  23 ms and `saveStickerByLasso` wrote a sticker file in 39 ms [measured, Ink Tools Probe
  0.0.2 beta 10, Manta, 2026-11-25, [#249](https://github.com/martonpaulo/ink-tools/issues/249)].
  The same `saveStickerByLasso`, run from Probe's action-file listener or its sidebar button,
  answered `904 No lasso action has been performed`: only a press
  of a lasso row saves a sticker, so a round makes its Collection pieces with the lasso row «Add to
  Collection» [measured, Ink Tools Probe from `main` `f807989`, Manta, 2026-11-26,
  [#249](https://github.com/martonpaulo/ink-tools/issues/249)].
- A plugin cannot group its buttons under one menu. A lasso button registered with `parentId`
  shows as its own top-level row; a sub-button stored by the host's own sub-button call (no
  `sn-plugin-lib` call reaches it) shows no row, and a press of its parent, in the «⋯» list or the
  toolbar Plugins panel, opens no menu and sends the parent's own press. A sidebar button with
  `expandMenuItem: 1` shows as a normal button in the Plugins panel [measured, Ink Tools Probe
  0.0.2 beta 15, Manta, firmware 3.31.45, PluginHost 1.00.2610150, 2026-12-14,
  [#667](https://github.com/martonpaulo/ink-tools/issues/667),
  [research note](research/2026-12-plugin-button-grouping.md)]. In the Note app's device data, no
  menu reads `expandMenuItem` or a button's sub-menu items [inference].
- `getLassoRect` pads the lassoed ink by about 70 px each side, so a word in the page's lowest
  100 px answers a rect past the page's bottom edge: ink at y 2472-2512 gave
  `{"top":2403,"bottom":2583}` on the 2560 px page [measured, Lasso Actions from `main` `bc1be921`,
  Manta, tablet row 139, 2026-11-28, [#589](https://github.com/martonpaulo/ink-tools/issues/589)].
  ink-core's `rectProblem` takes such a rect as on the page; only one that starts past it is not.
  On the same tablet and day as the first:
  - `lassoElements(rect)` selects strokes only: a text box inside the rect stayed out of the lasso
    and so out of the sticker. Whether a sticker keeps a text box or a picture lassoed by hand is
    [unverified].
  - `insertSticker` on another page pastes the piece at the page center, selected, in the
    «pasted» state. In that state `getLassoRect` answers 904 in the same sidebar press and the
    local rect `{0, 0, 180, 180}` from a lasso row; `resizeLasso` to a page rect then moves the
    piece exactly there (38 ms).
  - `insertSticker` answers before NOTE lassoes the pasted piece: NOTE logged the piece's lasso
    about 250 ms after the answer, and a `resizeLassoRect` sent 6 ms after it answered 904, with
    the plugin view closed [measured, Lasso Actions 0.2.0 beta 33, Manta, 2026-11-26,
    [#249](https://github.com/martonpaulo/ink-tools/issues/249)]. A paste that waited on
    `setTimeout` between two asks, after `closePluginView`, never asked again: no second call in
    5 minutes [measured, Lasso Actions 0.2.0 beta 33, Manta, 2026-11-26,
    [#249](https://github.com/martonpaulo/ink-tools/issues/249)]. Whether every timer stops while no view of the plugin shows is [unverified].
  - With two pieces, the move of the second piece, asked 27 ms after its `insertSticker`,
    answered success at once: the first piece was still lassoed, so the move took it, and NOTE then
    lassoed the second piece at the page center. The first piece was gone from the page and the
    union `lassoElements` answered false [measured, Lasso Actions 0.2.0 beta 33, Manta,
    2026-11-26, [#249](https://github.com/martonpaulo/ink-tools/issues/249)]. So Paste Collection reads `getLassoRect` before each
    `insertSticker` and asks it again at once until it answers another rect, then moves the
    piece. Whether `getLassoRect` answers the new piece's rect with the view closed, and so tells
    the new lasso from the old one, is [unverified].
  - Back while a pasted piece is still selected drops it from the page, and so does the next
    `insertSticker`: a piece moved with `resizeLassoRect` stays a pasted selection, whose
    `getLassoRect` still answers its local rect (`{0, 0, 180, 180}` for any piece of 180 by 180,
    so two pieces of the same size are not told apart by their rect). `saveCurrentNote` lays the
    piece on the page at its new place and ends the lasso: `getLassoRect` answers 904 at once,
    and two pieces pasted, moved and saved one after the other both stayed at their places. A
    `setLassoBoxState(2)` after the move also kept both, but `getLassoRect` still answered the
    local rect at once and the old piece's page rect a moment later; a `lassoElements` over the
    moved piece put one piece in twice. NOTE lassoed a pasted piece after 38 to 72 asks of
    `getLassoRect`, 230 to 620 ms after `insertSticker` answered [measured, Ink Tools Probe's
    `run-probe` action, Manta, 2026-11-27, [#249](https://github.com/martonpaulo/ink-tools/issues/249)].
  - `resizeLassoRect` sent before NOTE has readied a pasted piece answers success and moves
    nothing: in Lasso Actions' paste, just after `closePluginView`, the move went 7 ms after
    `getLassoRect` first answered the piece's local rect and about 300 ms before NOTE's selection
    was ready, and the save then laid both pieces at the page center. `getLassoRect` answers the
    same local rect before and after a move, so no call tells a move that took from one that did
    not [measured, Lasso Actions from `c1bf206`, Manta, 2026-11-27,
    [#249](https://github.com/martonpaulo/ink-tools/issues/249)].
  - From Probe's `run-probe` action, `saveStickerByLasso` after a `lassoElements` of inserted
    strokes answered true and wrote a 180 by 180 sticker [measured, Manta, 2026-11-27,
    [#249](https://github.com/martonpaulo/ink-tools/issues/249)].
  - A rect lasso takes every stroke inside the rect, ink already on the page included.
  - `FileUtils.listFiles` lists a file as `{type, path}`, and answers null again once the folder
    is empty.
- The floating selection `insertImage` leaves shows the lasso «⋯» rows, other plugins' included,
  but is no lasso for the plugin API: `getLassoRect` answers 904, and Image Editing's «Document»
  pressed on it logged `done` and left the placed picture unchanged. After one such press, Back
  and reopening the note, the page held no element: the received photo was gone [measured,
  Device Transfer 0.1.0 beta 7, 2026-11-17, [#196](https://github.com/martonpaulo/ink-tools/issues/196)]. Whether Back alone drops a floating
  `insertImage` picture is [unverified].
- A picture `insertImage` places is not on the page right away: `getElements` read 23 ms and about
  120 ms after the insert held 0 elements, and later the page held it as `type=200 rect=[498, 680,
  1421, 1880]`, a 923 x 1200 JPEG centered on the 1920 x 2560 page at its own size [measured,
  Device Transfer 0.1.0 beta 8, 2026-11-17, [#196](https://github.com/martonpaulo/ink-tools/issues/196)]. When it lands is [unverified]; Device
  Link reads again every 250 ms for up to 3 s.
- Permissions of a no-view button [measured, 2026-11-16, Retouch and a probe,
  [#170](https://github.com/martonpaulo/ink-tools/issues/170)]:
  - After a PluginHost start, the first press of a plugin's button mounts the plugin's root
    component (`Running "<pluginKey>"` in the log) even with `showType: 0`, so its effects run then.
  - A `requestPermission` made while no view shows does not show its dialog
    (`requestPermission isHaveButton:true`); the dialog shows over the note at that plugin's next
    button press, while that press's own calls fail.
  - «Allow This Time Only» is revoked when the next press starts (`revokePermission` in the log),
    so a no-view button works only once both file permissions are «Always Allow».
  - With `FILE:READ` declared but not granted, `getLassoElements`, `getCurrentFilePath` and
    `getCurrentPageNum` answered, and `getPageSize` failed with 1503 and `PluginSec DENY
    reason=sdcard_no_read` for the note's path.
  - With `FILE:READ` and `FILE:WRITE` granted, deleting a file the plugin wrote in `MyStyle/`
    fails: `SecurityException: Plugin [...] has no DELETE permission`. Deletes need
    `plugin.permission.FILE:DELETE`, which the SDK lists beside the other three.
  - `requestPermission` of a permission set to «Don't Allow» shows the host's own dialog «Unable to Delete Files» («Cancel», «Go to Settings») at every call and answers 0 on Cancel; `hasPermission` answers false for it and for «Ask Every Time», so a plugin cannot tell them apart [measured, Manta, Device Link, 2026-11-28, [#593](https://github.com/martonpaulo/ink-tools/issues/593)].
- `convertElement2Sticker` refuses a picture element with error 205, «Sticker conversion supports
  only normal strokes and geometries» [measured, Word Lookup, 2026-11-16, [#35](https://github.com/martonpaulo/ink-tools/issues/35)].
- Each plugin install restarts PluginHost, so every enabled plugin's load pass runs again: one
  Account Sync test row appeared per install, three in 8 minutes [measured, 2026-11-17,
  [#43](https://github.com/martonpaulo/ink-tools/issues/43)]. Every host start (a tablet restart, a plugin install, a host restart by itself) ran
  Account Sync's load pass: it ran a To-Do pass with no press, and beta 25's Calendar repair ran
  before any «Sync now» [measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)]. PluginHost kills its own process after a native plugin is upgraded or
  uninstalled; whether a plugin with no native code restarts it is [unverified]
  ([`research/2026-11-pluginhost-control.md`](research/2026-11-pluginhost-control.md)).
- `adb shell content query --uri content://com.ratta.supernote.pluginhost/plugins` lists every
  installed plugin with its version and `enable` state, and `…/plugins/<pluginID>` gives its
  `usesPermissions`, each `status` 2 for Always Allow; the provider is read-only [measured,
  2026-11-17, [`research/2026-11-pluginhost-control.md`](research/2026-11-pluginhost-control.md),
  [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- Install, enable, disable and permission changes have no `adb` one-liner: they go through the
  exported AIDL service `PluginSettingService` (`IPluginSetting`: `installPlugin` 1,
  `setPluginEnable` 6, `updatePluginPermissions` 9), which `am`, `content` and `service call`
  cannot drive, since `installPlugin` needs a live callback binder. The service has no permission
  guard, and `installPlugin(path, cb)` opens any path, so a `.snplg` in `MyStyle/` installs with no
  copy. The callbacks (`IPluginInstallCallback`, `IPluginSetCallback`, `IPluginUninstallCallback`)
  are in package `com.ratta.supernote.plugincorelib.callback`. A button press by intent exists only
  for the built-in Sticker plugin (`a5db6166e8fe8e17`, exported `PluginHostService`, `action=VIEW`
  with the extra `action=plugin`) [source, device data, PluginHost `1.00.2610150`,
  [`research/2026-11-pluginhost-control.md`](research/2026-11-pluginhost-control.md), [#214](https://github.com/martonpaulo/ink-tools/issues/214)]. The Ink Tools
  bridge app holds that binder ([#215](https://github.com/martonpaulo/ink-tools/issues/215)); through it a plugin list took 1.35 s,
  «Always Allow» 3.5 s, an install 2.9 s, a disable 2.4 s and an enable 3.1 s, where the screen
  path took about 40 s, 60 to 240 s and about 25 s each [measured, Manta, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- PluginHost's log tags for a round: `PluginInstallManager` (install), `PluginContainerService`
  (the `PluginHostService`), `PluginSettingService`, `PluginsContentProvider`, `PluginManager` and
  `PluginPermissionManager` [source, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- PluginHost permission `status` values: 2 Always Allow, 1 While Using, 0 Denied, -1 Canceled
  [reported by the device round of 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)]; the bridge's `allow` takes any of them,
  and the single-plugin row reads it back.
- An install through the bridge can answer `onFailed` with error 100, «Plugin [<other id>] is not
  allowed to access other plugin's private dir», naming a background plugin, while the update has
  landed: PluginHost's log shows it seeds a current plugin per thread, and the binder thread
  that served the call still carried Account Sync's id. The plugin list showed the new version, and
  after `am force-stop com.ratta.supernote.pluginhost` the next installs answered `updated:`
  [measured, Manta, bridge 0.1.0 beta 2, 2026-11-17,
  [#225](https://github.com/martonpaulo/ink-tools/issues/225)]. Why the thread keeps the other id
  is [unverified]; `inkctl plugin install` reads the version back after an `onFailed`. In device
  round 5 (Manta, 2026-11-26) an install answered error 100 while another plugin's view was open,
  so `inkctl plugin install` refuses while the screen holds a window of the host's package
  ([#418](https://github.com/martonpaulo/ink-tools/issues/418)). With no plugin view open, a
  same-version update of Device Link right after a Probe action answered error 100 naming Probe,
  and PluginHost logged `installPlugin: failed`; after `am force-stop` of the host the same file
  installed [measured twice, Manta, 2026-11-26]. So on error 100 `inkctl plugin install` restarts
  the host and installs once more
  ([#297](https://github.com/martonpaulo/ink-tools/issues/297)).
- After an install PluginHost restarts, and its plugin list gives an empty answer until it is back:
  a landed install then failed its read-back on 2 of 2 tries [measured, Manta, device round 5,
  2026-11-26]; the install's reads wait for an answer up to `--timeout`
  ([#419](https://github.com/martonpaulo/ink-tools/issues/419)).
- An update of a plugin with native code ends with PluginHost restarting its own process: it logs
  `schedule host restart after native upgrade`, then, about 1 s later, `restart host to release
  native dex mappings`, and the new process starts every enabled plugin. Each started plugin has two
  React threads named `mqt_` and the first 11 characters of its pluginID, which the shell user reads
  in `/proc/<pid>/task/*/comm` (the process's memory map is refused). After `am force-stop` of the
  host, one plugin-list read starts it again, and all nine plugins' threads were there within 3 s.
  Two same-version updates of Ink Tools Probe right after a Device Link action, one over USB and one
  over Wi-Fi ADB, both restarted the host and Probe's action answered; the half-updated plugin of
  [#228](https://github.com/martonpaulo/ink-tools/issues/228) (native modules not loaded after an
  update) did not happen. The host's later lines, such as `getPackages`, are often dropped by the
  log's own rate limit, so a log read cannot prove a load [measured, Manta, firmware 2559,
  2026-12-07, [#286](https://github.com/martonpaulo/ink-tools/issues/286)]. `inkctl plugin install`
  proves such an update by a newer host process that holds the plugin's React threads, and restarts
  a host that kept its process.
- After a same-version install of Device Link with a note open, the helper's next note edit
  answered SDK code 102 («This app is not allowed to use this API», from `getNoteTotalPageNum`) in 1
  of 7 installs, on a closed note and on the open note, until that note was opened again. In the
  other 6, an edit on a closed note within 7 s of the install's end applied, and none of the 5 calls
  on the open note answered code 102.
  The cause is [unverified]: the one failing install was the morning's first one [measured, Manta,
  2026-11-27, builds `aab22bf` to `7202068`,
  [#474](https://github.com/martonpaulo/ink-tools/issues/474)]. Seven more runs with
  `Note/Tests/Install 474 2026-11-27.note` open, each followed by one helper `insertElements` on
  that note, all applied, and PluginHost named `com.ratta.supernote.note` as its note app
  (`getNoteAppPkgName`) each time: three plain installs of Device Link `4c1f529`; an `am
  force-stop` of the host with no install; the error-100 path (host stopped, then the install);
  and, after Device Link's Settings view was opened from the Settings app and closed, a note open
  followed by an edit, and by an install and an edit. The same day, a Smart Pen replay after its Settings view had switched
  modules found `com.ratta.settings` as the note app until the host restarted (see Pen replay), so
  a stale note-app binding is the likelier cause [measured, Manta, 2026-11-27,
  [#474](https://github.com/martonpaulo/ink-tools/issues/474)].
  PluginHost sends each plugin call to the client app that last reported coming to the front
  (`getCurrentClientUid`; the note app, the Settings app and the document app are each a client),
  and refuses a note API for any other client with code 102 «This app is not allowed to use this
  API». With the Settings app in front, Probe's `run-probe` action called `getCurrentFilePath`,
  which PluginHost sent to the Settings client, and it was never answered. Opening the note made
  the note app current again (a press of Probe's «Run Command» worked at once), but the hung call
  kept Probe's action channel busy, so every later action went unanswered until PluginHost
  restarted; that, not a stale binding, is what held after the Settings view. Since then the
  channel gives up on an action after `ACTION_RUN_LIMIT_MS` and takes the next request [measured,
  Manta, 2026-11-27, [#474](https://github.com/martonpaulo/ink-tools/issues/474)].
- After a note is closed with Back, `getCurrentFilePath` still answers that note, while an
  open-note call fails with «getNoteTotalPageNum: The handwriting app is not open», so a plugin
  learns whether NOTE shows a note from the screen's activity, never from that path; inkctl tells
  Device Link's editor helper with `shown`. Asleep, `dumpsys activity activities` names the
  resumed activity only on a `ResumedActivity:` line, with no `mResumedActivity:` line, so inkctl
  reads both [measured, Manta, 2026-12-14, [#316](https://github.com/martonpaulo/ink-tools/issues/316)].
- An enable through the bridge after a disable once got no callback: PluginHost logged
  `PluginSec DENY reason=other_plugin` on the plugin's own `.npk` and the call timed out; an
  uninstall and an install loaded it [reported by the device round of 2026-11-17, Image Editing,
  [#228](https://github.com/martonpaulo/ink-tools/issues/228)]. It did not happen again on
  Ink Tools Probe or on Image Editing 0.1.0 beta 12, whose `.npk` loaded between
  `setCurrentPluginId` and `clearCurrentPluginId` and whose buttons came back in 1 s; each enable
  also logs `DENY reason=system_dir_listing path=/sys/devices/system/cpu`, which stops nothing
  [measured, Manta, 2026-11-25, [#228](https://github.com/martonpaulo/ink-tools/issues/228)]. The cause is [unverified]; a refused
  enable makes `inkctl plugin enable` fail with that `DENY` line and the steps that load it again.
- The built-in Sticker plugin has no enable switch; every other plugin is turned on or off in
  Settings › Apps › Plugins [reported by the device round of 2026-11-17, not re-measured, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- A plugin's `console.log` lines reach logcat under the tag `ReactNativeJS`, not under the plugin's
  name: a log read filtered by the plugin's name as a tag shows nothing [measured].
- A pressed plugin row moves to the top of the plugin rows in the lasso «⋯» list, which the host
  sorts by last use [measured, 2026-11-16].
- A grayed lasso «⋯» row, such as Device Link's «Send Selection» with a lasso of two pictures and
  one stroke, has the same screen-tree attributes as an active row (`enabled="true"`,
  `clickable="false"`); a press on it changes nothing on the screen [measured, Manta, 2026-11-29,
  [#643](https://github.com/martonpaulo/ink-tools/issues/643)].
- Image Editing's edits on the Manta take 2.1 to 3.8 s on a full-width picture (Enhance 3750 ms,
  Lighter 2154 ms, Darker 2100 ms) and under 1.1 s on a 400 x 362 one; the table is in
  [Image Editing's product notes](../plugins/lasso-actions/docs/image-editing.md#measured-edit-times)
  [measured, Image Editing 0.1.0 beta 15, Manta, 2026-11-25, [#145](https://github.com/martonpaulo/ink-tools/issues/145)].
- After the one-pass edits and the fast PNG encoder, every Image Editing edit on a 976 x 886
  picture takes under 1 s (Enhance 941 ms, Lighter 876 ms, Darker 902 ms), and the picture keeps its
  size [measured, Image Editing 0.1.0 beta 16, Manta, 2026-11-26, [#145](https://github.com/martonpaulo/ink-tools/issues/145)].
- The picture a lassoed-picture edit receives is almost all half transparent: for the 400 x 362
  apple, Retouch's cutout log read `alpha clear 9 partial 144154 opaque 637`, gray 157/158/254,
  so a mask built on opaque pixels clears the object [measured, Image Editing 0.1.0 beta 15, Manta,
  2026-11-25, [#134](https://github.com/martonpaulo/ink-tools/issues/134)].
- The lasso preview of a gray picture draws each gray as black with its darkness as alpha: the 400 x
  300 test picture's input held RGB 0 at alphas 0 to 255 and almost no opaque pixel. So an edit that
  changes the color and keeps the alpha changes nothing on the page; Invert Colors composites over
  white first [measured, Manta, 2026-11-27 debug input of
  [#132](https://github.com/martonpaulo/ink-tools/issues/132); cause of
  [#735](https://github.com/martonpaulo/ink-tools/issues/735)].

### Handwriting recognition language

Firmware `Chauvet.E103.2610191001.2559`; detail and file-and-line evidence in
[`research/2026-11-handwriting-language.md`](research/2026-11-handwriting-language.md)
([#151](https://github.com/martonpaulo/ink-tools/issues/151)).

- Settings opens one of its pages from another app: `com.ratta.settings/.SettingsActivity` with the
  string extra `activity_type` set to the page's class, such as
  `com.ratta.settings.input.HWLanguageSetting` (Handwriting Recognition Language),
  `…input.KeyboardSetting`, `…wifi.WifiSettings`, `…security.SecuritySettings`,
  `…input.DateAndTimeSetting` or `…application.PluginManagerFragment`
  (`SettingsActivity.isValidActivityType`); Handwriting Language's chevron row uses it [measured,
  source, [#272](https://github.com/martonpaulo/ink-tools/issues/272)].
- Settings runs as its own task, and the hardware Back from a note goes to the task right behind
  it. Plugins › Manage Plugins opened `com.ratta.settings/.SettingsActivity` as a new task over the
  note's; a plugin Settings view's × closes only the plugin page. Leaving Settings with Back returns
  to the note, and Back from the note then goes Home. But with Settings left open, opening the same
  note by an intent (`inkctl note open`) brought the note's task forward and left Settings right
  behind it, so Back from the note went to Settings; after a restart with no Settings step, Back
  from the note went Home [measured, `dumpsys activity activities` before and after each Back,
  Manta, tablet shift 32, 2026-11-29, [#588](https://github.com/martonpaulo/ink-tools/issues/588)].
  So every inkctl command that starts Settings (`plugin install`, `plugin permissions`,
  `plugin uninstall` on the screen route) closes it with `am force-stop com.ratta.settings` when it
  ends, whatever its outcome.
- The engine is **MyScript iink** (`libiink.so`, `libMyScript*.so` in the keyboard app) [measured,
  source].
- The active recognition language is stored as **one empty file** whose name is the language code,
  in `/sdcard/.data/dictionary/default/`; the tablet holds `pt_BR` [measured]. There is no
  `Settings.System`/`Global`/`Secure` key, system property or "set active language" provider
  [measured, source]. The Settings app switches it by replacing that file, then broadcasting
  `hw_type_change` [source].
- The language is **one global file** read by every recognition app: Note, Digest (Document),
  Task, Email, Search and the keyboard IME all reference `/sdcard/.data/dictionary/default` and
  `getDefaultLang` [measured, static dex scan of each APK, 2026-11-16]. Switching it changes
  handwriting recognition everywhere.
- A plugin's **ordinary in-process file I/O cannot** touch it: `/sdcard/.data/dictionary/` is
  outside the whitelist (`Document, EXPORT, INBOX, MyStyle, Note, SCREENSHOT`, plus `InkHub/temp`
  and `.data/plugin`), so the guard in `libcore.io.BlockGuardOs` (posix layer, gated by the thread's
  plugin id) denies `listFiles`, `createNewFile` and `FileOutputStream` [measured, Probe
  `voc4oo2ysd7cdnkc`, 2026-11-16; source]. But a plugin **can switch it through a route outside the plugin file API**: a
  child process (`ProcessBuilder("sh","-c", …)`) and the system Documents provider
  (`DocumentsContract.createDocument`) both wrote the folder on the tablet; reflection to the raw
  Os, the host main-looper thread and a plain new thread were denied [measured]. The host runs as
  `android.uid.system`. A plugin that takes such a route suits the owner's device only and would likely fail store
  review ([#6](https://github.com/martonpaulo/ink-tools/issues/6)).
- The Settings handwriting-language screen opens via `com.ratta.settings/.SettingsActivity` with
  `com.ratta.settings.input.HWLanguageSetting` [source]. From any text field the owner reaches it in
  five taps: long-press the keyboard's globe key, «Keyboard Settings», «Handwriting», «Language»,
  the language [measured, 2026-11-16]. A plain tap on the globe only toggles handwriting and typed
  keys, and the long-press list's other rows are typed layouts.
- **There is no Android pull-down.** The `StatusBar` window is `GONE` and `NotificationShade`
  stays `INVISIBLE` even after `cmd statusbar expand-settings`; a top swipe opens no Android shade
  (with a finger it opens Supernote's own top menu bar instead, [gestures](research/2026-12-gestures.md)). A Quick
  Settings tile added with `cmd statusbar add-tile` lands in `sysui_qs_tiles` but its
  `TileService` is never bound, and `cmd statusbar click-tile` does nothing [measured, test app,
  2026-11-16]. A Quick Settings tile is no surface on this device.
- **A sideloaded app switches the language through its own permission.** With `MANAGE_EXTERNAL_STORAGE`
  (`appops set … allow`), a test app created the new code file, deleted the old one and broadcast
  `hw_type_change` in 6 to 10 ms [measured, 2026-11-16]. Two surfaces work:
  - An overlay button (`TYPE_APPLICATION_OVERLAY`, `SYSTEM_ALERT_WINDOW` by `appops`) stays
    visible and tappable over Note, Digest, To-Do, Email, Settings, a plugin view and the
    keyboard; each tap cycled the file [measured]. History: the app shipped it until it was
    removed ([#740](https://github.com/martonpaulo/ink-tools/issues/740)).
  - The app's **launcher icon** is added to the Supernote sidebar by itself (Settings › Apps ›
    Customize Sidebar listed it, and removed it on uninstall) [measured]; a tap runs the switch.
    The sidebar opens from the side touch strip (`fts_slide_ts`), which ADB cannot drive (raw events
    to it are refused, [gestures](research/2026-12-gestures.md#1-where-each-gesture-is-decided)), so the
    tap from the sidebar itself is a pen-round step.
  - The Lingo app ([`apps/handwriting-language/`](../apps/handwriting-language/AGENTS.md), [#157](https://github.com/martonpaulo/ink-tools/issues/157), named Dialect until [#160](https://github.com/martonpaulo/ink-tools/issues/160)) ships the launcher surface only.
    Customize Sidebar lists a newly installed app only when that screen is opened again; it showed
    one entry, «Lingo» [measured].
- **A plugin can float a button over every app too.** SnapMark's optional capture overlay
  is a `TYPE_APPLICATION_OVERLAY` window owned by `com.ratta.supernote.pluginhost`
  (uid 1000, appop `SYSTEM_ALERT_WINDOW`) that stays over Email with no plugin view open
  [measured, 2026-11-16]. `sn-plugin-lib` has no such call (button types are only 1 sidebar,
  2 lasso, 3 document selection), so it is the plugin's own native code adding a window in the
  host process; the host's own plugin view is one full-screen `TYPE_PHONE` window
  (`PluginHostService.initWindowManager`) [source].
- **The next recognition follows a switch, with no restart.** The Note app's TXT export
  recognized the same page as «Maa» in `en_US`, «magá» in `es_ES` and «maçã» in `pt_BR`, one
  export right after each tap of the overlay button, in 2.7 to 2.8 s each, the first no slower
  [measured, 2026-11-16]. The keyboard re-reads the file each time it opens
  (`onStartInputView` → `SkbContainer` → `Recognition.binderEvent` sets `recognizer.lang`; same
  process, no restart), and its label then shows the new language; while it stays open it keeps
  the old one [measured, log and label]. TXT export lands in `EXPORT/`, which Supernote Cloud
  uploads at once [measured].
- **The pen confirms it** [measured, pen round, 2026-11-16, Lingo app 0.1.0 beta 2,
  [#157](https://github.com/martonpaulo/ink-tools/issues/157)]: lasso «Recognize as Text» on
  a handwritten «maçã» gave «mass» in `en_US` and «maçã» in `pt_BR`, right after each
  tap of the overlay button. The handwriting keyboard in To-Do gave «~ Maga» in `en_US` and «maçã» in
  `pt_BR`; its bar showed the new language only after the keyboard was opened again. A tap on the
  app's entry in the Supernote sidebar switched the language with nothing on screen.
- Uninstalling a plugin from Settings («Its data will also be deleted») left its
  `MyStyle/<name>` folder untouched; a `plugin ls` right after the uninstall got no answer from
  the plugin provider once, then answered [measured, Ink2Pic, 2026-11-16].
- **Shell ADB can write** `/sdcard/.data/dictionary/` [measured], so a host-side `inkctl` command
  could switch the global language among the installed packs without a plugin.
- Installed language packs: `en_US`, `es_ES`, `pt_BR`, `zh_CN`, `zh_TW`, `ja_JP` (147 MB total);
  the other 60 of the 66 need a Settings download [measured].
- A `.note` header carries `<FILE_RECOGN_LANGUAGE:...>` (a plain note reads `none`); a Real-Time
  Recognition note gets the language at creation via `setFileRecognLanguage`, and the field is a
  writable file-format field even though the UI forbids changing it after creation [measured,
  source].
- Where the owner writes can be told by a sideloaded app's accessibility service, enabled over
  ADB by adding `<package>/<service>` to `enabled_accessibility_services`, read first, since a
  plain `settings put` replaces every other enabled service, and `accessibility_enabled 1`
  [measured, 2026-11-16, a throwaway service,
  [#157](https://github.com/martonpaulo/ink-tools/issues/157)]. Settings › Accessibility lists a
  sideloaded service under Downloaded apps; its «Use» switch asks «Allow … to have full control of
  your device?», and Allow adds it in full form (`<package>/<package>.<Service>`) and keeps the
  other entries [measured, 2026-11-27, Manta, Handwriting Language 0.1.0 beta 14,
  [#489](https://github.com/martonpaulo/ink-tools/issues/489)]. With `package:<app>`,
  `MANAGE_APP_ALL_FILES_ACCESS_PERMISSION` opens the app's own «All files access» page («Allow access
  to manage all files») and `ACTION_MANAGE_OVERLAY_PERMISSION` the «Display over other apps» list,
  both in the Android Settings app [measured, same day, [#494](https://github.com/martonpaulo/ink-tools/issues/494)]:
  - The handwriting keyboard (`com.android.inputmethod.keyboard/.PinyinIME`) shows as a window of
    type `TYPE_INPUT_METHOD` in `getWindows()` about 140 ms after its `TYPE_WINDOW_STATE_CHANGED`
    event, and leaves the list when it closes; one `getWindows()` read took 4 to 125 ms.
  - `TYPE_WINDOW_STATE_CHANGED` names the foreground app and activity: Note
    `NoteInsidePagesActivity`, Digest `KnowledgeActivity`, To-Do `TaskActivity`, Email
    `HomeActivity`.
  - A plugin learns the app in front from this event, not from a broadcast: no plugin receiver was
    built for a foreground-change broadcast, and the owner chose Ink Tools Helper's service as the
    one signal ([#771](https://github.com/martonpaulo/ink-tools/issues/771)). Helper writes
    `foreground.json` in the shared plugin folder at each event, and Account Sync reads it every
    1.2 s. From Helper's `foreground …/TaskActivity` line to the start of Account Sync's To-Do pass
    took about 3 s; with To-Do open, a task added in Todoist right after a pass ended was on the
    tablet 22 s later, twice [measured, Manta, 2026-12-09, Account Sync 0.1.0 beta 31, Helper
    beta 9, [#764](https://github.com/martonpaulo/ink-tools/issues/764)]. Without Helper the file
    reads «not available» and only the background interval runs.
  - A window of type `TYPE_ACCESSIBILITY_OVERLAY` never received the keyboard in its insets, so an
    overlay alone cannot see the keyboard.
  - `UsageStatsManager.queryEvents` with the `GET_USAGE_STATS` app-op granted by `appops` lists
    each resumed activity (6 ms), but only when asked, so it needs a timer.
  - A `uiautomator` dump (`inkctl snapshot`, also `inkctl screen`) restarts the service
    (`onServiceConnected` again); `adb exec-out screencap -p` does not.
  - The dump is killed («Killed», from `inkctl snapshot` and `adb exec-out uiautomator dump`) once
    Settings has been open for about an hour with 200 to 300 MB of free RAM: Settings stays in memory
    after its ×. `am force-stop com.ratta.settings`, `com.ratta.supernote.knowledge` and
    `com.ratta.supernote.calendar` brought the read back; `screencap` kept working
    [measured, Manta, 2026-11-28, [#577](https://github.com/martonpaulo/ink-tools/issues/577)]. A read
    that ends so fails with inkctl's `dump_killed` error, which names these force-stops
    ([#598](https://github.com/martonpaulo/ink-tools/issues/598)).
  - NOTE's toolbar buttons are nodes with stable content descriptions (`pen_1`, `eraser_1`,
    `lasso`, …), not clickable: `ACTION_CLICK` fails, a `dispatchGesture` tap at the center selects
    the tool in about 100 ms. No node shows which tool is selected. With the tablet asleep the
    tree is empty. An untouchable overlay with `FLAG_WATCH_OUTSIDE_TOUCH` gets each touch-down with
    its source but no position or tool type. The pen (`Wacom-pen`) is source `0x5002`, a
    touchscreen, which Android 11's touch exploration takes too [official, AOSP] [measured, 2026-11-25,
    [#251](https://github.com/martonpaulo/ink-tools/issues/251),
    [tap gestures study](research/2026-11-tap-gestures.md)].
- Settings › Apps › Customize Sidebar lists one item per app package, by its label: the Lingo app
  shows once, «Lingo», although it has two launcher activities, and a sidebar tap opens the first
  one [measured, 2026-11-16, Lingo app 0.1.0 beta 2,
  [#160](https://github.com/martonpaulo/ink-tools/issues/160)]. It lists an app with no activity
  too (Ink Tools Helper), with the application's `android:icon`, or Android's default icon
  without one [measured, 2026-11-25, Ink Tools Helper 0.1.0 beta 2 and beta 3,
  [#260](https://github.com/martonpaulo/ink-tools/issues/260)]. Every install of the app, an update with the same launcher activity
  included, drops the item until the Supernote launcher (`com.ratta.supernote.launcher`) reads
  the apps again: `am force-stop com.ratta.supernote.launcher` brought it back each time; a
  restart of the Settings app alone did not [measured, 2026-11-25, Handwriting Language 0.1.0 beta 5,
  [#246](https://github.com/martonpaulo/ink-tools/issues/246)].
- A plugin reaches the tablet's `android.icu` through sn-adapter's `LanguagesModule`, which
  answers each offered language's own name, keyed by its registry tag: English, Português,
  Español, 中文, Deutsch, Français, the same text and capitals as ink-core's
  `MY_LANGUAGE_NAMES`. Its ISO 639-3 codes are `eng`, `por`, `spa`, `zho`, `deu`, `fra`, the
  registry's. Plurals follow CLDR (`en-US` 1 `one`, 2 `other`; `pt-BR` and `fr-FR` 0 `one`;
  `ru-RU` 3 `few`), and lists join as each language does («A, B, and C», «A, B e C»,
  «A, B und C», «A、B和C») [measured, Manta, firmware 2559, a build of Ink Tools Probe that
  registered the module, 2026-12-10, [#500](https://github.com/martonpaulo/ink-tools/issues/500)].

### What a plugin can show while a no-view action runs

A lasso or toolbar button with `showType: 0` runs with no plugin view
([PluginButton](https://docs.supernote.com/en/api-reference/supernote-plugin/types/plugin-button)).
Read on 2026-11-14 for [#103](https://github.com/martonpaulo/ink-tools/issues/103): every page
`docs.supernote.com/llms.txt` lists, and the `sn-plugin-lib` 0.2.3 source in a plugin's
`node_modules`. No surface is both on the note and under the plugin's control:

| Surface | Show and clear | Where it is known from |
| :--- | :--- | :--- |
| Toast | `sn-plugin-lib` has none. React Native's own `ToastAndroid` (not the plugin API) shows a text toast with the app context, so it needs no activity; it has no cancel call and disappears after about 2 s or 3.5 s by itself | [official] docs index; React Native 0.79.2 `ToastModule.kt`. A plugin's toast shows at the bottom center of the note for about 2 s [measured, Relay, 2026-11-16]: a small light-gray pill over the page bar, easy to miss on the e-ink screen, and a capture 3 s after the press no longer holds it; Smart Pen's «Nothing to undo» shows 40 ms after the press and is gone 2 s later [measured, Manta, 2026-11-27, [#532](https://github.com/martonpaulo/ink-tools/issues/532)]. Its text is in no log: logcat shows only `WindowManager: addWindow win:Window{… Toast}` and `NotificationService: Toast already killed. pkg=com.ratta.supernote.pluginhost`, and `dumpsys notification` lists no toast; `inkctl wait toast` reads its accessibility event instead [measured, 2026-11-25, Android 11, [#297](https://github.com/martonpaulo/ink-tools/issues/297)] |
| Ratta dialog | `NativeUIUtils.showErrorTipDialog(text)` and `showRattaDialog(text, left, right, isSuccess)` open the host's own dialogs; there is no call to close them | [official] SDK source only, not in the docs; the module exists on the device [measured, [`research/plugin-brief/device-tests.md`](research/plugin-brief/device-tests.md)]. Both pass `getCurrentActivity()`, which the host leaves null; on PluginHost 1.00.2610150 `HostUIImpl` swaps a null context for the application context and raises the window to type 2002, so the plugin lives on [device data, 2026-11-25, [`research/2026-11-native-paths.md`](research/2026-11-native-paths.md); device check on [#296](https://github.com/martonpaulo/ink-tools/issues/296)]. Back closes `showRattaDialog`'s dialog with neither button's answer, so its promise never settles [measured, Manta, 2026-11-26, [#296](https://github.com/martonpaulo/ink-tools/issues/296)]; sn-adapter's `confirm` settles that question as a Cancel when the next one is asked. The older note in [`research/plugin-brief/brief.md`](research/plugin-brief/brief.md) section 10.5 predates this host |
| Plugin view | `showPluginView()` and `closePluginView()` open and close the plugin's own view on command | [official] [showPluginView](https://docs.supernote.com/en/api-reference/supernote-plugin/plugin-manager/show-plugin-view), [closePluginView](https://docs.supernote.com/en/api-reference/supernote-plugin/plugin-manager/close-plugin-view). The SDK's JSDoc names a «center dialog» region with a width and height, which the documented `PluginButton` lacks; but the host sets the window to −1 × −1 for every `showType` but 0, so a plugin view is always full screen [device data, 2026-11-25, [`research/2026-11-native-paths.md`](research/2026-11-native-paths.md)] |
| Element on the page | `insertPageElements` then `deletePageElements` | [official] API. It writes into the note file: a plugin the host kills leaves it there, and it adds undo steps |
| Button name or state | `modifyButton`, `setButtonState` | [official] API; the lasso toolbar is hidden while the action runs [inference] |

The plugin view was chosen: the native loading box centered in an otherwise transparent view
([#103](https://github.com/martonpaulo/ink-tools/issues/103), [#287](https://github.com/martonpaulo/ink-tools/issues/287), `packages/ui-kit/README.md`). Opened from Settings, the host draws that
view over the screen behind it, which shows around the box undimmed [measured, Ink Tools Probe
test build, 2026-11-25, [#287](https://github.com/martonpaulo/ink-tools/issues/287)]; over a note it is still to test.

## Files and sync

- The built-in Sticker plugin keeps its sticker library in its own private folder, with an index
  of its own, which no other plugin writes. Its «Import» opens «Select Collection» at
  `Supernote >> EXPORT`, and the «Supernote» crumb does not go up to `MyStyle`; a lone `.sticker`
  in `EXPORT`, or a folder of them, was not listed, also after a media scan [measured, Manta,
  device round 7, 2026-11-26]. What it lists is a sticker collection: a ZIP file named `.snstk`
  that holds `.sticker` files, the format the device's own resource check accepts for a sticker
  [device data, 2026-11-26, [#35](https://github.com/martonpaulo/ink-tools/issues/35); the registry's `pluginhost.file-sandbox`]. Whether
  the Import lists a `.snstk` Ink Tools writes, and what else a collection needs, is
  [unverified, [#35](https://github.com/martonpaulo/ink-tools/issues/35)]. «Insert Sticker» keeps its stickers in
  `MyStyle/Lookup/stickers`, which syncs to Supernote Cloud, and writes each one again as a
  collection, `EXPORT/<name>.snstk`, a ZIP whose one entry is the `<name>.sticker` file
  (`StickerCollection.java` of picture-search).
- **A plugin cannot start the tablet's Export to make a PDF**, for a note or a document: both apps
  build the PDF only inside their Export screen, and none of their services, receivers, providers or
  intents leads there. The Note app's exported recognition services write only recognized text (TXT,
  DOCX) or save recognition inside the note [device data, Note 1.00.261015, Document 1.02.515,
  2026-12-14]. The tablet's «Original» note PDF is Android's `PdfDocument` over page images from the
  same drawing call `generateNotePng` uses. `generateCurrentDocImage` draws a document page with
  highlights but without its handwriting, which only `generateMarkThumbnails` draws [device data].
  Each case: [`research/2026-12-native-export.md`](research/2026-12-native-export.md)
  ([#762](https://github.com/martonpaulo/ink-tools/issues/762)).
- `MyStyle/` syncs with Supernote Cloud file by file, about 0.14 s per file per sync, so many
  small files cost minutes; a hidden folder outside the synced folders is skipped [measured,
  [#23](https://github.com/martonpaulo/ink-tools/issues/23)]. A plugin cannot read that hidden folder (see Plugins), so it is no home for
  plugin files; its private folder (`getPluginDirPath`) is the one place outside sync it reaches.
- `adb shell` (`uid=2000(shell)`, groups `sdcard_rw`, `ext_data_rw`) cannot list or write a plugin's
  private folder under `/data/data/com.ratta.supernote.pluginhost/files/plugins/<pluginID>`
  («Permission denied»), and `run-as com.ratta.supernote.pluginhost` answers «package not an
  application» [measured, 2026-11-17, [#116](https://github.com/martonpaulo/ink-tools/issues/116)].
  That folder survives a plugin update: Word Lookup's `search-cache.json` there, filled by beta 11,
  answered a search after the update to beta 12 [measured, 2026-11-17,
  [#13](https://github.com/martonpaulo/ink-tools/issues/13), [#210](https://github.com/martonpaulo/ink-tools/issues/210)]. So a cache there is keyed by the plugin's
  `versionCode`. The Ink2Pic brief records that an install emptied it on build 0.1.0 (12)
  ([ink2pic#41](https://github.com/martonpaulo/ink2pic/issues/41)).
  Word Lookup keeps its inserted pictures there since [#23](https://github.com/martonpaulo/ink-tools/issues/23); whether the note app takes a PNG
  inserted from there is [to test, [#23](https://github.com/martonpaulo/ink-tools/issues/23), [#198](https://github.com/martonpaulo/ink-tools/issues/198)].
- A file a plugin writes in `MyStyle/` is uploaded to Supernote Cloud within seconds (Retouch's
  `MyStyle/Retouch/history.json`, 5 s after the write) [measured, 2026-11-16].
  Retouch keeps its working files in its private folder since [#198](https://github.com/martonpaulo/ink-tools/issues/198); whether
  the note app takes an inserted PNG from there is [to test, [#198](https://github.com/martonpaulo/ink-tools/issues/198)].
- So a plugin keeps its own files out of `MyStyle/`. Files only the plugin reads go in its private
  folder. Files inkctl or `adb shell` must reach (a request, a rendered page, a debug picture) go in
  its folder of the hidden `.data/plugin/`, `inktools-<plugin folder>`, which sn-adapter's
  `pluginDataFolder` names for every plugin: the plugin file guard allows it, `adb shell` writes it
  and Supernote Cloud does not sync it ([#22](https://github.com/martonpaulo/ink-tools/issues/22), [#148](https://github.com/martonpaulo/ink-tools/issues/148),
  [#367](https://github.com/martonpaulo/ink-tools/issues/367)). `PluginFileAPI.generateNotePng`
  refuses that folder (code 1204, «Invalid file path»), while it writes the private folder,
  `EXPORT/` and `MyStyle/` [measured, Manta, 2026-11-26]; so Probe draws a page in its private
  folder and copies it there with `FileUtils.copyFile`
  ([#296](https://github.com/martonpaulo/ink-tools/issues/296)). What stays in `MyStyle/` is
  what the person or another app must see there: stickers for the Sticker import, fonts, and Word
  Lookup's measured fallback for an insert from the private folder that failed.
- **One plugin reads what another plugin wrote in `.data/plugin/`.** The plugin file guard allows
  the whole hidden `.data/plugin/` tree to every plugin with `FILE:READ` and `FILE:WRITE`, not only
  the plugin's own folder: two plugins with different plugin ids, both holding the file
  permissions, each created `.data/plugin/inktools-shared/`, wrote a file there with plain Java file
  I/O on a native module's worker thread, listed the folder and read the other's file, through Java
  and through the SDK's `FileUtils` (`listFiles`, `getFileMD5`, `copyFile`); a plugin also read the
  files in another plugin's own `inktools-<plugin folder>` [measured, Manta, firmware
  `Chauvet.E103.2610191001.2559_release`, 2026-11-27, [#499](https://github.com/martonpaulo/ink-tools/issues/499)].
  Uninstalling the plugin that wrote a file there leaves the file: the files of the uninstalled
  plugin stayed and the other plugin still read them [measured, same round]. Supernote Cloud does
  not sync `.data/plugin/` ([#22](https://github.com/martonpaulo/ink-tools/issues/22)). So the
  values the tools share (My languages, the language packs) live in one shared folder, the
  registry's `storage.shared-folder`, which sn-adapter's `SHARED_FOLDER` and `probeSharedFolder`
  read; a file there outlives the plugin that wrote it, so each tool that writes one names it and
  the file's owner. An Android app of ours with `MANAGE_EXTERNAL_STORAGE` writes there: Ink Tools
  Helper made `foreground.json` in that folder, through a part file and a rename, and logged each
  change only after the rename passed [measured, Manta, Helper beta 9, 2026-12-09,
  [#771](https://github.com/martonpaulo/ink-tools/issues/771)]. Whether Handwriting Language, with the
  same permission, reads and writes that folder is [unverified: no build of it reads the folder yet,
  [#499](https://github.com/martonpaulo/ink-tools/issues/499)]; it writes `/sdcard/.data/dictionary/default/`,
  under the same `.data/` [measured, see Plugins].
- A sync conflict renames a folder to `<name>_CONFLICT_<17 digits>` [measured, [#22](https://github.com/martonpaulo/ink-tools/issues/22)]. It takes a
  child changed on the tablet since the last sync and the folder deleted and recreated on the
  cloud side (the launcher's `SingleSyncTask`, [#22](https://github.com/martonpaulo/ink-tools/issues/22)), so Word Lookup keeps
  `settings.json` in the private folder. Its reader of a conflict copy left once Smart Pen and
  Lasso Actions logged their private read after a host restart and `MyStyle/` held no conflict
  folder [measured, Manta, 2026-12-02, [#296](https://github.com/martonpaulo/ink-tools/issues/296)].
- The tablet can rename a note replaced from a computer to `<name>_CONFLICT_<17 digits>.note`, which
  leaves nothing under the first name. A test note was edited by Device Link, then replaced with
  `inkctl files swap` under a minute later; the next command, 4 s after the swap, no longer found it,
  and the renamed file held the computer's bytes. A second note, pushed and left alone for 40 s
  before the swap, kept its name [measured,
  Manta, firmware `Chauvet.E103.2612031001.2605_release`, 2026-12-22, one run each,
  [#965](https://github.com/martonpaulo/ink-tools/issues/965)]. That the file sync does it is [inference], so read the note back by name after a
  swap.
- The tablet's own watcher picks up a copied file; Android refuses the sync broadcast from ADB
  [measured, `cli/inkctl/README.md`].
- **A note the Mac pushed** [measured, Manta, firmware `Chauvet.E103.2610191001.2559_release`,
  tablet shift 33, 2026-11-29, a 7-page test note written by `note-tool` of `main` `48a1e2aa`,
  [#441](https://github.com/martonpaulo/ink-tools/issues/441)]:
  - Pushed while the note is open (`inkctl files push --overwrite`), the note app shows «This note
    has been updated. Please reopen it.» with OK, and OK closes the note to Files. The file keeps
    the pushed bytes (its MD5 equals the pushed file's): the tablet does not save its open copy over
    it. Reopened, the page grid shows the pushed order. Pushed while the note is closed, the grid
    follows at the next open.
  - A pushed note under a name the tablet never had is listed and opens, with Manage Pages in the
    file's page order; it opened on the page the source note was left on.
  - The note app keeps a private cache folder per note, named by the file's inode, a digest of its
    path and its file id, which holds the page thumbnails, the last page shown and a backup copy of
    the note. A push replaces the file, so its inode changes (38778 to 38831). At the next open the
    app finds the folder by path and file id, deletes the thumbnails, renames the folder to the new
    inode and keeps the last page; the backup is written again from the file on disk while the note
    opens. So thumbnails and the backup follow a pushed file once the note is opened.
  - A pushed file is not restored from that backup: a file whose first 4 bytes are not `note` gave
    «This file has been damaged» with OK, its restore failed in the note app's log, and the file
    stayed as pushed; the next open of a valid file found no cache folder and opened on page 1. A
    damaged note replaced by its backup, seen before, does not hold for a file replaced by a push.
  - Sent by Device Link to «Receive in the background» (`inkctl localsend send <note>`,
    [#493](https://github.com/martonpaulo/ink-tools/issues/493)), the note is written as
    `<name>.note.part`, then renamed, into `Note/` (the root, not the open note's folder), under
    its own name; it opens on page 1 and its grid matches the file.
  - Uploaded through Browse & Access (a multipart `POST` of one `file` field to the folder's
    path, [#497](https://github.com/martonpaulo/ink-tools/issues/497)), a note never replaces one of
    the same name: the second and third uploads of a name became `<name>(1).note` and
    `<name>(2).note`, the answer named the stored entry, and the original kept its bytes (MD5
    checked). An upload into a folder whose name has a space and accents worked [measured, Manta,
    firmware 2559, tablet lane, 2026-12-03]. So a note sent this way is always a new file with a
    new name: it gets a cache folder of its own, as a pushed note under a new name does
    [inference].
- **The cable offers two services at once**: the tablet's file service (MTP, USB interface class 255, named «MTP»)
  and, with Sideloading on, ADB. Over MTP a note in `Note/Tests/` was read, a new one written beside it and read
  back, the old one deleted and the new one renamed; the Note app opened it. One of two renames answered with an
  error although it had worked [measured, Manta, firmware 3.32.46, 2026-12-15, [#918](https://github.com/martonpaulo/ink-tools/issues/918)]. With Sideloading off it works the same: four of four replacements, each rename answering with the error.
- **Supernote Cloud replaces a note in place**: an upload to an existing path keeps the file's identifier and makes no
  copy. The tablet had it about 2 s later with the note closed, 4 to 10 s with it open, when the Note app says
  «This note has been updated. Please reopen it.» A note saved on the tablet reached the cloud in 8 s [measured,
  Manta, firmware 3.32.46, 2026-12-15, [#363](https://github.com/martonpaulo/ink-tools/issues/363)].
- **Firmware 3.32.46 keeps the note format of 3.31.45**: a new blank note has format version `20260016` and the same
  footer, header and page keys [measured, Manta, 2026-12-15, [#318](https://github.com/martonpaulo/ink-tools/issues/318)].
- **Custom fonts for text boxes** live in `MyStyle/fonts` ([#247](https://github.com/martonpaulo/ink-tools/issues/247)). The Note app's text-box font
  menu lists «System Font», the built-in fonts of `/sdcard/.data/fonts` (Dolce, 851tegakizatsu,
  Satisfy), then every `.ttf` or `.otf` file under `MyStyle/fonts`, subfolders included, each file
  as its own entry named by its file name without the extension: Moon Uniform's three files showed
  as `MoonUniform-Bold`, `MoonUniform-Light` and `MoonUniform-Regular`, not one family [measured,
  2026-11-25, firmware `Chauvet.E103.2610191001.2559_release`, `inkctl font install`]. The menu
  keeps its list in memory and reads the folders again when it closes, so a new font shows the
  second time it opens, or at once after `am force-stop com.ratta.supernote.note` [source]. Like
  all of `MyStyle/`, the fonts sync to Supernote Cloud.
- The font picked in one text box becomes the Note app's default: every new text box, and the
  text that the native lasso «Recognize as Text» makes, then use it. A font check that picks
  MoonUniform left later recognized text in Moon signs until «System Font» was picked again in a
  new text box; a round sets it back to the font it found [measured, 2026-11-25, Manta,
  [#247](https://github.com/martonpaulo/ink-tools/issues/247), [#250](https://github.com/martonpaulo/ink-tools/issues/250)].
  The setting is in the Note app's private storage, not in `settings list`.
- A lasso «⋯» row exists only while its plugin is enabled: «Convert to Text» showed only with
  Real-Time Conversion turned on, its plugin then [measured, 2026-11-25, `inkctl lasso rows`,
  [#250](https://github.com/martonpaulo/ink-tools/issues/250)].

## Note file format

Measured on notes the owner's tablet wrote on 2026-11-25 (firmware
`Chauvet.E103.2610191001.2559_release`), read with Ink Pages' `NoteFormat`
([#261](https://github.com/martonpaulo/ink-tools/issues/261)):

- A new note starts `noteSN_FILE_VER_20260016`; the header says `APPLY_EQUIPMENT` `N5`, so pages are
  1920 x 2560 [measured].
- A page has a main and a background layer, both `RATTA_RLE`; the three other layers are absent
  (address `0`) until used, and `LAYERINFO` lists them as deleted [measured].
- A layer's color codes mean black, transparent, the pen grays and the compat grays in ink, but
  inside a picture or a text box each of those codes swaps with the gray of its own value; the
  three tables, with their evidence (`picture-tablet.note`, `content.note`), are the registry item
  `notefile.greyscale-codes` [measured, 2026-11-29,
  [#512](https://github.com/martonpaulo/ink-tools/issues/512)].
- The page style carries the screen's suffix in the file (`style_5mm_grid_a5x2`), while
  `insertNotePage` takes the name without it (`style_5mm_grid`) [measured]. The background of every
  template is stored in the note itself, so the note draws without the tablet's template files.
- A page made from an imported PDF template has the style `user_pdf_<file>_<page>`; its background
  layer says `RATTA_RLE` but holds a 1920 x 2560 RGBA PNG, and the footer names each one as
  `STYLE_<style><md5>`; `PDFSTYLELIST` lists the styles in base64 [measured, 2026-11-25,
  [#308](https://github.com/martonpaulo/ink-tools/issues/308)].
- A template's dots and ruled lines are 1 to 3 pixels wide: drawn at a third of the page's size or
  less, plain resampling leaves a 5 mm dot grid at gray 190 and a thumbnail blank, so the Ink
  Pages darkens before it resamples [measured, 2026-11-25,
  [#308](https://github.com/martonpaulo/ink-tools/issues/308)].
- Each note made by `inkctl note new` has its own file ID. A page the tablet moves
  (`PluginFileAPI` through `inkctl note move-page`) gets a new `PAGEID`, while it draws equal to the
  page before the move (0.000 % of pixels) [measured, Manta, device round 5, 2026-11-26,
  [#263](https://github.com/martonpaulo/ink-tools/issues/263)]. So Ink Pages tells
  pages apart by `PAGEID` only within one copy of a note.
- A page's template is its page block's `PAGESTYLE`, `PAGESTYLEMD5` and `BGLAYER`; the background
  itself is a block the footer names `STYLE_<style>`. A page pointed at the background of another
  page's template, with that page left out of the footer, opens on the tablet with the new template
  and every stroke: on a closed copy of a 540-stroke page, the tablet's `insertNotePage` of a
  scratch page took 0.1 s (2.0 s from the Mac's request), the Mac's rewrite and push 1.2 s, and the
  pull between them 0.9 s, about 4 s in all; the page kept its `PAGEID`, its main layer and its
  element block byte-equal, and a lasso of the whole page took all 540 strokes. Copying the same
  540 strokes to a new page through the file API (`insertElements`, then `removePage`) took 97 s in
  nine requests, each insert on the closed note about 9 s, gave the page a new `PAGEID` and grew the
  file from 2.5 MB to 25.8 MB [measured, Manta, 2026-11-27,
  [#337](https://github.com/martonpaulo/ink-tools/issues/337)]. A note that already stores the template's
  background needs no scratch page, only the push. The tablet lists no landscape template, so a
  template change does not turn a page.
- A portrait Manta page is of `ORIENTATION` `1000` and a landscape one of `1090`. The white template of a
  landscape page is `style_h_white_a5x2`, and its background is the same 600-byte block as the portrait
  `style_white_a5x2` one, byte for byte; the public landscape sample's ruled page is `style_h_8mm_ruled_line_a5x2`
  [measured on `landscape-tablet.note`, `blank.note` and `layout-n5-20230015-horizontal-1090.note`,
  [#341](https://github.com/martonpaulo/ink-tools/issues/341)]. A pen stroke stores an angle per point on both
  turns, and none from the file API. So Ink Pages turns a white page of pen strokes by its frame alone
  (`NoteWriter.turnPage`); whether the tablet opens and writes on such a page waits for its device check
  [unverified].
- Device Link's helper reads a request file of at most 64 KB; a larger one is never run, and
  `inkctl` refuses it before the push. 540 strokes with their points make about 440 KB
  [measured, Manta, 2026-11-27, [#337](https://github.com/martonpaulo/ink-tools/issues/337)].
- With no note open (the Files list on screen), Device Link's helper ran no request: `inkctl note
  current` got no answer in its 60 s and no `current` line reached the plugin's log. With a note
  open, the same call answered in about 2 s, the action itself in 5 to 28 ms [measured, Device
  Link from `main` `3ff67e73`, Manta, tablet row 155, 2026-11-28,
  [#320](https://github.com/martonpaulo/ink-tools/issues/320)]. So `inkctl` answers «no note
  open» from the screen's activity before it sends a request.
- A text box and a picture a plugin inserts are drawn into the main layer's bitmap, so a reader of
  the bitmaps shows them with no element decoding [measured].
- `PluginFileAPI.generateNotePng` at `times: 1` on white matches `NoteFormat`'s drawing of the same
  page to 0.003 % of pixels or less, over 9 pages: blank, three templates, a text box with a picture,
  and four handwriting pages [measured, `inkctl note png`, `note-render --compare`].
  A second test note, dots with ink and ruled lines, matched at 0.000 % (2026-11-25,
  [#308](https://github.com/martonpaulo/ink-tools/issues/308)).
- `generateNotePng` leaves out every picture element, whatever wrote it: a picture the file holds
  and the screen shows was missing from the PNG (0.61 % of pixels), while `note-render` of the
  pulled file drew it [measured, Manta, device round 5, 2026-11-26,
  [#263](https://github.com/martonpaulo/ink-tools/issues/263)]. So that PNG never proves a picture;
  `inkctl note png` says how many it left out.
- A picture `PluginNoteAPI.insertImage` places stays a floating selection on screen, and Probe's call
  gave no answer in 20 s, yet the note file held the picture once the note was opened again
  [measured, 2026-11-25].
- The note file holds no serial number or account: the header's `FILE_ID` and each `PAGEID` are
  random [measured].
- A page's handwriting recognition, when the note uses Real-Time Recognition, is a block that
  `RECOGNTEXT` points at: base64 JSON whose `elements` of type `Text` hold `words`, each a `label`
  and a `bounding-box` (`x`, `y`, `width`, `height`); a space between words has no box. The box is
  in millimeters at the page's 300 dpi: on five Manta notes every box ended within 162 x 216 mm,
  the 1920 x 2560 page, and a word's box times 300 / 25.4 enclosed its ink. `RECOGNSTATUS` is 1
  when the recognition is done and 2 while it runs; a page at 2 still held the words of an earlier
  run, so Ink Pages reads only pages at 1 [measured on the Mac, 2026-11-26,
  [#321](https://github.com/martonpaulo/ink-tools/issues/321)]. The tablet recognizes a page of status 0
  again on its next open, but from the ink kept in the page's `RECOGNFILE`, not from its strokes: with
  a word's strokes gone and only the status set to 0, the word came back. With `RECOGNFILE` 0 too, the
  page ended at 1 with no words. Strokes that a plugin inserts do not enter `RECOGNFILE` and are never
  recognized [measured, Manta, firmware 2605, 2027-01-01,
  [#440](https://github.com/martonpaulo/ink-tools/issues/440)].
- A Heading is a block the footer names `TITLE_` with its page from 1 in four digits and its place
  on the page: `TITLELEVEL`, `TITLERECT` and `TITLERECTORI` (`x,y,width,height` in page pixels),
  `TITLEBITMAP` and `TITLEPROTOCOL` `RATTA_RLE`. The picture is the handwriting under the Heading,
  as large as its box, not the whole page [measured on the Mac on one Heading of a Manta note,
  2026-11-26, [#331](https://github.com/martonpaulo/ink-tools/issues/331)]; a note with a Heading
  of each level waits for a device round.
- A keyword is a footer entry `KEYWORD_<page, 4 digits from 1><4 digits>` whose value is the address
  of a block: `KEYWORDPAGE` (0 on every page seen), `KEYWORDSEQNO` 0, `KEYWORDRECT` (x, y, width,
  height of the lassoed ink), `KEYWORDRECTORI` and `KEYWORDSITE`, the address of a length-prefixed
  block holding the keyword's UTF-8 text. The last four digits of the key are the top of
  `KEYWORDRECTORI`. A keyword whose text was typed in the lasso's keyword dialog has
  `KEYWORDRECT` and `KEYWORDRECTORI` `0,0,0,0`, so two typed keywords on a page share one key, and
  Ink Pages reads the footer as a list of pairs [measured, Manta, 2026-11-27,
  `keywords-tablet.note`, [#346](https://github.com/martonpaulo/ink-tools/issues/346)].
- The footer key places a keyword, not `KEYWORDPAGE`: the tablet's Search app (Keyword, Page view)
  listed a keyword with `KEYWORDPAGE` 0 and the key of page 2 on «Page 2», and opened the note
  there. The file API's `insertKeyWord` writes `KEYWORDPAGE` 0, and the note app's own save
  rewrites each keyword's `KEYWORDPAGE` to its page counted from 1. The note's own Search (Note menu)
  finds no keyword: it searches handwriting [measured, Manta, firmware 2559, 2026-12-02,
  [#330](https://github.com/martonpaulo/ink-tools/issues/330), [#346](https://github.com/martonpaulo/ink-tools/issues/346)].
- The file API's `deleteKeyWord(path, page, index)` counts `index` from 1, in the footer order of
  that page's keywords, on a closed note and on the open one alike; an index of 0 or past the page's
  last keyword answers success and removes nothing. `insertKeyWord` adds the keyword last in that
  order, in 40 to 70 ms on a closed or an open note, and a change to the open note is in its file at
  once and stays after the note app's save [measured, Manta, firmware 2559, 2026-12-02,
  [#346](https://github.com/martonpaulo/ink-tools/issues/346)].
- A page's strokes, pictures and text boxes are records in the block `TOTALPATH` points at: a
  count, then one length-prefixed record each, in drawing order. A record holds its pen, color,
  thickness and layer, a kind name (`others` for a pen stroke, `bitmap` for a picture), a box in
  page pixels (left, top, right, bottom), the page's size in screen units, and its points in screen
  units, measured down from the top and in from the right edge; the page height in pixels over
  the height in screen units turns them into page pixels (0.118 on the Manta). A stroke's box holds
  its ink: on a landscape page of 11 strokes the boxes spanned x 398 to 804 and y 298 to 410, and
  the tablet's PNG has its ink at x 398 to 803 and y 298 to 409, upright. A picture's and a text
  box's box does not match their frame, while their five points (a closed rectangle) do: a text
  box at 200, 200, 1200 x 54 and a picture at 720, 1120, 480 x 320 [measured on the Mac on
  `content.note` and `landscape-tablet.note`, 2026-11-26,
  [#324](https://github.com/martonpaulo/ink-tools/issues/324)]. The field layout follows the
  public description in walnut356's post
  [«Inspecting the Supernote .note format»](https://walnut356.github.io/posts/inspecting-the-supernote-note-format); that an eraser
  stroke is a record of color 255 is that post's, and the public Manta sample
  `erase-n5-20260016-all-mechanisms.note` holds such records
  ([#911](https://github.com/martonpaulo/ink-tools/issues/911)); one note with several text boxes and
  an erased stroke waits for a device round.
- The lasso's loop stays in the page's record block after a lasso selection: a record whose
  signed role word, 44 bytes from the record's start, is -5 (ink is 5000, an eraser's motion -1,
  -2 or -4). It is no ink and the tablet draws none of it; the public sample
  `erase-n5-20260016-all-mechanisms.note` holds two after its nine strokes. The pen word names the
  lasso there too, but an older firmware's pen numbers name other tools, so the role decides [read
  on the Mac and compared with `snnote-swift` 1.0.0, 2026-12-02,
  [#465](https://github.com/martonpaulo/ink-tools/issues/465)].
- A shape is a record of the same layout with its own kind name and no document name: the line
  tool's `straightLine`, the geometry kinds `GEO_polygon`, `GEO_circle` and `GEO_ellipse`, and the
  star `fiveStarsSignal`, which the plugin library's `Element` gives as `TYPE_GEO` 700 (with
  `Geometry.type`) and `TYPE_FIVE_STAR` 800 (`sn-plugin-lib` 0.2.3). Its points are an ordinary
  path and its trail status is 0: a straight line has 2 points, a rectangle polygon 5 (closed) and
  a circle its outline, more than 64. A 54-page Manta note of handwriting and shapes read all
  15664 elements with none stepped over, while a reader that knew only `others`, `bitmap` and the
  text kinds failed 19 of its pages [measured on the Mac, 2026-11-27,
  [#459](https://github.com/martonpaulo/ink-tools/issues/459)]. The tablet stores a circle and an
  ellipse as a dense outline, a point about every 0.15 pixel, whatever the few numbers it was made
  from: 6767 points for a circle of radius 200, 6091 for an ellipse of radii 180 and 110, 15220 for
  one of 450 and 200, so one such record takes 124 to 294 KB of the file. A line of 2 points took 16
  KB and a rectangle under 1 KB. Points sent as whole pixels read back up to half a pixel further
  right and down through the Mac's reader (200, 300 as 200.1, 300.1; 700, 900 as 700.4, 900.4)
  [measured on five shapes inserted on the Manta through Device Link, 2026-12-16,
  [#884](https://github.com/martonpaulo/ink-tools/issues/884)].
  An ellipse inserted by path with `ellipseAngle` 0 (major radius along x, drawn wider than tall)
  reads back through `getElement` with `ellipseAngle` 90.00273895263672, so a stored 0 or about 90
  is an unturned ellipse. A modify takes the insert's convention: writing the read 90.0027 back
  drew the ellipse turned by 90° (600 by 300 drawn 300 by 600) on a closed and an open note, so the
  helper writes the read angle less 90 [measured on the Manta, 2026-11-27,
  [#463](https://github.com/martonpaulo/ink-tools/issues/463)].
- A stroke's record box is the element's `recognizeResult` (`up_left_point_x` to
  `down_right_point_y`, page pixels) in the plugin API. A modify of a closed note by path makes the
  box again from the points; `modifyPageElements` on the open note keeps the box it is sent. A stroke
  moved there with its points and outline but its old box stayed at the old place in the file, and
  the lasso then took it only with a rect that held its new place and the page's lower-right corner
  (1250 to 1910 by 1750 to 2550 for a stroke drawn at 1280, 1780 to 1920), never with one around its
  drawing or its old place. Sent with the box moved too, it was lassoed by a rect around its drawing,
  and the file box followed [measured, Manta, 2026-11-26,
  [#452](https://github.com/martonpaulo/ink-tools/issues/452)]. So `placeElement` moves the box with
  the points. The box holds the pen's width around the points, about 2 pixels on each side, so
  `placeElement` reads a rect of the box's own size as a move and shifts everything by the
  difference; mapped from the points' bounds, each move made a stroke about 4 pixels wider and
  taller [measured, Manta, 2026-12-29, [#1033](https://github.com/martonpaulo/ink-tools/issues/1033)].
- A note's file grows while the note stays open and is edited through the plugin API: 380 to 574 KB
  for each move of one stroke on a page of 528 strokes, 573,655 bytes to 21.8 MB over a round and to
  6.3 MB over ten moves. The tablet writes it small again, 573,655 to 577,723 bytes, when the note
  closes. So a pull of an open note can be much
  larger than the note [measured, Manta, 2026-12-29,
  [#1033](https://github.com/martonpaulo/ink-tools/issues/1033)].
- The number the plugin API gives an element (`getElement(path, page, num)`, `numInPage`) is kept in
  the element's record, not taken from its place in the list. On a closed note, a modify by path moves
  the record to the end of the list and keeps its number: after a shift of number 1 on a 4-stroke page,
  the file held the strokes in the order 2, 3, 4, 1, and number 1 still named the same stroke. A delete
  by path leaves a gap: after number 1 of 16 was deleted, number 1 answered «no element» and number
  16 named a stroke on the 15-record page. Neither a Device Link reinstall nor opening and closing
  the note closed the gap, and neither did a delete on the open note and a save. A stroke written
  later took the free number 1. On the open note, after a delete through the open-note calls that was
  not yet saved, number 2 still named the same stroke. The number is the 32-bit word 8 bytes after the record's trail status, the word that
  follows the arrays after the points, on every record of every fixture and on the notes edited
  in the round; on strokes of one layout that word is also 441 bytes before the record's end. So a
  reader that numbers elements by their place matches the tablet only on a page with no edit since
  its last save on the tablet, and Ink Pages reads the stored number
  [measured, Manta, 2026-11-27, [#317](https://github.com/martonpaulo/ink-tools/issues/317),
  [#471](https://github.com/martonpaulo/ink-tools/issues/471)].
- The file of a note open on the tablet holds only what the tablet saved: 16 strokes written by
  `inkctl ink write` were missing from it until another note was opened, which saves first, and a
  delete through the open-note calls left the file byte-equal. So Ink Pages' pull before a send
  cannot see a change made on the open note since its last save [measured, Manta, 2026-11-27,
  [#317](https://github.com/martonpaulo/ink-tools/issues/317)].
- Ink Pages' re-target on a closed note, after the tablet deleted a stroke: two moves made on
  the older copy, queued together, each moved the stroke the Mac had selected and no other, and the
  Mac's copy then equalled the tablet's note. When the tablet deleted the very stroke a move named,
  the older copy went beside the note as a conflict note with both moves, the note stayed as the
  tablet wrote it, and the conflict note opened on the tablet [measured, Manta, 2026-11-27,
  [#317](https://github.com/martonpaulo/ink-tools/issues/317)].
- A move of one stroke sent by the Ink Pages extension over Wi-Fi, on an open page of 528 strokes, took 849 to
  2723 ms from the drop to Synced: 10 moves in one Brave took 859 to 1675 ms, and 10 moves, each after Brave
  started again, took 849 to 2723 ms. The tablet's answer (`send`) was the largest step, 689 to 2569 ms; the
  aim took 55 to 166 ms and the backup 9 to 26 ms. While the note stayed open, its file grew by about 380 KB
  per move (573,655 bytes to 21.8 MB), and the tablet saved 577,723 bytes once another note was opened. Each
  move also made the stroke about 4 units larger, [#1033](https://github.com/martonpaulo/ink-tools/issues/1033)
  [measured, Manta, Device Link 0.2.0 beta 5, 2026-12-29, `extension/test/tablet-timing.mjs`,
  [#530](https://github.com/martonpaulo/ink-tools/issues/530)].
- A picture resized, turned a quarter or flipped through Ink Pages' write path is a new
  picture at its new frame, and the old one is deleted by the number its record stores: on a closed
  note and on an open one, each pulled or reopened note held one picture. The new picture takes a
  free number when there is one: after a turn deleted number 2, the flipped copy became number 2
  again [measured, Manta, 2026-11-27, [#326](https://github.com/martonpaulo/ink-tools/issues/326),
  [#471](https://github.com/martonpaulo/ink-tools/issues/471)].
- An element record's first words after its length are the pen type, the color and the
  thickness: `inkctl ink write` strokes read 10, 0 and 400, the stroke Real-Time Text left 4, 0
  and 200. Every record ends with two length-prefixed texts, then 17 bytes; the first text is the
  element's data, `none` for a stroke, and for a text box or a picture 20 comma-separated Base64
  fields: field 4 its frame (`x,y,width,height`), field 10 a text box's font size (`40.000000`,
  the `insert-text` default) and field 12 a text box's text or a picture's PNG file at the
  picture's own size [measured on the Mac on every record of every fixture, 2026-11-26,
  [#327](https://github.com/martonpaulo/ink-tools/issues/327)]. Only black (color 0) is seen; the
  color of a gray pen waits for a device round.
- The Mac writes a text box, a picture, a Heading band and a keyword as real elements with the
  values of the tablet's own records; a written picture and band equal the tablet's records byte
  for byte. A Heading band is drawn into the main layer in its style's band and ink tones, and its
  record names the strokes it covers [measured on the Mac on the fixtures, 2026-11-29,
  [#649](https://github.com/martonpaulo/ink-tools/issues/649);
  [the format notes](research/2026-11-note-format.md#element-records) give every value]. Whether
  the tablet lassoes and deletes them, and keeps the band and the text box's look after a redraw,
  waits for a device round.
- A picture's PNG in a saved note is a whole PNG file, most often stored twice in the record (two
  Base64 fields), always 8-bit grayscale: 186 PNGs (54 different) in 28 different notes pulled
  from tablets, of sizes from 153 x 135 to 1745 x 1413. An Image Editing result is stored as its own PNG, a new record
  beside the old one: on `Regress 524 2026-11-27.note`, Lasso Actions' 200 x 133 apple (8875
  bytes) and its Invert result (2454 bytes, 200 x 133), and the same apple has the same bytes in
  another note [measured on the Mac, 2026-11-27,
  [#522](https://github.com/martonpaulo/ink-tools/issues/522)]. So a plugin that can read the
  saved `.note` can take a picture's own pixels from it, without the ink a lasso preview draws in;
  Image Editing does so for a picture with ink over it that it never edited (plugin-files'
  `NotePictures.java`, registry `notefile.picture-png`).
  A plugin can read a saved `.note` in `Note/` with File read: Probe's `FileUtils.getFileMD5` of
  `Note/Tests/Image 522 2026-11-27.note` equalled the tablet's own `md5sum`, with no refusal and no
  whitelist line in the log. A 1920 x 2560 PNG Ink Pages inserted is not stored at its source
  size: the note keeps it scaled to its placed rect, 800 x 1067, 8-bit gray [measured on the
  Manta, firmware 2559, 2026-11-27, `inkctl note digest` and the note pulled to the Mac,
  [#522](https://github.com/martonpaulo/ink-tools/issues/522)].
- Mac OCR with Apple Vision, against the tablet's recognition of the same 25 handwriting pages:
  [`research/2026-11-handwriting-ocr.md`](research/2026-11-handwriting-ocr.md).

## Network and ADB

- The lasso tool takes the pen only: a loop drawn with `input motionevent` (touch) or
  `input stylus motionevent` selects nothing, and `sendevent` to the `Wacom-pen` node
  (`/dev/input/event7`) is refused (`Permission denied`, SELinux) [measured, 2026-11-16, Manta,
  [#148](https://github.com/martonpaulo/ink-tools/issues/148)]. Once a lasso exists, `inkctl click` presses its toolbar and every «⋯» row.
- NOTE reads the touch devices itself, not through Android's input path, so `input swipe` and
  `input tap` on the page (and so an accessibility service's `dispatchGesture` [inference]) never
  turn a page or open a menu, while a tap on a toolbar button works; `sendevent` to the touch
  (`fts_ts`), strip (`fts_slide_ts`) and strip-key (`ratta-slide`) devices is refused too. The strip
  sends keys F13 to F30, which `input keyevent` does not act on. Every gesture, what it does and
  where it is configured: [`research/2026-12-gestures.md`](research/2026-12-gestures.md) [measured,
  2026-12-14, Manta, [#674](https://github.com/martonpaulo/ink-tools/issues/674)].
  A plugin's `lassoElements(rect)` does lasso with no pen (see Plugins), so a helper plugin button
  is the route an agent has.
- The helper route, timed through Probe's «Run Command» [measured, 2026-11-26, Manta, Ink Tools
  Probe 0.0.2 beta 11, [#148](https://github.com/martonpaulo/ink-tools/issues/148)]:
  - `inkctl ink write` of one word: 8 strokes, 289 points, `insertStrokes` 1136 ms, 14.3 s per command.
  - `inkctl lasso last-insert`: `lassoLast` 202 ms, 10.7 s per command. `inkctl lasso rect` around
    the written word: 8 trails lassoed in 149 ms, 11.0 s per command. Both show the lasso toolbar.
  - A `lasso rect` over a place with nothing in it answered, in about 40 ms, the previous lasso's
    counts (`bitmapNum: 1`, `trailNum: 8`), with the old selection still on screen [measured, three
    times, Manta, 2026-11-26, [#325](https://github.com/martonpaulo/ink-tools/issues/325)]. So
    Probe refuses a `lassoElements` that does not answer `true` and reads no counts after it.
  - With a word already lassoed, a `lasso rect` around another word printed the new word's counts,
    but `getLassoRect` still answered the first word's box and a lasso row press acted on the first
    word; a tap on the note toolbar's pen tool (58, 212) before the lasso cleared it [measured,
    Manta, tablet shift 31, 2026-11-29, [#646](https://github.com/martonpaulo/ink-tools/issues/646)]. So `lasso rect` clears a held lasso
    first and reads the lasso back.
  - Each plugin install restarts the plugin host, which turns a plugin's pen recorder off: the
    next `ink record stop` found no recording [measured, Manta, tablet shift 31, 2026-11-29,
    [#647](https://github.com/martonpaulo/ink-tools/issues/647)].
  - `inkctl lasso rows` read 21 rows in 39.6 s; `inkctl lasso press` took 32.9 s the first time and
    10.4 s the second.
  - So most of a command's time is outside the plugin call: inkctl's push, press and log read.
  - The rect goes through the plugin API, never through touch input, so the tool selected on the
    toolbar does not matter: with the pen tool selected, `lasso rect` selected the text box under
    the rect and drew no ink. No pen-tool refusal is needed.
  - Recognition reads strokes a plugin inserted: «maçã» written by `ink write` read as «maga» with
    the `en_US` recognition language and as «maçã» with `pt_BR`.
  - A command file in `MyStyle/Probe/` was uploaded to Supernote Cloud within 2 s of each command;
    the channel now lives in Probe's folder of the hidden `.data/plugin/`, and Probe removes its old
    files from `MyStyle/Probe/` at start, with `FILE:DELETE` granted ([#22](https://github.com/martonpaulo/ink-tools/issues/22)).
- Pen replay ([#298](https://github.com/martonpaulo/ink-tools/issues/298)): a stroke a plugin
  inserts with `insertPageElements` (as `inkctl ink write` does) raises no `event_pen_up`, so no
  conversion or shape starts from it [observed device behavior, device rounds of
  [#305](https://github.com/martonpaulo/ink-tools/issues/305)]. So a pen-driven plugin records the
  real pen once and replays it itself: sn-adapter's `onPenUp` and `onMotion` keep the plugin's
  listeners in one tap, and a replay inserts each recorded stroke with `createElement` and
  `insertPageElements`, then hands the new element to those listeners, with the recorded gaps and
  stroke times (registry `pen.replay-route`, level 1). A recording can hold a pen-up after a motion of the
  next stroke, with an earlier time, as the stroke is read first (three of four tapes, Manta, 2026-12-13);
  the replay puts the events in order of time. `inkctl ink record start|stop` and
  `inkctl ink replay FILE --plugin smart-pen` drive it through the plugin's action channel. It tests
  the plugin's logic, not the host's pen delivery, so one real-pen smoke per release stays. A replay
  saves the note after each pen-up's insert and before the listeners run, as an inserted stroke
  stays out of the file until a save; with no module on, it inserts and saves the strokes as plain
  ink. Smart Shapes took a replayed held circle and square, which the lasso delete then left on the
  page (see Plugins, [#477](https://github.com/martonpaulo/ink-tools/issues/477)) [measured, Manta,
  2026-11-27]. Real-Time Text took a replayed five-stroke «hola» in its mode, with no Smart Pen view
  open: 4 characters, and the text box alone stayed after a close and reopen [measured, Manta,
  2026-11-27]. A replay hung at `getCurrentPageNum` after Smart Pen's Settings view was opened from
  the Settings app: PluginHost kept `com.ratta.settings` as its note app (`getNoteAppPkgName`) after
  the view closed and a note opened, until PluginHost was restarted (`am force-stop
  com.ratta.supernote.pluginhost`) [measured, Manta, 2026-11-27]. `adb shell input stylus
  motionevent` does reach a plugin's own React Native view: in Image Editing's editor, a `DOWN`, a
  few `MOVE`s and an `UP` inside the `editor-canvas` bounds (screen pixels, from `inkctl snapshot`)
  drew Crop's dots and enabled its Crop button, and erased a band to white in Erase; Crop then
  took 689 ms and Erase's Done 638 ms. A stroke that starts outside the canvas draws nothing. So
  `inkctl stroke X,Y X,Y ...` draws Crop and Erase marks with no replay: it reads the canvas bounds
  from the screen and refuses a stroke that starts outside them; the lasso still takes the real pen only
  [measured, Manta, tablet shift 36, 2026-11-29, [#298](https://github.com/martonpaulo/ink-tools/issues/298)].
- USB ADB needs Sideloading on; Wi-Fi ADB is turned on over the cable (`inkctl wifi on`) and off
  with `inkctl wifi off` [measured]. With the tablet's Wi-Fi off (`adb -d shell svc wifi disable`),
  `adb -d` still answers over the cable [measured, 2026-11-16,
  [#171](https://github.com/martonpaulo/ink-tools/issues/171)]. Since that change inkctl sends every
  call over the cable when `adb devices` lists one authorized USB tablet, and over Wi-Fi ADB
  otherwise; `inkctl status` names the link [source]. Before it, inkctl reached the tablet over
  Wi-Fi only and lost it with the tablet's Wi-Fi off [measured, 2026-11-16].
- The note app takes the `page` extra of `am start` (from 0) only for a note it has not opened
  before: a note opened before reopens at its last page and the extra is ignored, while a plugin's
  `PluginCommAPI.jumpToPage(page)` (from 0) moves to the page [measured, 2026-11-17, Manta,
  [#220](https://github.com/martonpaulo/ink-tools/issues/220)]. So `inkctl note open --page` and
  `inkctl fixture` move with the Probe's `jumpToPage`. Probe's `getCurrentPageNum` read right after
  the jump is not the shown page: it was often the page before the jump, and stayed at 8 on page 10
  [measured, 2026-11-25, Manta, [#220](https://github.com/martonpaulo/ink-tools/issues/220)]. They prove the page from the note's page counter «N / total»
  in the `tv_button` text instead, read up to 6 times; that counter's text is [unverified] on the
  tablet until the next device round.
- After a tablet restart, `inkctl status` fails with exit 3 and names the USB route
  (`adb tcpip 5555`); `inkctl wifi on` over the cable restores it [measured, 2026-11-16,
  [#1](https://github.com/martonpaulo/ink-tools/issues/1)]. USB ADB came back authorized, with no prompt, about 20 s after power-on, and Wi-Fi
  ADB was off (`service.adb.tcp.port` empty, `settings global adb_wifi_enabled` 0). For a few
  seconds after `inkctl wifi on`, `adb -s <serial>` over USB answers «device not found» while adbd
  restarts in TCP mode [measured, 2026-11-17, [#1](https://github.com/martonpaulo/ink-tools/issues/1), [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- Android 11's Wireless debugging (`settings put global adb_wifi_enabled 1`, Developer options on)
  works on the Manta but does not survive a restart: at boot adbd logs `persist.adb.tls_server.enable
  changed to 0` and `adb wifi stopped`, and `adb_wifi_enabled` reads 0. Turning it on asks once per
  Wi-Fi network («Allow wireless debugging on this network?», with «Always allow on this network»
  unchecked by default); once that box is checked, the setting turns on with no dialog. Its port is
  new each time (40231, then 43029) and the Mac finds it with `adb mdns services`
  (`_adb-tls-connect._tcp`). `adb connect` to it worked with no pairing code, because the Manta's
  adbd requires no authentication at all (`ro.adb.secure` 0, adbd logs `authentication not
  required`) [measured, 2026-11-25, Manta, firmware Chauvet.E103.2610191001.2559,
  [#1](https://github.com/martonpaulo/ink-tools/issues/1)].
- Android trusts Wireless debugging per access point (BSSID), not per network name: a network with
  several access points asks «Allow wireless debugging on this network?» once on each. `adb usb`
  closes only port 5555; Wireless debugging keeps its own port and its `_adb-tls-connect._tcp`
  announcement until `settings put global adb_wifi_enabled 0`, which turns it off [measured,
  2026-12-28, Manta, firmware Chauvet.E103.2612031001.2605,
  [#1030](https://github.com/martonpaulo/ink-tools/issues/1030)].
- The tablet sleeps between long steps (`dumpsys power` shows `mWakefulness=Asleep`), and a press
  then does nothing; `input keyevent 224` (WAKEUP) before a step wakes it [measured, 2026-11-17,
  [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- The cover sensor puts the tablet to sleep with no command: twice in one tablet lane shift the log
  read `hall … suspend` and `GO_TO_SLEEP_REASON_SLEEP_BUTTON`, and a screen capture while asleep is
  all black [measured, Manta, tablet shift 33, 2026-11-29]. No setting turns the sensor off:
  `/system/usr/keylayout/hall-key.kl` maps key 142 to `SLEEP` and 143 to `WAKEUP` [measured, tablet
  shift 34, 2026-11-29]. So it is no lane setup step: `KEYCODE_WAKEUP` before each action works
  around it, which inkctl's actions and `inkctl screen` send when the power state is not Awake.
- `adb shell logcat -c` did not always clear the buffer before the next read, and `logcat -d -T
  '<MM-dd HH:mm:ss.000>'` with the device's own time printed no line in a script; reading the whole
  buffer and filtering by text worked [measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- `adb shell content query` columns can hold commas, so a row is parsed safely only with a
  projection that puts the free-text column last; `content update --bind <column>:n:` writes NULL
  (the `n` type) [measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)].
- Two ways to put a selection on the page without the pen, for a round: a text received by Relay
  lands as a lassoed text box, and a sticker from the built-in Sticker plugin lands as lassoed
  strokes in the «pasted» state. Neither is a lassoed handwritten word or picture [measured,
  2026-11-16].
- With `wifi_sleep_policy` at `2`, the tablet kept answering while asleep for 15 minutes and lost
  1% battery [measured, `cli/inkctl/README.md`].
