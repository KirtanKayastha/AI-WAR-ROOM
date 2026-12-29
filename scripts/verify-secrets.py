"""Check the Git index for common local secret files and populated credentials.

The script reports file names and pattern locations only. It never prints values.
It exits non-zero when a likely secret is tracked.
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path


SECRET_NAMES = re.compile(
    r"(^|/)(\.env(?:\..*)?|\.local|\.secrets?|secrets)(/|$)|"
    r"\.(?:pem|key|p12|pfx)$|(?:^|/)warroom\.db(?:\..*)?$",
    re.IGNORECASE,
)
ASSIGNMENT = re.compile(
    r"\b(?:api[_-]?key|secret|token|password|database_url)\b\s*[:=]\s*"
    r"(?:['\"])?([^\s,'\"}]+)",
    re.IGNORECASE,
)
URI_CREDENTIAL = re.compile(
    r"\b(?:postgres(?:ql)?|mysql|redis)://[^\s:/]+:[^\s@]+@", re.IGNORECASE
)
PLACEHOLDERS = {"", "changeme", "change-me", "your-value", "your_password"}


def git_files() -> list[str]:
    result = subprocess.run(
        ["git", "ls-files"], check=True, capture_output=True, text=True
    )
    return [line for line in result.stdout.splitlines() if line]


def main() -> int:
    files = git_files()
    findings: list[str] = []
    for name in files:
        if SECRET_NAMES.search(name) and not name.endswith(".env.example"):
            findings.append(f"tracked secret-like path: {name}")
            continue
        path = Path(name)
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        for match in ASSIGNMENT.finditer(text):
            value = match.group(1).strip().strip("'\"")
            if value.lower() not in PLACEHOLDERS and not value.startswith("${"):
                line = text.count("\n", 0, match.start()) + 1
                findings.append(f"populated credential assignment: {name}:{line}")
        if URI_CREDENTIAL.search(text):
            findings.append(f"credential-bearing database URI: {name}")
    if findings:
        print("Secret verification failed")
        for finding in sorted(set(findings)):
            print(finding)
        return 1
    print(f"Secret verification passed for {len(files)} tracked file(s)")
    print("No secret-like paths or populated credential assignments were found")
    return 0


if __name__ == "__main__":
    sys.exit(main())
