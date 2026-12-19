# Endless Hell Labyrinth helper

A [KoLmafia](https://github.com/kolmafia/kolmafia) relay override for Crimbo
2026's Endless Hell Labyrinth (`crimbo26.php`). In **Accessible Mode** you can

- **Sort rooms by distance**, group them into sheets and filter for zones
  whose name matches your own.
- **Equip resistance gear** for one element or all five with KoLmafia's Maximizer.
- **Mine Gem Veins or take Gem Piles** for a given number of turns.
- **Track gem yield** for this wave and the current KoL day.

Map Mode is unchanged. Optional pile recovery can cast buffs, buy and use
player mall potions within your limits, or skip a blocked pile.

![Example relay showing wave and daily gem totals, adventure counts and yield](docs/relay-preview.png)

## Installing

Run this once in KoLmafia's graphical CLI (gCLI).

```text
git checkout ivanlei/crimbo26-helper
```

To update an existing Git installation, run

```text
git update ivanlei-crimbo26-helper
```

Reload the labyrinth page after installing or updating. For a manual
installation, copy all eight files into KoLmafia's `relay/` folder.

```
relay/crimbo26.ash
relay/crimbo26_res.ash
relay/crimbo26_shop.ash
relay/crimbo26_stats.ash
relay/crimbo26_dist.js
relay/crimbo26_dist.css
relay/crimbo26_mine.js
relay/crimbo26_mine.css
```

All four ASH files are self-contained. Nothing goes in `scripts/`.

## Reading gem totals

**This wave** resets each time you click **Take piles** or **Mine veins**.
**Today** combines all six gem types across waves for the current character.
Each gem shows its wave count followed by its daily count.

Both panels show gems, adventures spent and gems per adventure. The daily
rate divides total gems by total gathering adventures. For example, 730 gems
in 10 adventures and 10 more in 2 adventures give 740 ÷ 12 = 61.67 gems/adv.
Skipped piles cost nothing. A confirmed spent adventure counts even if its
reward is uncertain. With no adventures spent the rate shows a dash.

KoLmafia saves each result locally in `_crimbo26GemYield` through page reloads
until rollover. On first use each day the helper looks for recognizable pile
and vein encounters with gem rewards in today's session log. It counts one
adventure per matching logged encounter. Missing or differently formatted
entries can leave this starting total incomplete. After that, only runs
through the helper update the totals.

If Mafia misses a save or its reply, **Today** includes the pending pickups
and shows a warning. The helper retries the stats automatically. **Refresh**
also reloads the counters and retries outstanding saves, even mid-wave.
Retries never submit a game choice or buy anything. When browser session
storage is available, pending receipts survive a reload in the same tab.
Keep that tab open until the warning clears.

On the first reload after upgrading, the helper
checks today's log once. It restores rewards followed by a recorded turn
with unchanged gem counts. Without those preference messages, the logged
totals serve as a lower bound. The repair preserves existing gains and
doesn't add the same adventures twice. Missing log entries can limit recovery.
The helper never repeats a pickup to fix the counter.

The layout uses the palette and typography tools from `es-3581100/math-by-design`.
The panel uses local fonts and inline gem icons without external requests.

## Equipping elemental resistance

Choose a pile element, then click **Maximize Cold res** (or the equivalent
for your element). **Any element** gives you **Maximize all res**, which
maximizes the sum of Hot, Cold, Spooky, Stench and Sleaze resistance. That
can leave some elements with little protection.

The button changes equipment immediately and shows all five resistance
levels. **Your new gear stays equipped.** Changing the menu alone leaves
your gear alone. Click **Take piles** separately when you are ready to spend turns.
If a pile was skipped for missing protection, you can retry it after maximizing.

## Handling blocked piles

Under **Resistance & spending**, choose the actions you want and
click **Save**. All three checkboxes start off. Settings belong to the current
KoLmafia character and apply to subsequent pile runs. Mining veins never
triggers this feature.

1. **Cast buffs first** checks the Maximizer for Astral Shell, Elemental
   Saucesphere and Scarysauce. The helper casts only known, useful buffs
   with current MP and a suitable casting tool already in inventory or equipped.
   You can check this box with buying off. Scarysauce and Scariersauce count
   as the same skill. Either active effect prevents a repeat cast. If the
   level does not rise immediately, the helper refreshes status once. A
   confirmed effect can extend duration without raising resistance. Only
   measured resistance counts toward the target. An unconfirmed cast or
   failed status refresh leaves the pile blocked without buying anything.
2. **Buy & use potions (player mall only)** needs positive **Meat/pile** and
   **Meat/day** caps. The helper compares combinations of supported potions
   with different inactive effects. It buys only when the full remaining
   shortfall fits both caps and available Meat. Each purchase uses
   `buy from mall` for one item at the quoted price or less. No NPC stores,
   Crimbo shops, coinmasters, or storage purchases. The helper uses the dose
   immediately, then checks the actual resistance gain before buying another.
3. **Skip blocked piles** moves on if the target is unavailable, too expensive,
   or still blocked after one retry. For skip-only mode, check just this box.
   With skipping off, a recognized resistance failure stops the run.

The helper reads the level from the full pile page when available. For
example, a requirement of 51 and a current level of 46 means a shortfall of
5. **If no number, aim for** sets an absolute level for a refusal without a
number. Leave it at zero to avoid casting or buying in that case. This is a
fallback you choose, not a guarantee that the pile will open.

The helper leaves a blocked pile before casting or shopping. After a verified
gain that meets the target, it reopens the same pile once and checks its
fresh pickup form. A failed or ambiguous purchase stops the run even with skipping
enabled. Check inventory and the gCLI before restarting. A purchase that
cannot be confirmed can leave its full quoted cost counted against the day.
Already bought potions and spent MP cannot be undone. **Stop** lets a
resistance request already underway finish, then prevents the next pickup.

### How pickups are counted

For veins the relay compares local inventory for all six Hell gems before
and after each action. A confirmed gain counts once even if the mining form
reappears. An explicit gem receipt can also confirm a gain. If neither is
available after submitting a choice, the relay rechecks local inventory once
before stopping. Mining never triggers buffs or purchases.

The relay checks KoLmafia's local inventory for the gem matching the pile,
including when you choose **Any element**. If the pickup form reappears
after a successful pickup, the helper counts the gain once and continues.
A matching reward message can also confirm the result. If a turn was spent
without a confirmed gem gain, the helper counts the turn and stops before
it can buy anything or retry. Check the gCLI before starting again.

### KoLmafia preferences

| Setting | Preference | Default |
|---|---|---|
| Cast buffs first | `crimbo26FreeCasts` | false |
| Player mall purchases | `crimbo26AutoBuy` | false |
| Skip blocked piles | `crimbo26SkipBlocked` | false |
| Total Meat per recovery attempt | `crimbo26MeatPerPile` | 0 |
| Total Meat across runs each day | `crimbo26MeatPerDay` | 0 |
| Target when the requirement is missing | `crimbo26FallbackRes` | 0 |
| Daily charge including pending reservations | `_crimbo26MallSpent` | 0 at rollover |

Reload the page after changing preferences in the gCLI. Saving settings
does not reset the daily charge.

## What the distance half does

The list view names every room you can reach and says where it is — "The Gem
Vein at 99, -77" — and leaves the arithmetic to you. `crimbo26_dist.js` does
it: the straight-line distance from the entrance appears on every row, coloured
in bands (green over 100, blue over 200, blueviolet over 300, a rainbow over
400), and the list can be sorted by it.

Also on that row: a sheet size, so a heading with two hundred rooms under it
can be read a page at a time; **Collapse all** / **Expand all**; and **Filter
names**, which keeps the zones sharing two of their three initials with your
own, since the game generates zone names from the letters of your character's
name.

Rooms that appear while you are looking get a pale yellow band, because that is
a fact about your visit rather than about the room.

## What the gathering half does

A number box and a button for each kind, plus an element menu and a Stop:

| | budget | order | |
|---|---|---|---|
| **Gem Vein** | turns | game order or farthest first | 1 adventure each |
| **Gem Pile** | turns | farthest from the entrance first | 1 adventure each |

Check **Farthest veins first** beside **Mine veins** to mine the matching
veins in descending order of straight-line distance from (0, 0), just like
piles. The browser remembers this setting. It starts off. Uncheck it between
waves to return to game order. The **Farthest first** checkbox above controls
the visible lists independently.

**Farthest first** for the piles is about contention, not cost: a point of
interest is reached by its coordinates and not walked to, so distance costs
nothing — but the labyrinth is shared and dug outward from one entrance, so the
near piles are the ones everybody else is standing next to.

**The Filter box picks which veins get mined.** Whatever you type into the
page's own Filter box narrows the veins the button works down, and not just the
ones it draws -- so to mine one kind of vein, type the words its rows start
with and press **Mine veins**. The button reads **Mine veins · filtered**
while a filter is active. Hover over it to see the filter text. If no veins
match, the helper stops. The box accepts text or a regular expression using
the page's own matcher. Changing the filter during mining stops the wave
after the current room. Press **Mine veins** again to use the new selection.

The piles ignore the box: the element menu beside the buttons already chooses
which piles, off each pile's own title rather than off its row.

**The element menu** takes piles of one element at a time, and is filled from
the pile groups the page is actually showing rather than from a list in the
code.

### What keeps it from doing something stupid

- **Nothing is spent on the strength of the list.** The labyrinth is shared and
  a room listed a moment ago may have been taken since, so each point is
  fetched and its own page read for a form whose button says it does the job.
  The choice number, the option number and the password hash all come off that
  form. Recovery checks that an open choice belongs to a Gem Pile (1652).
- **It stops at the first thing it does not understand.** Visiting a point of
  interest puts you *in* a choice adventure, and an unanswered choice blocks the
  rest of the game — so a point that opens some other choice stops the run and
  names the choice number, rather than leaving you several choices deep.
- An unexplained missing gain or HTTP error stops the run. The helper
  checks for a successful pickup before acting on a resistance warning.
- There is a 900 ms pause between points. Optional recovery adds requests
  only when needed during gathering.
- **Stop** finishes the one in hand and does no more. A second run picks up
  where the first left off.

## How it finds the rooms

Through `window.c26acc()`, the page's own accessor for its room data — not off
the rendered HTML. Two reasons: the list is written by the page's own
JavaScript out of data fetched separately through `action=rooms`, so the page a
relay override is handed holds three empty containers and not one row; and a
closed heading draws no rows at all, so anything reading the DOM would see
nothing until you opened the group first.

## Status

The gathering half has been checked against the game's real choice markup and
against the page's own data, but **has not yet been watched through a long run
in a browser**. Start it with a small number and keep an eye on it.

The recovery logic has been tested with simulated pile pages, spell casts
and purchases. Prices and availability can change between a quote and an
order, and actual game responses can vary.

## Checks

```
python3 .github/check.py
```

Parses every JavaScript file, checks for the page assets and the resistance
and statistics relay scripts, and checks for unexpected external references. Needs
`node` on the path.

For the optional browser regression test, install Playwright and its Chromium
browser and run `node .github/piles.cjs` from the repository root. The test
uses simulated relay responses and requires no game account. It covers
pile and vein pickups, repeated forms, delayed rewards, resistance recovery,
wave resets, weighted daily averages and statistics failures.

To test the cast loop on Linux, run
`python3 .github/casts.py /path/to/KoLmafia` with an executable or jar.
The test uses a temporary home and simulated casts with KoLmafia's effect data.

## Licence

MIT. See `LICENSE`.
