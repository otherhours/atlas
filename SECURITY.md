# Reporting a security issue

Use a [confidential GitLab issue](https://gitlab.com/otherhours/atlas/-/work_items/new?issue%5Bconfidential%5D=true) to report a suspected vulnerability in Atlas. Sign in to GitLab and confirm **Turn on confidentiality** is checked before entering details or submitting. If the checkbox is missing or unavailable, stop and ask a maintainer for a private channel without describing the vulnerability.

Use a short, general title. In the description, include what you expected, what happened, who could be affected, and how to reproduce the problem with fictional data. Include the commit or version you ran and whether you used Node, Docker, the static demo, or Cloudflare Pages with a Worker.

Keep passwords, MFA codes and setup keys, session tokens, CI variables, database exports and real workspace records out of the report. Redact logs and screenshots before attaching them. If a credential was exposed, revoke or rotate it and describe its type without sharing the value.

## Testing and disclosure

Use a disposable workspace you control. Please keep details and proposed fixes in the confidential issue while maintainers investigate. Public issues, merge requests and commit messages can disclose a vulnerability before a fix is available.

Security fixes target the current `main` branch. If you use an older revision, include its commit hash so maintainers can determine which versions are affected.
