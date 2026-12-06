"""GitHub: zuletzt bearbeitete Repos mit letztem Commit.

Ohne Token nur öffentliche Repos (60 Abrufe pro Stunde, reicht durch den
Cache von 10 Minuten). Mit einem Fine-grained Token (nur Lesen) erscheinen
auch private Repos.
"""

import os

import requests

from i18n import t

TTL = 600

USER = os.getenv("GITHUB_USER", "")
TOKEN = os.getenv("GITHUB_TOKEN", "")
COUNT = int(os.getenv("GITHUB_REPO_COUNT", "6") or 6)


def configured():
    return bool(USER or TOKEN)


def fetch():
    session = requests.Session()
    session.headers["Accept"] = "application/vnd.github+json"
    session.headers["X-GitHub-Api-Version"] = "2022-11-28"
    if TOKEN:
        session.headers["Authorization"] = f"Bearer {TOKEN}"
        url = f"https://api.github.com/user/repos?sort=pushed&affiliation=owner&per_page={COUNT}"
    else:
        url = f"https://api.github.com/users/{USER}/repos?sort=pushed&type=owner&per_page={COUNT}"

    response = session.get(url, timeout=8)
    response.raise_for_status()
    repos = []
    for repo in response.json()[:COUNT]:
        commit = {}
        try:
            commits = session.get(f"https://api.github.com/repos/{repo['full_name']}/commits?per_page=1", timeout=8)
            if commits.ok and commits.json():
                c = commits.json()[0]["commit"]
                commit = {
                    "message": (c.get("message") or "").splitlines()[0][:90],
                    "date": (c.get("committer") or {}).get("date"),
                    "author": (c.get("author") or {}).get("name"),
                }
        except requests.RequestException:
            pass
        repos.append(
            {
                "name": repo["name"],
                "private": repo.get("private", False),
                "language": repo.get("language"),
                "issues": repo.get("open_issues_count", 0),
                "stars": repo.get("stargazers_count", 0),
                "pushed": repo.get("pushed_at"),
                "commit": commit,
            }
        )
    return {"user": USER, "repos": repos}


def summarize(data):
    repos = data["repos"]
    if not repos:
        return {"state": "warn", "text": t("github.none")}
    return {"state": "ok", "text": t("github.latest", name=repos[0]["name"])}
