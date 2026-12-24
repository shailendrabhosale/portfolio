# State

The handoff between sessions, laptop and cloud. Overwrite it, don't append: history lives in git.

- **Updated:** 2026-12-24
- **Works now:** the site is live at shailu.is-a.dev. Pull request #1 (motion, four color modes, Kernel logo, new resume) is merged.
- **In progress:** nothing.
- **Next:** make terminal mode fit on a laptop (the email and two diagram labels overflow) and swap in the updated resume, `public/Shailendra_Bhosale.pdf`. Then `npm run verify`.
- **Waiting on:** nothing.
- **Not verified:** the color modes on a real phone.

## Decisions
| Date | Decision | Why | What it costs |
|---|---|---|---|
| 2026-12-24 | The resume keeps its own file name; `/resume.pdf` redirects to it | Recruiters download a file with a name on it | One rule in `_redirects` to keep in step |
