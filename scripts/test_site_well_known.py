"""The site's security.txt and build.txt follow Workbench's url-standard.md (#783).

`site/.well-known/security.txt` names the contact address the privacy page shows, a policy that
exists, and its own canonical address; the deploy adds `Expires`, as RFC 9116 wants it under a year
ahead and the weekly run moves it forward. The deploy also writes `build.txt` with the deployed
commit and reads it back from the live site. The upload must keep dot folders, or `/.well-known/`
never reaches the site: actions/upload-pages-artifact drops them by default.
"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
WORKFLOW = ROOT / ".github/workflows/validate-site.yml"
REPOSITORY = "https://github.com/martonpaulo/ink-tools/blob/main/"


def fields(text: str) -> dict[str, str]:
    """{name: value} of a security.txt, one field per line; a repeated name fails the test."""
    found: dict[str, str] = {}
    for line in text.splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        name, sep, value = line.partition(":")
        assert sep, f"not a field: {line!r}"
        assert name not in found, f"field {name} given twice"
        found[name] = value.strip()
    return found


class SecurityTxtTest(unittest.TestCase):
    def setUp(self) -> None:
        self.host = (SITE / "CNAME").read_text(encoding="utf-8").strip()
        self.fields = fields((SITE / ".well-known/security.txt").read_text(encoding="utf-8"))

    def test_contact_is_the_privacy_page_address(self) -> None:
        privacy = (SITE / "privacy/index.html").read_text(encoding="utf-8")
        addresses = set(re.findall(r'href="mailto:([^"]+)"', privacy))
        self.assertEqual(len(addresses), 1, addresses)
        self.assertEqual(self.fields.get("Contact"), f"mailto:{addresses.pop()}")

    def test_policy_names_a_file_of_this_repository(self) -> None:
        policy = self.fields.get("Policy", "")
        self.assertTrue(policy.startswith(REPOSITORY), policy)
        self.assertTrue((ROOT / policy.removeprefix(REPOSITORY)).is_file(), policy)

    def test_canonical_is_its_own_address(self) -> None:
        self.assertEqual(self.fields.get("Canonical"), f"https://{self.host}/.well-known/security.txt")

    def test_expires_is_left_to_the_deploy(self) -> None:
        self.assertNotIn("Expires", self.fields)


class DeployTest(unittest.TestCase):
    def setUp(self) -> None:
        self.workflow = WORKFLOW.read_text(encoding="utf-8")
        self.host = (SITE / "CNAME").read_text(encoding="utf-8").strip()

    def test_the_staged_copy_gets_the_build_and_the_expiry(self) -> None:
        self.assertIn('"$GITHUB_SHA" > "$RUNNER_TEMP/site/build.txt"', self.workflow)
        self.assertIn('+Expires: ', self.workflow)
        self.assertIn('>> "$RUNNER_TEMP/site/.well-known/security.txt"', self.workflow)

    def test_the_upload_keeps_dot_folders(self) -> None:
        # A walk over the step's lines, not a regex: a nested repeat backtracks for minutes on a miss.
        lines = self.workflow.splitlines()
        start = next(i for i, line in enumerate(lines) if "upload-pages-artifact@" in line)
        indent = len(lines[start]) - len(lines[start].lstrip(" "))
        step = []
        for line in lines[start + 1:]:
            if line.strip() and len(line) - len(line.lstrip(" ")) <= indent:
                break
            step.append(line.strip())
        self.assertIn("include-hidden-files: true", step)

    def test_the_deploy_reads_the_build_back(self) -> None:
        self.assertIn(f"live_build_check.py https://{self.host}/build.txt \"$GITHUB_SHA\"", self.workflow)
        self.assertTrue((ROOT / "scripts/live_build_check.py").is_file())


if __name__ == "__main__":
    unittest.main()
