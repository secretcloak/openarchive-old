# Contributing

## Branches

| Branch | Owner | Focus |
| --- | --- | --- |
| `main` | both | Always deployable. Changes only through pull requests. |
| `luqman` | Luqman Shahzad | Back end: REST API, auth, uploads, search, capture worker |
| `ahmed` | Ahmed Ali | Front end: design system, responsive and accessible pages, UI tests |

For a larger feature, branch off your own branch with a dash, for example `luqman-library` or `ahmed-design-system` (Git cannot have both `ahmed` and `ahmed/x`), and open the pull request into `main`.

## Day-to-day

```bash
git checkout main && git pull           # get the latest main
git checkout ahmed && git merge main     # bring your branch up to date
# ...work, commit...
git push origin ahmed
```

Then open a pull request from your branch into `main` and ask your teammate to review it.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/) and add the requirement ID when there is one:

```
feat(search): ranked keyword search with filters (FR-11, FR-12)
fix(upload): reject files over 50 MB (NFR-13)
test(auth): login rate limiting (NFR-11)
```

## Pull requests

- Keep them focused on one feature.
- CI (lint + tests) must pass before merging.
- The other team member reviews before merging.
