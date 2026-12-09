# Security

- Don't commit API keys. `.env` is gitignored; only `.env.example` is meant to be shared.
- `.audit/` holds your audit runs. Look through it before sharing it.
- The crawler only talks to public hosts: private, loopback and link-local addresses are refused
  (including DNS results), every redirect hop is re-checked, and response bodies are size-capped.
- Run ids are validated before touching the filesystem (no path traversal).
- To report a vulnerability, use the repository's Security tab ("Report a vulnerability", GitHub
  private reporting) instead of opening a public issue.
