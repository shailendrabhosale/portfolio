# State

The handoff between sessions, laptop and cloud. Overwrite it, don't append: history lives in git.

- **Updated:** 2026-12-24
- **Works now:** the site is live at shailu.is-a.dev. Pull request #1 (motion, four color modes, Kernel logo, new resume) is merged.
- **In progress:** branch `headline`: the name as animated tiles, lit from the Kernel's square; logo only in the header; lines instead of boxes across the page; the first screen with a line of tiles that breaks and mends, a glow that breathes around the dots, and small squares that turn now and then. Waits for Shailu's look at the preview.
- **Next:** swap in the updated resume, `public/Shailendra_Bhosale.pdf`. Then `npm run verify`.
- **Waiting on:** Shailu's word on the headline.
- **Not verified:** the color modes on a real phone.

## Decisions
| Date | Decision | Why | What it costs |
|---|---|---|---|
| 2026-12-24 | The resume keeps its own file name; `/resume.pdf` redirects to it | Recruiters download a file with a name on it | One rule in `_redirects` to keep in step |
| 2026-12-24 | The headline is SHAILENDRA over BHOSALE drawn from the Kernel's tiles, readable (unlit) from the first paint | One visual system; nobody waits for an animation to read the name | About 0.5 KB of JS and 1.4 KB of HTML |
| 2026-12-24 | Square corners, hairlines and plain words instead of boxes, chips and labels above every heading | The tiles are the one loud thing; the rest stays quiet | The status card became a short list of facts |
| 2026-12-24 | The name runs along the bottom of the first screen, not under the logo | The logo is its S; side by side they compete | The first screen is one viewport tall |
| 2026-12-24 | The space between the text and the name holds a line of tiles: messages cross it, tiles fall out, each message still arrives once | It shows what the tagline claims, and visitors can break it themselves | About 1.5 KB of JS; the JS budget went from 12 to 14 KB (gzip) |
| 2026-12-24 | The dot grid breathes in the logo's patterns and no longer sleeps when idle | Shailu wants more movement | Some battery: 30 frames a second while it glows, none in the dark between breaths or in a hidden tab |
