# State

The handoff between sessions, laptop and cloud. Overwrite it, don't append: history lives in git.

- **Updated:** 2026-12-26
- **Works now:** the site is live at shailu.is-a.dev. Everything on `main` is deployed: the name as animated tiles from edge to edge, messages that race over the background's dots and route around the text and the visitor's blocks, a slow current of light in the dot grid, a message that leads down the page, a pixel font and commands for the small print, four color modes, the Kernel logo.
- **In progress:** nothing.
- **Next:** swap in the updated resume, `public/Shailendra_Bhosale.pdf`. Then `npm run verify`.
- **Waiting on:** the updated resume.
- **Not verified:** the color modes on a real phone.

## Decisions
| Date | Decision | Why | What it costs |
|---|---|---|---|
| 2026-12-26 | Phones first: 44 px of touch room around the small buttons, a finger along the name turns its tiles, every tap on a free dot gets a block, 120 Hz screens draw 60 pictures, and the ChatConnect diagram has a second, stacked drawing below 48rem | Most recruiters open the page on a phone, where the diagram's words were 4 px high | Two drawings to keep in step; a unit test compares them |
| 2026-12-26 | Everything that moves is drawn on whole pixels of the screen and keeps clear of its neighbors: dots of a bend stand on the rows next door, trails never overlap, glows run out, buttons move at most 4 px | Clipped dots, seams, blurred lines and cut glows made the page look less sharp than its design | 0.9 KB of JS (budget 21 KB in all). Each change is its own commit, so any one can be taken back alone |
| 2026-12-26 | When a message gets around the visitor's block, the whole name lights up once and sends a message down the page: it follows the scroll, calls at every section's command and lands in the big logo. After 8 s without a press the page drops one block itself | A visitor's press had no answer, and nothing led down the page | 2 KB of JS after the page is idle (budget 20 KB in all); the scroll progress line in the header is gone |
| 2026-12-26 | Only the name never rests. The header logo and list squares answer the pointer, other squares turn every 4 s, trails are fewer and at less than half the light | They moved as often as the name and took its place | Less going on in the empty part of the first screen |
| 2026-12-26 | The motion switch stands in the header, on phones under the name; it no longer stops the message simulation, which the visitor starts | Nobody looks for it under colors | One more item in the header |
| 2026-12-25 | Every letter of the name follows the Kernel's rules: lines run around its bends without a break, and patterns stand on both sides of it, never all on one | The N read as an n, the E as a block, stripes stopped at random, and letters with one plain side looked unfinished | Seven more tile shapes (`bends.ts`), drawn at build time only |
| 2026-12-25 | The name keeps its motion, with four finishing touches: the first S takes part in every run, patterns flow along the stroke, corners turn around their inner corner, and tiles follow the direction of the pointer without skipping any | The S stood still after its first visit, neighbors slid against each other, and a quick hand jumped over tiles. A version where the light painted the whole name was tried and dropped: too loud | The S in the name has its own markup instead of `Kernel.astro` |
| 2026-12-25 | The favicon opens the two mouths of the S by 18% of a tile; nothing else changes | In a tab they closed up and the S read as a block | Two of its nine tiles differ from the logo |
| 2026-12-24 | The resume keeps its own file name; `/resume.pdf` redirects to it | Recruiters download a file with a name on it | One rule in `_redirects` to keep in step |
| 2026-12-24 | The headline is SHAILENDRA over BHOSALE drawn from the Kernel's tiles, readable (unlit) from the first paint | One visual system; nobody waits for an animation to read the name | About 0.5 KB of JS and 1.4 KB of HTML |
| 2026-12-24 | Square corners, hairlines and plain words instead of boxes, chips and labels above every heading | The tiles are the one loud thing; the rest stays quiet | The status card became a short list of facts |
| 2026-12-24 | The name runs from edge to edge along the bottom of the first screen, not under the logo | The logo is its S; side by side they compete | Each line has its own tile size; on very tall screens the next section starts early instead of leaving a hole |
| 2026-12-24 | A slow current of light flows through the dot grid all the time | The earlier ripples and breaths looked like drops | Some battery: 30 frames a second while the tab is visible |
| 2026-12-24 | Small print, counters and commands use Departure Mono; body text stays in the system font | A machine voice next to a plain one | A 5 KB font, preloaded |
| 2026-12-24 | Messages cross the whole first screen on the background's dots and go around the text, the buttons and the letters | A separate board, first rows of tiles and then a tilted floor, looked foreign on a flat page; here the page is the board | The page's layout is read once per size; about 5 KB of JS after the page is idle (budget 12 KB up front, 21 KB in all) |
| 2026-12-24 | The first screen measures its own pictures and backs off when they come slowly (`pace.ts`) | Without a graphics card it kept the browser too busy to answer a click | On such a machine: fewer pixels, pauses between pictures, no circle when the mode changes |
| 2026-12-24 | Dark is the default; the system setting no longer decides | Shailu's choice: the page is designed dark first | People with a light system see dark until they switch |
| 2026-12-24 | Text that stands on the dots gets a soft border in the background color (`--halo`); cards and buttons don't | The light in the dots ran through small print | Nine stacked text shadows, painted once |
| 2026-12-24 | Second and third text colors are brighter, body text is 17 px, and the pixel font takes 22 device pixels where the screen allows it (150%, 300%) | On a 150% screen it was drawn 20.4 pixels tall and smeared, and gray text sank into the dots | Lines wrap a little earlier |
