# OpenArchive public API (v1)

A JSON API for published library items and the web archive (FR-28). Everything is read-only except starting a capture. No key is needed. Responses allow cross-origin requests (`Access-Control-Allow-Origin: *`), and each IP may make **120 requests per minute**; over the limit you get `429` with a `Retry-After` header.

Errors use [RFC 9457 problem details](https://www.rfc-editor.org/rfc/rfc9457) with `Content-Type: application/problem+json`:

```json
{ "type": "about:blank", "title": "Not Found", "status": 404, "detail": "No published item with this id.", "instance": "/api/v1/items/nope" }
```

## `GET /api/v1/items`

Searches and lists published items. Takes the same parameters as the search page, so any search URL on the site works here too.

| Parameter | Meaning |
| --- | --- |
| `q` | Keywords. Supports `"exact phrases"`, `-excluded` words and `OR`. Small typos are forgiven. |
| `type` | `texts`, `audio`, `video`, `images` or `software` |
| `language` | Language code, for example `en`, `ur`, `fr` |
| `license` | Licence id, for example `public-domain`, `cc0-1.0`, `cc-by-4.0`, `mit` |
| `tag` | One tag, for example `poetry` |
| `year_from`, `year_to` | Year range (inclusive) |
| `sort` | `relevance` (default with `q`), `newest` (default otherwise), `oldest`, `views`, `title` |
| `page` | Page number, from 1 |
| `limit` | Items per page, 1 to 100 (default 24) |

Example: `GET /api/v1/items?q=sonnet&type=texts&limit=2`

```json
{
  "data": [
    {
      "id": "sonnet-18-shall-i-compare-thee-to-a-summers-day-1a2b3c",
      "title": "Sonnet 18: Shall I compare thee to a summer’s day?",
      "creator": "William Shakespeare",
      "type": "texts",
      "year": 1609,
      "license": { "id": "public-domain", "name": "Public Domain", "url": "https://creativecommons.org/publicdomain/mark/1.0/" },
      "mime": "text/plain",
      "views": 412,
      "downloads": 69,
      "uploader": "admin",
      "published_at": "2026-11-27T09:00:00.000Z",
      "url": "https://your-domain/items/sonnet-18-shall-i-compare-thee-to-a-summers-day-1a2b3c",
      "download_url": "https://your-domain/items/sonnet-18-shall-i-compare-thee-to-a-summers-day-1a2b3c/download"
    }
  ],
  "meta": { "total": 1, "page": 1, "pages": 1, "limit": 2 },
  "links": { "self": "https://your-domain/api/v1/items?q=sonnet&type=texts&limit=2" }
}
```

`links.next` and `links.prev` appear when there are more pages.

## `GET /api/v1/items/{id}`

One published item. Adds `description`, `language`, `tags`, `sha256` (the file's fingerprint) and `size_bytes` to the fields above. Pending or rejected items return `404`.

To check a download, compare its SHA-256 with `sha256`:

```bash
curl -sL "$download_url" | sha256sum
```

## `GET /api/v1/snapshots?url={address}`

All archived copies of one web address, oldest first. The address is matched loosely: `http` and `https`, `www.` and a trailing `/` on the root all count as the same page.

```json
{
  "url": "https://example.org/",
  "data": [
    {
      "id": 42,
      "url": "https://example.org/",
      "captured_at": "2026-12-06T10:05:31.175Z",
      "http_status": 200,
      "title": "Example Domain",
      "size_bytes": 18734,
      "replay_url": "https://your-domain/archive/20261206100531/https://example.org/",
      "screenshot_url": "https://your-domain/replay/42/res/9f86d0…"
    }
  ],
  "meta": { "total": 1 }
}
```

## `GET /api/v1/snapshots/{id}`

One copy. Adds `final_url` (after redirects), `html_sha256` and `files`, the list of saved files with their original `url`, `sha256`, `mime` and `size_bytes`.

## `GET /api/v1/snapshots/{id}/diff?to={other id}`

Word-level comparison of the visible text of two copies of the same page (FR-21). The order of the ids does not matter.

```json
{
  "older": { "id": 41, "...": "..." },
  "newer": { "id": 42, "...": "..." },
  "summary": { "words_added": 3, "words_removed": 1, "truncated": false },
  "changes": [{ "type": "removed", "text": "pears" }, { "type": "added", "text": "plums" }]
}
```

## `POST /api/v1/captures`

Queues a page to be archived (FR-18). Needs a logged-in session cookie, a JSON body and, when the browser sends one, this site's own `Origin`; it is meant for the site's own pages and scripts.

```bash
curl -X POST https://your-domain/api/v1/captures \
  -H 'Content-Type: application/json' -b '__Host-oa_session=…' \
  -d '{"url": "https://example.org/"}'
```

Answers `202 Accepted` with the job, `reused: true` if the same address was already queued or saved in the last 10 minutes, and links to follow it. Errors: `401` (not logged in), `403` (the site asked not to be archived), `422` (not a public `http(s)` address), `429` (daily limit: 10 pages, 200 for administrators).

## `GET /api/v1/captures/{id}`

Status of one of your own capture jobs: `queued`, `processing`, `done` (with `snapshot`) or `failed` (with `error`). Failed attempts are retried up to 3 times unless the failure is permanent, for example a robots.txt block.

## `GET /api/v1/captures/{id}/events`

The same status as a [server-sent event](https://developer.mozilla.org/docs/Web/API/Server-sent_events) stream: one `status` event each time it changes, ending when the job is `done` or `failed`.

## `POST /api/v1/link-check`

Link Doctor (FR-24). Checks up to 50 links and finds the archived copy of each closest to a date. Send either a list or free text (links, `www.` addresses and `doi:` identifiers are picked out of it):

```bash
curl -X POST https://your-domain/api/v1/link-check \
  -H 'Content-Type: application/json' \
  -d '{"urls": ["https://example.org/report", "https://gone.example.net/page"], "at": "2024-05-01"}'
```

Each result has `status` (`ok`, `moved`, `broken`, `unreachable`, `restricted` or `invalid`), `httpStatus`, `finalUrl` (after redirects), a human-readable `note`, and `copy` (`capturedAt`, `href` to the replay page, `count` of copies) or `null`. Visitors can run 10 checks an hour, signed-in members 30; the usual 120 requests a minute API limit also applies.
