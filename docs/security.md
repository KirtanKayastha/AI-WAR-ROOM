# Secret verification

The repository is designed to keep local credentials out of Git. Run these
checks from the repository root before a commit.

## Files and the Git index

```powershell
git ls-files --error-unmatch .env backend/.env frontend/.env.local
git ls-files --error-unmatch .local backend/warroom.db
git check-ignore -v .env backend/.env frontend/.env.local .local/ backend/warroom.db
```

The first two commands should fail with an untracked-path error. The third command
should show the matching `.gitignore` rule for every local path.

The repository also includes a value-safe helper that scans the Git index.

```powershell
backend/.venv/Scripts/python.exe scripts/verify-secrets.py
```

## Populated credential assignments

Inspect tracked text without printing secret values. Review any match before
committing.

```powershell
git grep -n -I -E '(api[_-]?key|secret|token|password|database_url)[[:space:]]*[:=][[:space:]]*[^[:space:]]+' -- ':!docs/security.md'
git grep -n -I -E '(^|[^A-Za-z])(postgres(ql)?|mysql|redis)://[^[:space:]]+:[^[:space:]@]+@' -- ':!docs/security.md'
```

Expected placeholders such as `OWNER_PASSWORD=` in `.env.example` are safe when
they are empty. A real password, API key, token, or credential-bearing database
URL belongs only in an ignored local file or an external secret manager.

## Current workspace result

The current workspace check found no committed files because the repository has no
Git commits yet. The local `.env`, SQLite database, PostgreSQL password files, and
Playwright captures are ignored. The Docker Compose file contains no fallback
database password and requires a locally supplied `DB_PASSWORD`.

This verification does not inspect remote repositories or CI secret stores. Run
the same checks after staging and before pushing any commit.
