# The data

Everything the page is built from lives on the [`data` branch](https://github.com/wbp318/github-leaderboard/tree/data/data), replaced once a day by the [refresh workflow](../.github/workflows/refresh.yml). `npm run data` downloads it into `data/`. It is all public GitHub profile information.

## Files

### candidates.json

Who the searches found, per state.

```json
{
  "AL": { "total": 3441, "logins": ["brandonroberts", "justintadlock", "..."], "done": true, "at": 1794508428857 },
  "LA_CITIES": { "total": 0, "logins": ["..."], "done": true, "at": 1794508428857 }
}
```

- `total`: how many GitHub users list the state's full name (GitHub's own count), shown as "On GitHub" in the state table.
- `logins`: up to about 800 people found by searching the state's name and code, sorted by followers and by repositories. `LA_CITIES` holds the extra Louisiana search by town.
- `at`: when it was fetched, in milliseconds since 1970. Searches are refreshed weekly.

### profiles.json

Cheap facts about everyone found, used to place them and to pick whose contributions to look up.

```json
{ "someone": { "location": "Maine", "followers": 262, "repos": 161, "pushed": "2026-11-11T21:03:14Z", "at": 1794513485786 } }
```

- `repos`: public repositories they own. `pushed`: their most recent push to one of their own repositories.
- `null` for an account that no longer exists.
- Refreshed weekly, spread over a second week by login so the refresh does not land on one day.

### users.json

A year of contributions for the people looked up: in each state, everyone who pushed in the last year, up to 1,000, the 80 most likely to be busiest (scored by public repositories and followers) every day and the rest every week ([who is looked up](#who-is-looked-up)).

```json
{
  "someone": {
    "name": "Their Name", "location": "Maine", "followers": 262,
    "total": 41018, "commits": 5499, "prs": 479, "reviews": 1060, "issues": 0, "repos": 11, "private": 33969,
    "at": 1794516199109, "tier": "w"
  }
}
```

- `total`: the number on their contribution calendar for the last 12 months.
- `commits`, `prs`, `reviews`, `issues`, `repos`: public contributions of each kind (`repos` is repositories created).
- `private`: contributions to private repositories, counted only if they show them on their profile. For the busiest accounts GitHub cannot count this field in one query, so it is the calendar total minus the public kinds, which is how the calendar adds up.
- `tier`: `"w"` for someone looked up weekly.
- `at`: when they were last looked up. The page and the history leave out anyone not looked up in the 21 days before the newest lookup; the collector forgets people it no longer looks up once their numbers are 60 days old.

### Who added themselves

Anyone not on the leaderboard can open an [Add me](https://github.com/wbp318/github-leaderboard/issues/new?template=add-me.yml) issue. The [add-me workflow](../.github/workflows/add-me.yml) checks the issue's author (never the issue's text, so nobody can add someone else) with [scripts/add-me.mjs](../scripts/add-me.mjs): their profile location must name a US state, and they must not be a bot, a test account, or on the opt-out list. If they can be placed, it labels the issue `added`, replies with a link to their ranks, and starts a refresh.

The list of people added is the authors of issues labelled `added`; GitHub is the record, so two requests at once cannot overwrite each other. Each refresh writes that list to `data/added.txt` and looks them up along with everyone else. They are ranked among each state's sample of 80 but are not part of it, so adding yourself never changes how states compare.

### audit.md

The [placement audit](placement.md#checking-the-rules): what each rule placed, what the guards turned away, and every city accepted under a shared code.

### history.json

One record a day of what the page showed for each state, for the sparklines in the states table and the chart beside a state's tornado. It is stored in columns to stay small: the dates once, then one number a day for each state.

```json
{
  "dates": ["2026-11-13", "2026-11-15"],
  "people": { "AL": [80, 80], "AK": [80, 80], "...": [] },
  "total": { "AL": [182987, 175737], "AK": [165021, 166707], "...": [] }
}
```

- `dates`: the days with a record, oldest first. A day is the data's own refresh date (the newest lookup in users.json, in UTC), not the day the script ran, so a second refresh on the same day replaces that day's record.
- `people`: how many people the state was compared on that day (its sample of 80). `total`: their contributions. These are the states table's numbers; the average is `total / people`. `null` means no record for that state that day.
- Added by [scripts/history.mjs](../scripts/history.mjs) after each refresh that finished with data that looks whole, then saved with the rest. Builds for a push or a pull request only read it. The first refresh without a history starts it from the data it begins with, so it starts with two days.
- About 180 KB for a year of all 50 states. `npm run check:data` fails if a year of records like these would take more than 1 MB, if the arrays do not match the dates, or if the file is not well formed; having no history yet is fine. The page shows the last year.
- Each record uses the placement rules of the day it was added. `node scripts/history.mjs --backfill` rebuilds missing days, using today's rules, from the data branch's commits and their reflog. The branch is replaced each day, so only a clone that fetched it over several days has older ones.

## How it is collected

[scripts/collect.mjs](../scripts/collect.mjs) uses GitHub's search API (30 searches a minute) and GraphQL API. It saves as it goes and rerunning it fetches only what is missing or stale, so it can stop at any point. GitHub limits GraphQL by compute time as well as by points: the collector runs two or three queries at once and drops to one when GitHub pushes back, and waits for the hourly reset when the points run out. The daily run uses the workflow's own token (1,000 points an hour), which is enough because only contributions are refreshed every day.

| Setting | Default | What it does |
|---|---|---|
| `SCOPE` | every state | Only some states, such as `LA,MS,AR` |
| `PER_STATE` | 80 | People a state whose contributions are looked up every day, and used to compare states |
| `ALL_ACTIVE` | 1,000 | People a state looked up in all, the rest of them once a week |
| `NEW_MAX` | 3,000 | People never looked up before who are added in one run |
| `COLLECT_MINUTES` | 210 | After this long no more weekly lookups start; the daily ones always finish |
| `VIEWER` | wbp318 | Looked up on every run, as are people who added themselves, so a change to their profile shows on the next refresh |
| `CONTRIB_MAX_HOURS` | 20 (12 in the daily run) | When contributions count as stale |
| `PROFILE_MAX_DAYS` | 7 | When profiles count as stale |
| `SEARCH_MAX_DAYS` | 7 | When searches count as stale |

### Who is looked up

```mermaid
flowchart TD
    prof["profiles.json: everyone found"] --> pushed{"Pushed code in<br/>the last year?"}
    pushed -->|no| skip["Not looked up"]
    pushed -->|yes| rank{"Among the state's 80<br/>by repositories and followers?"}
    rank -->|yes| daily["Looked up every day<br/>tier d: the states' sample"]
    rank -->|"no, up to 1,000 a state"| weekly["Looked up once a week<br/>tier w: county views and the tornado"]
    added["The viewer and Add me people"] --> daily
```

States are compared on the same sample everywhere: the 80 people in each who pushed code in the last year and score highest on public repositories and followers. They are looked up every day. A county view needs more than that, so everyone else who pushed in the last year is looked up too, the likeliest-busiest first, up to 1,000 a state (`ALL_ACTIVE`), once a week ([src/schedule.mjs](../src/schedule.mjs)). Each of them has a weekday, worked out from their login, so about a seventh come up each day; anyone whose day was missed is made up the next run. Those extra people count only in their own state's view and its counties, never when states are compared.

People never looked up before wait for a run with room: at most 3,000 are added a run (`NEW_MAX`), so when the weekly tier grew in November 2026 from the five county states to every state, about 15,000 new people took five daily runs to fill in.

The budget, as of November 2026: about 20,900 people who pushed in the last year are placed in a state. About 4,000 are looked up every day and about 2,400 more on each weekday, 8 to a query, so about 810 contribution queries at about a point each, and the seventh of the profiles refreshed each day adds about 70 queries at about two points each. GitHub also limits the compute time a run can use, which holds the collector to about 65 people a minute, so a daily run takes about 100 minutes, and 115 on the day the searches are refreshed. Past 1,000 points the collector waits for the next hour, and after 210 minutes (`COLLECT_MINUTES`) it starts no more weekly lookups and leaves them for the next run, so a slow day finishes well inside the workflow's 300 minutes rather than failing.

## Building something new

`scripts/build.mjs` writes everything the page shows into one object in the page (`D` in [web/template.html](../web/template.html)): totals for the country, regions, divisions, states, and each state's counties with someone counted (`D.counties`, by FIPS code; Louisiana's are parishes, Alaska's boroughs), and one row a person. The county map's shapes are a separate file, `us-counties.js`, made from [web/us-counties.json](../web/us-counties.json) (by [scripts/make-geo.mjs](../scripts/make-geo.mjs)) and loaded with the page, since the map is first on it; it is cached apart from the page, which changes every day. A new view usually needs only a change to the template. The page's Content Security Policy (written at the end of the build) allows only the page's own scripts, this site's files, and GitHub avatars; anything new from another host has to be added there on purpose. If it needs something the build does not compute yet, add it to the `data` object at the end of the build.
