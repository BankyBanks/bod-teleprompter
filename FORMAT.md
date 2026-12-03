# BoD Prompter file format (v1)

The app reads normal beat sheets (.docx works best). This format is the **exact** version: no guessing, so every beat lands exactly where you meant it. Use it when:

- you export an episode from the app (share button on the prep screen) to move it between devices, or
- you ask your beat sheet chat to add a teleprompter block to a FINAL sheet.

The app picks it up automatically when it sees the marker `BOD-PROMPTER v1`, whether it's a .md or .txt file or a block pasted at the end of a Word document.

## Rules

```
<!-- BOD-PROMPTER v1 -->
# S2E06 · Episode title
target: 22:00

## Cold open | 0:30
SCRIPT x3 [Cold open]: Every single month, a landlord ... sends me rent.
SCRIPT [Tagline]: My name is Banky, and remember: no matter what's happening in the market, you can always bank on dividends.
CUE: SOUNDTRACK 10 s under the tagline → DISCLAIMER CLIP

## Ch1 · What a REIT is | 3:15 | start 0:55
NOTE: The point: Realty Income is a landlord you can own.
POINT [Net lease]: The tenant pays tax, insurance and upkeep.
  - a sub-bullet
  - another sub-bullet
CARD [Realty Income at a glance]: about 15,500 properties; 98.8% occupied
  | Column A | Column B |
  | Segro | Warehouses |
SAY: 15,500 properties · 98.8% occupied · A-rated
Q*: Which tenants would a UK listener recognise? [REC DAY: confirm top 10]
Q?: Why does a long lease feel safer than a buy-to-let flat?
SUB: Why it's doing this

## FACTS
- Portfolio: about £34k
  - indented detail
<!-- END BOD-PROMPTER -->
```

| Line starts with | Meaning |
|---|---|
| `# ` | Episode title |
| `target:` | Total edited length (m:ss) |
| `## Title \| 3:15 \| start 0:55` | Chapter, with optional target length and planned start. Add `\| off` to include it switched off |
| `SCRIPT:` | Word-for-word line (large, bold) |
| `Q:` | Question |
| `POINT:` | Talking point |
| `CARD:` | What's on screen. Indented `- ` bullets and `\| a \| b \|` table rows belong to it |
| `SAY:` | The numbers to read out. Straight after a `CARD`, it attaches to that card |
| `CUE:` | Production cue (sting, music, clip) |
| `SUB:` | Section heading inside a chapter |
| `NOTE:` | Small italic note on the beat above (or on the chapter, if it comes first) |
| `## FACTS` | Everything after it goes in the Facts drawer |

**Modifiers** go between the keyword and the colon, in any order:

- `*` must cover (★), e.g. `Q*:`
- `?` optional (skipped automatically when the chapter runs over)
- `x3` number of takes, e.g. `SCRIPT x3:`
- `[Label]` short label shown above the text
- `demote` "demote if long" flag
- `done` REC DAY already filled in
- `off` included but switched off

`**bold**` and `*italic*` work inside text. Anything in `[REC DAY ...]` is highlighted and listed on the REC DAY tab.

## Prompt to paste into a beat sheet chat

> At the very end of the FINAL beat sheet, add a "Teleprompter export" section in BoD Prompter format v1. Start with the line `<!-- BOD-PROMPTER v1 -->` and end with `<!-- END BOD-PROMPTER -->`. Use `# ` for the episode title, `target:` for the edited length, and `## Chapter title | m:ss` for each recorded chapter, in recording order. Inside each chapter, one beat per line: `SCRIPT x<takes> [Label]:` for word-for-word lines, `Q*:` for ★ questions and `Q?:` for optional ones, `POINT [Label]:` for talking points, `CARD [Label]:` for on-screen cards with `SAY:` on the next line for the numbers I read out, `CUE:` for production cues, and `NOTE:` for reminders to myself. Keep `[REC DAY ...]` placeholders inline. Leave out review fixes, sources, edit gates and Shorts. Finish with `## FACTS` and the continuity card as `- ` bullets.
