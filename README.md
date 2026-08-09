
# GitHub Stats SVG

Self-hosted GitHub profile statistics served as **dynamically generated SVG images** from a
Next.js (App Router) backend — a drop-in replacement for third-party badge services
(`github-readme-stats`, `github-profile-trophy`, `snk`, `streak-stats`) in a GitHub profile README.

- ✅ No frontend needed — every endpoint returns `Content-Type: image/svg+xml`
- ✅ Deployable to Vercel as serverless functions (zero config)
- ✅ Uses the GitHub **GraphQL** API (contribution data) and **REST** API (repos / languages)
- ✅ 10-minute cache on every response (`Cache-Control: public, max-age=600, s-maxage=600, stale-while-revalidate`)
- ✅ Graceful fallback SVG (`Unable to load stats`) when the API fails or the token is invalid — never a 500, and errors are never cached
- ✅ Light + dark themes (dark matches GitHub's palette: bg `#0d1117`, accent `#58a6ff`, text `#8b949e`)
- ✅ Data fetching (`lib/github/*`) is separated from SVG rendering (`lib/svg/*`)

---

## 1. Environment variables

Copy `.env.example` to `.env` and set your token:

```bash
cp .env.example .env
```

| Variable        | Required | Description                                                                                              |
| --------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`  | ✅ yes   | GitHub Personal Access Token (classic). Create one at https://github.com/settings/tokens — no scopes are needed for public data (GraphQL requires a token). Add the `repo` scope if you want private repos included for your own username. |

> ⚠️ The token is only ever read server-side (`process.env.GITHUB_TOKEN`) — it is never exposed
> to the client.

### Locally

```bash
npm install
npm run dev          # uses .env automatically (Next loads it)
```

Test an endpoint: http://localhost:3000/api/stats?username=octocat&theme=dark

### On Vercel

1. Push this repo to GitHub.
2. Import it in https://vercel.com/new (framework auto-detected: Next.js).
3. **Project → Settings → Environment Variables** → add `GITHUB_TOKEN` (production + preview).
4. Deploy. You'll get a URL like `https://github-stats-xxxx.vercel.app`.

> If you have many repos, `/api/top-langs` can take a few seconds (it fans out one request per
> repo, capped at 150). If it times out, raise the function max duration in
> Vercel → Project → Settings → Functions.

---

## 2. Endpoints

All endpoints accept `?username=...` and `?theme=dark|light` (`github-dark` / `github_light` etc.
also work; anything without "light" falls back to dark). Success responses are cached for 10 minutes;

### `/api/stats`

GitHub-readme-stats style card.

| Param      | Default | Description                                                        |
| ---------- | ------- | ------------------------------------------------------------------ |
| `username` | —       | **required**                                                       |
| `theme`    | `dark`  | `dark` or `light`                                                  |
| `hide`     | —       | comma list: `stars,commits,prs,issues,contributed,rank`            |

All-time commits are computed by looping GraphQL `contributionsCollection` across **every year
since account creation** (not just the last year). Stars are summed across all owned, non-fork
repos (paginated). Rank is a percentile computed from commits + stars + PRs + issues + contributed
repos, similar to github-readme-stats.

```
https://your-app.vercel.app/api/stats?username=octocat&theme=dark
https://your-app.vercel.app/api/stats?username=octocat&theme=light&hide=rank,issues
```

### `/api/top-langs`

Language share by bytes of code across the user's repos (REST `/users/{u}/repos` →
`/repos/{o}/{r}/languages`, aggregated).

| Param         | Default | Description                                   |
| ------------- | ------- | --------------------------------------------- |
| `username`    | —       | **required**                                  |
| `theme`       | `dark`  | `dark` or `light`                             |
| `langs_count` | `6`     | how many languages to show (1–12)             |
| `hide`        | —       | comma list of language names to exclude       |

```
https://your-app.vercel.app/api/top-langs?username=octocat&theme=dark&langs_count=6
```

### `/api/streak`

Current streak, longest streak, and all-time total contributions (all years).

| Param      | Default | Description       |
| ---------- | ------- | ----------------- |
| `username` | —       | **required**      |
| `theme`    | `dark`  | `dark` or `light` |

```
https://your-app.vercel.app/api/streak?username=octocat&theme=dark
```

### `/api/activity-graph`

Area chart of daily contributions over a trailing window.

| Param      | Default | Description              |
| ---------- | ------- | ------------------------ |
| `username` | —       | **required**             |
| `theme`    | `dark`  | `dark` or `light`        |
| `days`     | `31`    | window size (7–365)      |

```
https://your-app.vercel.app/api/activity-graph?username=octocat&theme=dark&days=90
```

### `/api/trophy`

Tiered achievement trophies (Commits, PRs, Issues, Stars, Repositories, Followers) with
Bronze / Silver / Gold / Platinum / Secret tiers, replicating ryo-ma/github-profile-trophy's
concept server-side per request.

| Param      | Default | Description                          |
| ---------- | ------- | ------------------------------------ |
| `username` | —       | **required**                         |
| `theme`    | `dark`  | `dark` or `light`                    |
| `column`   | `6`     | trophies per row (1–12)              |

```
https://your-app.vercel.app/api/trophy?username=octocat&theme=dark&column=3
```

### `/api/snake`

Animated SVG "snake" that eats its way through the contribution calendar grid (last 365 days).
The snake does a full-coverage boustrophedon (lawnmower) sweep — alternating up/down each
column — so **every** contribution cell is visited and flipped to the blocked/"eaten" color each
lap. Uses pure CSS keyframe animation (`translate` + `fill` keyframes), so it animates in a plain
`<img>` tag and inside GitHub READMEs.

| Param      | Default | Description                                  |
| ---------- | ------- | -------------------------------------------- |
| `username` | —       | **required**                                 |
| `theme`    | `dark`  | `dark` or `light`                            |
| `speed`    | `15`    | seconds for one full lap (6–60)              |
| `scale`    | `1`     | whole-card scale (0.3–1.5; <1 shrinks)        |

```
https://your-app.vercel.app/api/snake?username=octocat&theme=dark&speed=20
```

---

## 3. Example usage in a profile README

> ⚠️ Always give each `<img>` a fixed pixel `width` matching the card's design size.
> Without one (or with `width="100%"`), GitHub can stretch the SVG to fill the
> content column. GitHub's markdown still shrinks images on mobile, so fixed
> widths are safe.

```html
<img width="470" src="https://your-app.vercel.app/api/stats?username=octocat&theme=dark" />
<img width="380" src="https://your-app.vercel.app/api/top-langs?username=octocat&theme=dark" />
<img width="440" src="https://your-app.vercel.app/api/streak?username=octocat&theme=dark" />
<img width="760" src="https://your-app.vercel.app/api/activity-graph?username=octocat&theme=dark&days=90" />
<img width="900" src="https://your-app.vercel.app/api/trophy?username=octocat&theme=dark&column=6" />
<img width="813" src="https://your-app.vercel.app/api/snake?username=octocat&theme=dark" />
```

(Widths above are each card's actual design width: stats 470, top-langs 380,
streak 440, activity-graph 760, trophy 900 at `column=6` (PAD*2 + cols*132 +
(cols-1)*12), snake ~813 at the default `scale=1` (month/day labels widen it).)

---

## 4. Project structure

```
.
├── src/app/
│   ├── layout.tsx / page.tsx        # minimal homepage (optional)
│   └── api/
│       ├── stats/route.ts
│       ├── top-langs/route.ts
│       ├── streak/route.ts
│       ├── activity-graph/route.ts
│       ├── trophy/route.ts
│       └── snake/route.ts
├── lib/
│   ├── github/                      # DATA: GitHub API fetching + math
│   │   ├── client.ts                #   GraphQL/REST client, rate-limit logging, pagination
│   │   ├── stats.ts                 #   stars, all-time commits, PRs, issues, contributed repos
│   │   ├── streak.ts                #   contribution calendars + streak math
│   │   ├── activity.ts              #   daily counts over a trailing window
│   │   ├── languages.ts             #   byte aggregation per language
│   │   ├── trophy.ts                #   trophy metrics + tier thresholds
│   │   └── snake.ts                 #   normalized 365-day contribution grid
│   ├── svg/                         # PRESENTATION: SVG renderers per card
│   │   ├── themes.ts                #   dark/light palettes
│   │   ├── icons.ts / card.ts       #   shared helpers
│   │   ├── statsCard.ts
│   │   ├── topLangsCard.ts
│   │   ├── streakCard.ts
│   │   ├── activityGraphCard.ts
│   │   ├── trophyCard.ts
│   │   └── snakeCard.ts
│   ├── rank.ts                      # percentile/rank calculation
│   ├── cache.ts                     # in-memory TTL cache (warm instances)
│   ├── response.ts                  # shared Cache-Control + content-type
│   └── utils.ts
├── .env.example
├── next.config.mjs
└── package.json
```

## 5. Notes & rate limits

- Every success response is cached for 10 minutes (`s-maxage=600`), which keeps GitHub API usage low:
  at most ~12 requests per user per hour (or 1 fan-out of repo-language calls for `/api/top-langs`).
- Error/fallback responses use `Cache-Control: no-store`, so a transient GitHub API failure
  (e.g. rate limit) never pins an error card on the CDN/browser for long.
- Remaining rate limit is logged per request (`x-ratelimit-remaining`) in the function logs —
  useful for debugging on Vercel (Runtime Logs).
- Contribution days are UTC (GitHub's calendar convention), so "today" follows UTC.
- If a username doesn't exist, the token is missing, or the API is rate-limited, the endpoint
  returns a 200 SVG saying **"Unable to load stats"** instead of crashing.
