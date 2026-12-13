# ⚡ repo-xray

[![CI](https://github.com/5UM-4N/repo-xray/actions/workflows/ci.yml/badge.svg)](https://github.com/5UM-4N/repo-xray/actions/workflows/ci.yml)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

**Zero-backend GitHub repository architecture, health, and AI-brief analyzer.**

Paste any GitHub URL or `owner/repo` slug and get an instant X-Ray in your browser — directory size breakdown, file roles (source / tests / docs / config / CI), health checklist, top contributors, largest files, an auto-generated **Mermaid architecture diagram**, and one-click **Copy AI Brief (`.md`)**.

🔗 **Live Demo:** https://5um-4n.github.io/repo-xray/

---

## Features

- **Zero backend, zero build step** — runs 100% in the browser using the GitHub REST API.
- **1-call tree scan** — fetches `/git/trees/{branch}?recursive=1` to map directory sizes, largest files, and language stack.
- **Live Mermaid architecture diagram** — automatically generated from the repo's top directories and detected stack, with one-click copy.
- **AI-ready Markdown Brief** — copy a structured `ARCHITECTURE.md` summary for LLMs or coding agents in one click.
- **Repo health checks** — checks README, license, automated tests, CI workflows, and archive status.
- **Optional GitHub Token** — works without login for public repos (60 req/hr), or paste a token in `localStorage` for 5,000 req/hr and private repos.

## Run Locally

```bash
git clone https://github.com/5UM-4N/repo-xray.git
cd repo-xray
python3 -m http.server 8080
# Open http://localhost:8080
```

Run tests:

```bash
npm test
```

## License

MIT — see [LICENSE](LICENSE).
