"""The limits of one edit request to Device Link's helper, and its examples: one file, many readers (#894).

`registry/edit-requests.json` is the one owner of the limits (`operations`, `elements`, `text`,
`keyword`, `requestBytes`), of the sentence a refusal says, of which side checks which limit, and of
the example requests, valid and invalid, that every side's tests run. scripts/registry.py checks it
with `problems` and writes, with `outputs`, one copy for each side that cannot read it at run time:

- Device Link's TypeScript (`EDIT_LIMITS`), which `operations.ts` reads;
- Device Link's Java (`EditLimits.REQUEST_BYTES`), which `TextFiles` reads, and a table of each
  example's request-file size for its JVM test, since that test has no JSON parser;
- Ink Pages' Swift (`EditLimit`), for the native and the WebAssembly build;
- inkctl's block between `BLOCK_START` and `BLOCK_END` (`EDIT_LIMITS`);
- the extension's `edit-limits.js` (`EDIT_LIMITS`).

The tests read the examples from the file itself. Without the file, a test root of registry.py,
nothing is written.
"""
import json

CONTRACT = "registry/edit-requests.json"
ISSUE = 894
HEADER = "Written by scripts/registry.py from %s (#%d); never edit it by hand." % (CONTRACT, ISSUE)
BLOCK_START = "# BEGIN edit requests: " + HEADER
BLOCK_END = "# END edit requests"
LIMITS = ("operations", "elements", "text", "keyword", "requestBytes")
SIDES = ("device-link", "device-link-native", "ink-pages", "inkctl", "extension")
PLACES = ("{most}", "{count}", "{operation}")

TYPESCRIPT = "plugins/device-link/src/editor/editLimits.generated.ts"
JAVA = "plugins/device-link/native/src/com/relay/localsend/EditLimits.java"
JAVA_EXAMPLES = "plugins/device-link/native/tests/com/relay/localsend/EditExamples.java"
JAVA_PACKAGE = "com.relay.localsend"
SWIFT = "apps/ink-pages/Sources/InkPagesKit/EditLimit.swift"
PYTHON = "cli/inkctl/src/inkctl"
JAVASCRIPT = "apps/ink-pages/extension/edit-limits.js"
# shortcut: inkctl's envelope around a request, as `locked_action` writes it, with the longest id and
# time; an example sits far from the limit, so a few bytes more or less never change its verdict.
# Upgrade: read inkctl's own writer if an example ever has to sit at the limit.
ENVELOPE = {"id": "0" * 32, "action": "edit", "at": 1_000_000_000_000_000}


def problems(contract):
    """[message] for each way the contract breaks its shape; empty when it is sound."""
    found = []
    limits = contract.get("limits")
    if not isinstance(limits, dict) or sorted(limits) != sorted(LIMITS):
        return ["%s: limits must be exactly %s" % (CONTRACT, ", ".join(LIMITS))]
    for name, limit in limits.items():
        most = limit.get("most") if isinstance(limit, dict) else None
        sentence = limit.get("sentence") if isinstance(limit, dict) else None
        if not isinstance(most, int) or isinstance(most, bool) or most < 1:
            found.append("%s: limit %s needs a whole number most from 1" % (CONTRACT, name))
        if not isinstance(sentence, str) or "{most}" not in sentence:
            found.append("%s: limit %s needs a sentence that names {most}" % (CONTRACT, name))
        elif any(word.startswith("{") and word not in PLACES for word in _places(sentence)):
            found.append("%s: limit %s's sentence fills only %s" % (CONTRACT, name, ", ".join(PLACES)))
    sides = contract.get("sides")
    if not isinstance(sides, dict) or sorted(sides) != sorted(SIDES):
        return found + ["%s: sides must be exactly %s" % (CONTRACT, ", ".join(SIDES))]
    for name, side in sides.items():
        checks = side.get("checks") if isinstance(side, dict) else None
        if not isinstance(checks, list) or not checks or not set(checks) <= set(LIMITS) or len(set(checks)) != len(checks):
            found.append("%s: side %s needs a list of checks, each a limit once" % (CONTRACT, name))
    examples = contract.get("examples")
    if not isinstance(examples, list) or not examples:
        return found + ["%s: examples must be a list" % CONTRACT]
    names = [example.get("name") for example in examples if isinstance(example, dict)]
    for example in examples:
        request = example.get("request") if isinstance(example, dict) else None
        name = example.get("name") if isinstance(example, dict) else None
        if not isinstance(name, str) or not name or names.count(name) > 1:
            found.append("%s: every example needs a name of its own" % CONTRACT)
            continue
        if example.get("refusedFor") is not None and example["refusedFor"] not in LIMITS:
            found.append("%s: example «%s» is refused for an unknown limit" % (CONTRACT, name))
        if not isinstance(request, dict) or not isinstance(request.get("path"), str) or not isinstance(request.get("ops"), list):
            found.append("%s: example «%s» needs a request with a path and a list of ops" % (CONTRACT, name))
    covered = {example.get("refusedFor") for example in examples if isinstance(example, dict)}
    for name in LIMITS:
        if name not in covered:
            found.append("%s: no example is refused for %s" % (CONTRACT, name))
    if None not in covered:
        found.append("%s: no example is taken by every side" % CONTRACT)
    return found


def _places(sentence):
    return ["{" + part.split("}", 1)[0] + "}" for part in sentence.split("{")[1:]]


def request_file_bytes(request):
    """The bytes of the request file inkctl writes for `request`, as `locked_action` writes it."""
    envelope = dict(ENVELOPE, args=dict(request, shown=False))
    return len(json.dumps(envelope).encode("utf-8"))


def checked(contract, side):
    """The limits `side` checks, in the file's order of limits."""
    return [name for name in LIMITS if name in contract["sides"][side]["checks"]]


def upper_snake(name):
    return "".join("_" + letter if letter.isupper() else letter.upper() for letter in name)


def typescript(contract):
    values = ", ".join("%s: %d" % (name, contract["limits"][name]["most"]) for name in checked(contract, "device-link"))
    return (
        "// %s\n"
        "/** The most one edit request to the helper holds, for the limits the helper checks. */\n"
        "export const EDIT_LIMITS = {%s} as const;\n" % (HEADER, values)
    )


def java(contract):
    lines = ["// %s" % HEADER, "package %s;" % JAVA_PACKAGE, "",
             "/** The most one edit request holds, for the limits Device Link's native code checks. */",
             "public final class EditLimits {"]
    for name in checked(contract, "device-link-native"):
        counts = contract["limits"][name]["counts"]
        lines += ["  /** At most this many: %s. */" % counts,
                  "  public static final int %s = %d;" % (upper_snake(name), contract["limits"][name]["most"]), ""]
    lines += ["  private EditLimits() {}", "}", ""]
    return "\n".join(lines)


def java_examples(contract):
    native = checked(contract, "device-link-native")
    lines = ["// %s" % HEADER, "package %s;" % JAVA_PACKAGE, "",
             "/** Each example's request file as inkctl writes it: its name, bytes and whether the native reader refuses it. */",
             "final class EditExamples {",
             "  static final String[] NAMES = {"]
    examples = contract["examples"]
    lines += ["    %s," % json.dumps(example["name"]) for example in examples]
    lines += ["  };", "", "  static final int[] BYTES = {"]
    lines += ["    %d," % request_file_bytes(example["request"]) for example in examples]
    lines += ["  };", "", "  static final boolean[] REFUSED = {"]
    lines += ["    %s," % ("true" if example["refusedFor"] in native else "false") for example in examples]
    lines += ["  };", "", "  private EditExamples() {}", "}", ""]
    return "\n".join(lines)


def swift(contract):
    lines = ["// %s" % HEADER, "", "/// A limit of one edit request to Device Link's helper.",
             "public enum EditLimit: String, Sendable, CaseIterable {"]
    lines += ["    case %s" % name for name in checked(contract, "ink-pages")]
    lines += ["", "    /// The most the helper takes.", "    public var most: Int {", "        switch self {"]
    lines += ["        case .%s: %d" % (name, contract["limits"][name]["most"]) for name in checked(contract, "ink-pages")]
    lines += ["        }", "    }", "",
              "    /// The refusal's sentence, with `{most}`, `{count}` and `{operation}` to fill.",
              "    var sentence: String {", "        switch self {"]
    lines += ["        case .%s: %s" % (name, json.dumps(contract["limits"][name]["sentence"])) for name in checked(contract, "ink-pages")]
    lines += ["        }", "    }", "}", ""]
    return "\n".join(lines)


def _limit_table(contract, side, indent):
    return "".join("%s%s: {\"most\": %d, \"sentence\": %s},\n" % (
        indent, json.dumps(name), contract["limits"][name]["most"], json.dumps(contract["limits"][name]["sentence"]))
        for name in checked(contract, side))


def python(contract, current):
    start, end = current.find(BLOCK_START), current.find(BLOCK_END)
    if start < 0 or end < start:
        raise ValueError("%s: has no edit requests block between %r and %r" % (PYTHON, BLOCK_START, BLOCK_END))
    block = (BLOCK_START + "\n"
             "# The most one edit request to Device Link holds, and the sentence of its refusal (`note edit`).\n"
             "EDIT_LIMITS = {\n" + _limit_table(contract, "inkctl", "    ") + "}\n" + BLOCK_END)
    return current[:start] + block + current[end + len(BLOCK_END):]


def javascript(contract):
    body = _limit_table(contract, "extension", "  ").replace('"most"', "most").replace('"sentence"', "sentence")
    for name in LIMITS:
        body = body.replace('  "%s":' % name, "  %s:" % name)
    return ("// %s\n"
            "/** The most one edit request to the tablet's helper holds, and the sentence of its refusal. */\n"
            "export const EDIT_LIMITS = {\n%s}\n" % (HEADER, body))


def outputs(root, written):
    """{path relative to the root: text} for every copy of the contract; empty without the file.
    inkctl's text is taken from `written`, the registry's own files, when it is there, so both blocks land.

    Raises ValueError with the contract's problems, or when inkctl has no block for its copy."""
    path = root / CONTRACT
    if not path.exists():
        return {}
    try:
        contract = json.loads(path.read_text(encoding="utf-8"))
    except ValueError as error:
        raise ValueError("%s: not JSON: %s" % (CONTRACT, error))
    found = problems(contract) if isinstance(contract, dict) else ["%s: not an object" % CONTRACT]
    if found:
        raise ValueError("; ".join(found))
    inkctl = written.get(PYTHON)
    if inkctl is None and (root / PYTHON).exists():
        inkctl = (root / PYTHON).read_text(encoding="utf-8")
    copies = {
        TYPESCRIPT: typescript(contract),
        JAVA: java(contract),
        JAVA_EXAMPLES: java_examples(contract),
        SWIFT: swift(contract),
        JAVASCRIPT: javascript(contract),
    }
    if inkctl is not None:
        copies[PYTHON] = python(contract, inkctl)
    return copies
