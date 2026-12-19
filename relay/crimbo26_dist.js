// crimbo26.php: how far each labyrinth room is from the entrance.
//
// The list view's rows read "The Gem Vein at 99, -77" and stop there. This
// appends the straight-line distance from 0, 0 -- sqrt(x^2 + y^2) -- to each
// one, and offers a checkbox beside the filter box that puts the farthest
// room at the top of every list.
//
// It is the straight line and not the walk. The labyrinth is dug one room at a
// time and the way through bends around whatever is still solid, so no number
// on this page can tell you what a room will cost in turns; what this one does
// tell you is which of two dozen identical-looking entries is worth walking
// towards. See crimbo26.ash for why the rows cannot be measured server-side.
//
// WHY AN OBSERVER AND NOT ONE PASS AT LOAD. accRenderSection() replaces a
// section's entire innerHTML, and it is called again on every keystroke in the
// filter box, every heading a player opens or closes, and every live update
// that changes what is reachable. A single pass would be wiped by the first of
// those and never come back.
//
// The page memoises its own output (accDrawn[id] === html, and it returns
// early when they match), which is what makes working on the DOM afterwards
// safe rather than a fight: the memo holds the page's OWN html, so neither
// appending to a row nor reordering a list makes the next refresh think the
// section has changed.
//
// HOW IT KNOWS WHAT IS NEW, WHAT WAS TAKEN, AND HOW STALE YOU ARE: it reads
// the page's own poll. crimbo26.php fetches `action=updates&since=<seq>` every
// 25 seconds while the tab is in front, every 120 while it is not, and every
// half second while the server says there is a backlog (POLL_MS,
// POLL_HIDDEN_MS). This file wraps window.fetch and reads a CLONE of that
// answer, which is the one place the truth exists in a usable shape:
//
//   u.rooms    newly dug rooms, incremental from the cursor
//   u.spent    every used-up point of interest, a FULL list every time
//   u.seq      the cursor
//
// Doing it off the rendered rows instead would lie. A row leaves the list when
// the player types in the filter box, closes a heading, or ticks Filter names,
// none of which means anybody took anything -- and a heading opened for the
// first time would make every row in it look new. The poll says what actually
// changed in the labyrinth and says nothing about what is on screen.
//
// THAT MEMO IS ALSO WHY THE ORIGINAL ORDER IS REMEMBERED HERE rather than
// asked for back. Unticking the box cannot be answered by making the page
// redraw, because a redraw whose html matches the memo writes nothing at all
// and would leave the list sorted. So each row carries the position it was
// first seen in, and that is what unticking sorts by.

(function () {
'use strict';

var SECTIONS = ['accfight', 'accpoi', 'accdig'];
var MARK = 'ehld';
var BOX_ID = 'ehlsort';
var NAME_ID = 'ehlname';
var STATUS_ID = 'ehlstatus';
var REFRESH_ID = 'ehlrefresh';
var TEXT_ID = 'ehlstatustext';
var BAR_ID = 'ehlbar';
var SORT_KEY = 'c26distsort';
var NAME_KEY = 'c26namefilter';

// The quality bands, in KoL's own item-quality colours -- green, blue,
// blueviolet.
// Strictly OVER each number, and under 100 is left uncoloured the way `decent`
// is: see crimbo26_dist.css.
var BANDS = [[400, 'c26q-super'], [300, 'c26q-epic'],
             [200, 'c26q-awesome'], [100, 'c26q-good']];

// A click of Refresh is a real request to KoL, so it is spaced out. The page's
// own floor is 500ms when it is catching up on a backlog; this is well above.
var REFRESH_MS = 3000;

// GEM PILES ARE NEVER FILTERED BY NAME. The name filter is for choosing where
// to adventure, and a zone's name is the thing being chosen on. A pile of gems
// is loot: it is worth the same whatever the zone around it happens to be
// called, so hiding one because its zone does not spell your name hides
// something you wanted to see. Matched on the group's heading, which is the
// point of interest's own title -- "Pile of Cold Gems (76)" -- rather than on
// the rows, which name zones and not the pile.
var GEM_PILE = /^Pile of .* Gems\b/;
var GEM_EL = /^Pile of (\S+) Gems/;

var GEMS_ID = 'ehlgems';
var DIGS_ID = 'ehldigs';
var DIGSEC_ID = 'ehldigsec';
var DIGS_KEY = 'c26digs';
var GEMN_ID = 'ehlgemn';
var SECT_ID = 'ehlgemsec';
var GEMS_KEY = 'c26gems';
var GEMN_KEY = 'c26gemn';

// The first three characters of the player's name, upper-cased, written into
// the page by crimbo26.ash -- a static asset cannot ask KoLmafia for them.
// Absent (an old cached copy of this file, say), the name filter does nothing
// rather than hiding everything.
var INITIALS = letters(String(window.ehlInitials || '').toUpperCase());

// Remembered the way the page remembers its own view mode (c26acc), down to
// writing '' rather than removing the key, so the two behave alike.
var sortOn = false, nameOn = false, gemsOn = false, digsOn = false, sheetN = 10;
try {
	sortOn = localStorage.getItem(SORT_KEY) === '1';
	nameOn = localStorage.getItem(NAME_KEY) === '1';
	gemsOn = localStorage.getItem(GEMS_KEY) === '1';
	digsOn = localStorage.getItem(DIGS_KEY) === '1';
	sheetN = clampN(+localStorage.getItem(GEMN_KEY));
} catch (e) {}

// A typed number is pulled to the nearest end rather than thrown away: asking
// for 999 means "as many as I can have", and answering it with the default 10
// would read as the box ignoring what was typed.
function clampN(n) { return n >= 1 ? Math.min(100, Math.floor(n)) : 10; }

// DISTINCT letters, in both halves of the comparison. "Two of the first
// letters match two of the name's three" was settled as two DIFFERENT letters:
// a zone called The Cold Clammy Quarry is C, C, Q and matches a name whose
// own first three are C, O, W on one letter, not two. Running both sides
// through this is what makes the
// count below a count of distinct letters without any further bookkeeping --
// and it is also right for a name whose own first three repeat (a Bob needs
// both B and O, there being only two letters in BOB to find).
function letters(s) {
	var out = [], i, c;
	for (i = 0; i < s.length; i++) {
		c = s.charAt(i);
		if (out.indexOf(c) < 0) out.push(c);
	}
	return out;
}

// ---------------------------------------------------------------- the poll

var lastUpdate = 0;        // when an update last landed, or 0 for "not yet"
var seenRooms = null;      // every room index a tapped update has mentioned
var spentSeen = null;      // the previous u.spent, to diff the new ones out of
var freshRooms = [];       // rooms first mentioned by the LAST update
var freshSet = {};         // the same, keyed, for marking rows
var takenRooms = [];       // points of interest the LAST update used up
var roomNames = {};        // room index -> zone name, for naming what vanished
var refreshAt = 0;         // when Refresh was last pressed
var waiting = false;       // a Refresh is out and no update has landed yet

// Reads the poll without taking it. The page needs that body itself and a body
// can only be read once, so the clone is what gets parsed here; everything
// else is handed straight back. Anything that throws leaves the page's own
// fetch exactly as it was -- this file is an aside, and an aside that could
// stop the labyrinth loading would be a bad trade.
function tapPoll() {
	var orig = window.fetch;
	if (typeof orig !== 'function' || orig.c26tapped) return;
	function tapped(input) {
		var url = typeof input === 'string' ? input : (input && input.url) || '';
		var p = orig.apply(this, arguments);
		if (url.indexOf('action=updates') < 0) return p;
		return p.then(function (r) {
			try {
				if (r && r.ok) r.clone().json().then(noteUpdate, function () {});
			} catch (e) {}
			return r;
		});
	}
	tapped.c26tapped = true;
	try { window.fetch = tapped; } catch (e) {}
}

function roomIndex(entry) { return Array.isArray(entry) ? entry[0] : entry; }

function noteUpdate(u) {
	if (!u) return;
	lastUpdate = Date.now();
	waiting = false;

	// POLL_OVERLAP rewinds the cursor 50 events every poll, so an update
	// re-sends rooms that arrived in the one before it. What is new is what
	// this file has not been told about before, not what the payload lists.
	var first = !seenRooms;
	if (first) seenRooms = {};
	freshRooms = [];
	freshSet = {};
	(u.rooms || []).forEach(function (entry) {
		var i = roomIndex(entry);
		if (typeof i !== 'number' || seenRooms[i]) return;
		seenRooms[i] = 1;
		if (!first) { freshRooms.push(i); freshSet[i] = 1; }
	});

	// u.spent is the whole list every time rather than a delta, so the ones
	// just taken are the ones that were not in it last time. The first update
	// only sets the baseline: this file may well load after the page's own
	// first fetchUpdates(), and reporting that whole list as "just taken"
	// would be a lie about a day's play.
	var now = {}, i;
	(u.spent || []).forEach(function (j) { now[j] = 1; });
	takenRooms = [];
	if (spentSeen) {
		for (i in now) if (!spentSeen[i]) takenRooms.push(+i);
	}
	spentSeen = now;

	// After the page's own accRefresh(), not before it: poll() applies the
	// update and redraws synchronously, and marks written first would be
	// thrown away by that redraw.
	setTimeout(applyAll, 0);
}

// THE COORDINATES COME OFF THE LINK, not off the "at 99, -77" text beside it.
// Both are written by the same pair of functions -- accPos() and accXY(),
// which differ only in a space -- so either would do today. The href is the
// one the game itself reads back when the row is clicked, so if the two ever
// disagreed, the href would be the true one and the text the stale one. The
// text is kept as a fallback for a row shaped some way this has not seen.
function coords(li) {
	var a = li.querySelector('a[href*="pos="]');
	var m = a && /[?&]pos=(-?\d+),(-?\d+)/.exec(a.getAttribute('href') || '');
	if (!m) {
		var xy = li.querySelector('span.xy');
		m = xy && /(-?\d+)\s*,\s*(-?\d+)/.exec(xy.textContent || '');
	}
	return m ? [+m[1], +m[2]] : null;
}

// THE ZONE NAME, out of a row that may be any of the three shapes the page
// writes (accBuild): a fight row is "<zone> (1)", a dig row is "Dig through,
// next to <zone>", and a point of interest is either the zone on its own or,
// when the point is one of the shared kinds, "<point>, in <zone>". Taken off
// the link's own text, so the distance this file appends afterwards is not in
// the way.
function zoneOf(li) {
	var a = li.querySelector('a');
	var t = (a ? a.textContent : li.textContent) || '';
	t = t.replace(/^Dig through, next to /, '');
	var i = t.lastIndexOf(', in ');
	if (i >= 0) t = t.slice(i + 5);
	return t.replace(/\s*\(\d+\)\s*$/, '').trim();
}

// HOW MANY DISTINCT FIRST LETTERS the zone shares with the name's first
// three, in any order. Position is deliberately not part of it: The Walrus
// Orange Cave scores three against a C, O, W name even though not one letter
// lines up by position.
//
// Two is what Filter names keeps. Three -- every word, every letter different,
// every one of them in the name -- is the perfect match, and gets the zone
// coloured; see paintZone().
//
// "The" is dropped because every zone here has it and it would otherwise be a
// fourth initial that is the same T for all of them. A hyphenated word --
// Zero-Fun, Xylophone-Store -- is one word and gives one letter, which is what
// the page itself treats it as.
function nameScore(li) {
	if (INITIALS.length < 2) return 0;
	var got = letters(zoneOf(li).replace(/^The /, '').split(/\s+/).map(function (w) {
		return w.charAt(0).toUpperCase();
	}).join('')), n = 0, i;
	for (i = 0; i < got.length; i++) if (INITIALS.indexOf(got[i]) >= 0) n++;
	return n;
}

// THE ZONE'S OWN WORDS, not the whole row. A point of interest's row reads
// "<point>, in <zone>" and a dig row "Dig through, next to <zone>", and it is
// the zone that scored -- painting the lot would colour "Dig through, next to"
// as though those words were part of the name.
//
// The link holds a single text node (accLink writes escaped text and nothing
// else), so this splits it in three and puts the middle piece in a span. The
// href is untouched, and so is the link's total text: zoneOf() and
// roomNames[] read textContent, which a span does not change.
function paintZone(li) {
	var a = li.querySelector('a');
	if (!a || a.querySelector('.c26name3')) return;
	var t = a.textContent || '', zone = zoneOf(li);
	var at = zone ? t.lastIndexOf(zone) : -1;
	if (at < 0) return;

	var span = document.createElement('span');
	span.className = 'c26name3';
	span.textContent = zone;
	span.title = 'All three of this zone\u2019s words start with a letter of '
		+ 'your name (' + INITIALS.join(', ') + ')';

	var head = t.slice(0, at), tail = t.slice(at + zone.length);
	a.textContent = '';
	if (head) a.appendChild(document.createTextNode(head));
	a.appendChild(span);
	if (tail) a.appendChild(document.createTextNode(tail));
}

// Appended INSIDE span.xy, which the page styles grey (#acc .xy { color: #555 })
// -- so the distance reads as part of the same aside rather than as something
// bolted on, and this file needs no stylesheet of its own.
//
// The distance and the row's original position are kept as JS properties on
// the element rather than as data- attributes on purpose: an attribute write
// is a DOM mutation, and this runs inside a MutationObserver.
function decorate(root) {
	var rows = root.querySelectorAll('li'), i, li, c, xy, span;
	for (i = 0; i < rows.length; i++) {
		li = rows[i];
		// Seen-ness is a flag on the ROW and not the presence of the span: a
		// row whose coordinates cannot be read never gets a span, and would
		// otherwise have its remembered position rewritten on every pass --
		// including passes that run after a sort, when the position is no
		// longer the page's.
		if (li.ehlSeen) continue;
		li.ehlSeen = true;

		// Where the page put it. Read before anything is reordered, which is
		// true by construction: a row is only ever new here because
		// accRenderSection() has just written its whole list afresh.
		li.ehlOrd = indexIn(li);

		// Scored once, read twice: Filter names keeps two or more, and a
		// three paints the zone orange whether the filter is on or off --
		// it is a property of the name, and hiding its neighbours does not
		// make it any more or less true.
		li.ehlScore = nameScore(li);
		li.ehlName = INITIALS.length < 2 || li.ehlScore >= 2;
		if (li.ehlScore >= 3) paintZone(li);

		// The room's own index, the number the poll speaks in. accLink()
		// writes it as data-i on the link, which is the only place the two
		// halves of this file meet: everything else here is coordinates and
		// text, and the update payload has neither.
		li.ehlId = roomIdOf(li);
		if (li.ehlId !== null) roomNames[li.ehlId] = zoneOf(li);

		c = coords(li);
		if (!c) continue;
		li.ehlDist = Math.sqrt(c[0] * c[0] + c[1] * c[1]);
		span = document.createElement('span');
		span.className = MARK + bandOf(li.ehlDist);
		// Parenthesised, not appended after another comma: "at 99, -77, 125.4"
		// reads as a third coordinate, which on a page whose rows are nothing
		// but coordinates is exactly the wrong thing for it to look like.
		span.textContent = ' (' + li.ehlDist.toFixed(1) + ' away)';
		xy = li.querySelector('span.xy');
		(xy || li).appendChild(span);
	}
}

function roomIdOf(li) {
	var a = li.querySelector('a[data-i]');
	var n = a && +a.getAttribute('data-i');
	return typeof n === 'number' && isFinite(n) ? n : null;
}

// The quality band, in the shape a class name is added in -- '' or ' c26q-x'.
// Strictly over each number, so a room at exactly 100.0 is as uncoloured as
// one at 12: see crimbo26_dist.css for why under 100 has no colour of its own.
function bandOf(d) {
	for (var i = 0; i < BANDS.length; i++) if (d > BANDS[i][0]) return ' ' + BANDS[i][1];
	return '';
}

function indexIn(li) {
	var n = 0, s = li.previousElementSibling;
	while (s) { n++; s = s.previousElementSibling; }
	return n;
}

// Each list on its own, which is what the lists mean: a heading is one kind of
// room, and ordering across headings would mix the Gem Veins into the Hot Tubs.
function sortLists(root) {
	var lists = root.querySelectorAll('ul'), i;
	for (i = 0; i < lists.length; i++) sortList(lists[i]);
}

function sortList(ul) {
	var items = [], n = ul.firstElementChild, i;
	while (n) { if (n.tagName === 'LI') items.push(n); n = n.nextElementSibling; }
	if (items.length < 2) return;

	// Farthest first when the box is ticked; back to the page's own order when
	// it is not. A row with no coordinates to read sorts as distance -1, so it
	// falls to the bottom rather than to the top of a farthest-first list.
	var want = items.slice().sort(sortOn
		? function (a, b) { return dist(b) - dist(a); }
		: function (a, b) { return (a.ehlOrd | 0) - (b.ehlOrd | 0); });

	// NOTHING IS TOUCHED WHEN THE ORDER IS ALREADY RIGHT. Moving nodes is a
	// childList mutation on a subtree this file is observing, so a sort that
	// re-appended unconditionally would wake the observer, which would sort
	// again, for ever. Bailing here is what ends it: the pass that the first
	// real sort wakes finds the list in order and stops.
	for (i = 0; i < items.length; i++) if (items[i] !== want[i]) break;
	if (i === items.length) return;

	var frag = document.createDocumentFragment();
	for (i = 0; i < want.length; i++) frag.appendChild(want[i]);
	ul.appendChild(frag);
}

function dist(li) { return typeof li.ehlDist === 'number' ? li.ehlDist : -1; }

// HIDING IS AN ATTRIBUTE WRITE, NOT A CHILDLIST ONE, which is why it can run
// inside the observer's own callback without waking it: this file observes
// childList only. A group whose every row is hidden has its heading and list
// put out of the way as well, so the view does not fill with empty headings.
//
// `style.display` rather than the `hidden` property for the heading and the
// list, because `hidden` on a <ul> is the PAGE's: accRenderSection() sets it
// on every closed group, and clearing it here would open them all.
function applyNames(root) {
	var lists = root.querySelectorAll('ul'), i, ul, h, free, kids, j, any;
	for (i = 0; i < lists.length; i++) {
		ul = lists[i];
		h = ul.previousElementSibling;
		h = h && h.tagName === 'H3' ? h : null;
		free = !!h && GEM_PILE.test((h.textContent || '').trim());

		kids = ul.getElementsByTagName('li');
		// A CLOSED GROUP IS LEFT ALONE. The page renders no rows for one, so
		// "every row hidden" would otherwise be vacuously true of all of them
		// and would hide every heading in the view.
		any = kids.length === 0;
		for (j = 0; j < kids.length; j++) {
			kids[j].hidden = nameOn && !free && !kids[j].ehlName;
			if (!kids[j].hidden) any = true;
		}

		// A group drops out of the main list while a sheet is showing its
		// rows, so the same rooms are not read twice in one page.
		var held = (gemsOn && free) || (digsOn && root.id === 'accdig');
		var show = any && !held;
		ul.style.display = show ? '' : 'none';
		if (h) h.style.display = show ? '' : 'none';
	}

	// The dig sheet holds EVERY dig group, so leaving the section behind would
	// leave its "Places to Dig" heading standing over nothing. The gem sheet
	// needs no equivalent: it holds five groups out of a score, and the rest
	// of Points of Interest is still worth a heading.
	if (root.id === 'accdig' && root.parentNode
			&& root.parentNode.tagName === 'SECTION') {
		root.parentNode.style.display = digsOn ? 'none' : '';
	}
}

// A BAND BEHIND THE ROW rather than a colour on it, which is the division this
// page keeps throughout: a colour says something about the
// thing, a band says something about your situation. The distance is the
// room's; that it turned up while you were watching is yours.
//
// classList is an attribute write, so like applyNames() this is safe to run
// inside the observer's own callback.
function markFresh(root) {
	var rows = root.querySelectorAll('li'), i, li, on;
	for (i = 0; i < rows.length; i++) {
		li = rows[i];
		on = li.ehlId !== null && li.ehlId !== undefined && freshSet[li.ehlId] === 1;
		if (li.ehlFresh === on) continue;
		li.ehlFresh = on;
		if (on) li.classList.add('c26new');
		else li.classList.remove('c26new');
	}
}

// -------------------------------------------------------------- the sheets
//
// Two short answers above the three long lists: the farthest gem piles and the
// farthest places to dig. Both work the same way and share everything below.

// A section's heading/list pairs, optionally only those whose heading matches.
// The key is the heading with its count stripped -- "Pile of Cold Gems", "A" --
// because the count moves as the labyrinth is dug, and a key that drifts would
// stop naming the group it was written down for.
function groupsIn(secId, want) {
	var out = [], hs = document.querySelectorAll('#' + secId + ' h3'), i, h, t, ul;
	for (i = 0; i < hs.length; i++) {
		h = hs[i];
		t = (h.textContent || '').trim();
		if (want && !want(t)) continue;
		ul = h.nextElementSibling;
		if (ul && ul.tagName === 'UL') {
			out.push({ key: t.replace(/\s*\(\d+\)\s*$/, ''), h: h, ul: ul });
		}
	}
	return out;
}

// The five pile groups, found by heading rather than by a list of elements:
// the element is whatever the page puts between "Pile of" and "Gems", so a
// sixth kind arriving one Crimbo needs nothing changed here.
function pileGroups() {
	return groupsIn('accpoi', function (t) { return GEM_PILE.test(t); });
}

// Every dig group. They are alphabetical index letters and not a dimension
// worth reading -- which is why that sheet is one list and the gem sheet is
// six. 26 groups and some 3,700 rows in all, fewer than Gem Vein holds on its
// own, so opening the lot costs about what opening that one group costs.
function digGroups() { return groupsIn('accdig', null); }

// A CLOSED GROUP RENDERS NO ROWS, so the groups have to be opened before there
// is anything to rank. The disclosure control is a <button> and opening one is
// entirely local -- it sets the page's own open flag and calls accRefresh(),
// with no request of any kind. Nothing here ever touches a link.
//
// Which ones this opened are remembered, so unticking puts the view back as it
// was found rather than leaving a few dozen groups hanging open.
var reopened = { piles: [], digs: [] };

function openAll(get, store) {
	var guard = 0, gs, i, b, done;
	do {
		done = true;
		gs = get();
		for (i = 0; i < gs.length; i++) {
			b = gs[i].h.querySelector('button');
			if (!b || b.getAttribute('aria-expanded') !== 'false') continue;
			if (store.indexOf(gs[i].key) < 0) store.push(gs[i].key);
			b.click();
			// The click rewrote the whole section, so every handle above is
			// stale. Start again rather than carry on down a dead list.
			done = false;
			break;
		}
	} while (!done && ++guard < 200);
}

function closeAll(get, store) {
	var guard = 0, gs, i, b, done;
	do {
		done = true;
		gs = get();
		for (i = 0; i < gs.length; i++) {
			if (store.indexOf(gs[i].key) < 0) continue;
			b = gs[i].h.querySelector('button');
			if (!b || b.getAttribute('aria-expanded') !== 'true') continue;
			b.click();
			done = false;
			break;
		}
	} while (!done && ++guard < 200);
	store.length = 0;
}

// Out of the observer's callback, never inside it: openAll() clicks, a click
// rewrites a section this file is observing, and doing that from within the
// callback would be re-entering it. Once per tick, and a no-op once the groups
// are open, which is why refresh() can ask for it unconditionally.
var openScheduled = false;
function wantGroups() {
	if (!(gemsOn || digsOn) || openScheduled) return;
	openScheduled = true;
	setTimeout(function () {
		openScheduled = false;
		if (gemsOn) openAll(pileGroups, reopened.piles);
		if (digsOn) openAll(digGroups, reopened.digs);
		buildSheets();
	}, 0);
}

// Every row of a sheet is CLONED from the list rather than written afresh, so
// it carries its distance, its quality colour, its orange and its new band
// across without any of them being worked out twice.
function sheetList(title, recs, showEl, stripDig) {
	var frag = document.createDocumentFragment();
	if (title) {
		var h = document.createElement('h3');
		h.textContent = title + ' (' + recs.length + ')';
		frag.appendChild(h);
	}
	var ul = document.createElement('ul');
	recs.forEach(function (r) {
		var li = r.li.cloneNode(true);
		li.hidden = false;
		if (stripDig) stripDigPrefix(li);
		if (showEl) {
			var tag = document.createElement('span');
			tag.className = 'c26el';
			tag.textContent = r.el + ' ';
			li.insertBefore(tag, li.firstChild);
		}
		ul.appendChild(li);
	});
	frag.appendChild(ul);
	return frag;
}

// "Dig through, next to The Frigid Winter Library" under a heading that
// already says these are places to dig: the prefix is the same eleven words on
// every row and says nothing the heading has not. Dropped from the CLONE only,
// so the list below keeps the page's own wording. The zone, if it was painted
// orange, is a span after this text node and is not touched.
function stripDigPrefix(li) {
	var a = li.querySelector('a'), n = a && a.firstChild, P = 'Dig through, next to ';
	if (!n || n.nodeType !== 3 || n.nodeValue.slice(0, P.length) !== P) return;
	n.nodeValue = n.nodeValue.slice(P.length);
	if (!n.nodeValue) a.removeChild(n);
}

function farthest(a, b) { return b.d - a.d; }

function emptyNote(sec, what) {
	var p = document.createElement('p');
	p.className = 'c26status';
	p.textContent = 'No ' + what + ' to show yet.';
	sec.appendChild(p);
}

// Both lists, side by side, because neither answers the other's question: one
// is "any gem will do, which are the best" and the other "I want Spooky".
//
// The sheets live OUTSIDE the three observed sections, so rebuilding them
// whole on every redraw wakes nothing. Always farthest first, whatever the
// sort box says -- "the farthest N" is the whole of what a sheet is.
function buildGems() {
	var sec = document.getElementById(SECT_ID);
	if (!sec) return;
	if (!gemsOn) { sec.innerHTML = ''; sec.style.display = 'none'; return; }
	sec.style.display = '';

	var gs = pileGroups(), all = [], byEl = {}, i, j, rows, rec, m, el;
	for (i = 0; i < gs.length; i++) {
		m = GEM_EL.exec(gs[i].key);
		el = m ? m[1] : gs[i].key;
		rows = gs[i].ul.getElementsByTagName('li');
		if (!byEl[el]) byEl[el] = [];
		for (j = 0; j < rows.length; j++) {
			rec = { el: el, li: rows[j], d: dist(rows[j]) };
			all.push(rec);
			byEl[el].push(rec);
		}
	}

	sec.innerHTML = '';
	var h2 = document.createElement('h2');
	h2.textContent = 'Farthest Gem Piles';
	sec.appendChild(h2);
	if (!all.length) return emptyNote(sec, 'gem piles');

	all.sort(farthest);
	sec.appendChild(sheetList('Any Element', all.slice(0, sheetN), true, false));
	Object.keys(byEl).sort().forEach(function (k) {
		sec.appendChild(sheetList(k, byEl[k].sort(farthest).slice(0, sheetN), false, false));
	});
}

function buildDigs() {
	var sec = document.getElementById(DIGSEC_ID);
	if (!sec) return;
	if (!digsOn) { sec.innerHTML = ''; sec.style.display = 'none'; return; }
	sec.style.display = '';

	var gs = digGroups(), all = [], i, j, rows, li;
	for (i = 0; i < gs.length; i++) {
		rows = gs[i].ul.getElementsByTagName('li');
		for (j = 0; j < rows.length; j++) {
			li = rows[j];
			// A SHEET SHOWS WHAT THE LIST WOULD SHOW. A place to dig is a
			// place to adventure, which is exactly what the name filter is
			// for, so it applies here. The gem sheet has nothing like this
			// because a pile is loot and is exempt from that filter
			// everywhere -- same rule, different answer.
			if (nameOn && !li.ehlName) continue;
			all.push({ li: li, d: dist(li) });
		}
	}

	sec.innerHTML = '';
	all.sort(farthest);
	var shown = all.slice(0, sheetN);
	var h2 = document.createElement('h2');
	h2.textContent = 'Farthest Places to Dig (' + shown.length + ')';
	sec.appendChild(h2);
	if (!shown.length) return emptyNote(sec, 'places to dig');
	sec.appendChild(sheetList('', shown, false, true));
}

function buildSheets() { buildGems(); buildDigs(); }

function refresh(section) {
	decorate(section);
	sortLists(section);
	applyNames(section);
	markFresh(section);
	// Only off the sections a sheet reads: the piles are all in the points of
	// interest and the digs all in their own, so rebuilding either for a
	// redraw of the fight list would be work for its own sake.
	if (section.id === 'accpoi') { wantGroups(); buildGems(); }
	if (section.id === 'accdig') { wantGroups(); buildDigs(); }
}

// After an update, over every section. The observer only fires where the page
// actually redrew, and an update that brings nothing new redraws nothing --
// which is exactly when the previous update's bands need CLEARING, so it
// cannot be left to the observer. Sorting and name-filtering are not repeated
// here: neither can have changed without a redraw, and re-sorting a
// six-thousand-row group once a poll would be work for its own sake.
function applyAll() {
	SECTIONS.forEach(function (id) {
		var el = document.getElementById(id);
		if (el) { decorate(el); markFresh(el); }
	});
	buildSheets();
	drawStatus();
}

function ago(ms) {
	var s = Math.round(ms / 1000);
	if (s < 5) return 'just now';
	if (s < 60) return s + 's ago';
	return Math.floor(s / 60) + 'm ' + (s % 60) + 's ago';
}

// What the last update brought, and how long ago it brought it. Written into
// the controls row, which is OUTSIDE the three observed sections -- so this
// writes innerHTML once a second without waking anything.
function drawStatus() {
	var el = document.getElementById(STATUS_ID);
	if (!el) return;
	var bits = [];
	if (waiting) bits.push('refreshing\u2026');
	else if (!lastUpdate) bits.push('waiting for the first update');
	else bits.push('updated ' + ago(Date.now() - lastUpdate));
	if (freshRooms.length) bits.push('<b>' + freshRooms.length + ' new</b>');
	if (takenRooms.length) bits.push(takenRooms.length + ' taken');
	// Into the inner span, so rewriting the words once a second never goes
	// near the button beside them and the listener on it. Every piece of this
	// string is written here -- a count, a word and a separator -- so the <b>
	// can be markup rather than an element built by hand.
	var text = document.getElementById(TEXT_ID);
	if (text) text.innerHTML = bits.join(' \u00b7 ');

	// The zones that went, where this file has seen them named. A room it has
	// never drawn is a number and nothing else -- the names live in the rooms
	// payload, not in the update -- so the count is always right and the list
	// is as much of it as can honestly be given.
	var named = takenRooms.map(function (i) { return roomNames[i]; })
		.filter(function (n) { return !!n; });
	el.title = named.length ? 'Taken: ' + named.join(', ') : '';
}

function refreshNow() {
	var now = Date.now();
	if (now - refreshAt < REFRESH_MS) return;
	refreshAt = now;
	waiting = true;
	drawStatus();

	// THE PAGE EXPOSES NO WAY TO ASK FOR A POLL -- poll() is inside its own
	// IIFE and nothing hangs it on window. What it does expose is the listener
	// it installed for the tab coming back to the front:
	//
	//   document.addEventListener('visibilitychange', function () {
	//       if (!document.hidden) poll(); });
	//
	// so dispatching that event is the page's own "you are looking again"
	// signal, used for the thing it was written for. poll() clearTimeout()s
	// its own timer before it starts, so this moves the cycle rather than
	// running two of them.
	try { document.dispatchEvent(new Event('visibilitychange')); } catch (e) {}

	// The page not loaded yet, or a request that failed: poll() answers
	// neither, and "refreshing" should not sit there for ever.
	setTimeout(function () { if (waiting) { waiting = false; drawStatus(); } }, 8000);
}

// A ROW OF OUR OWN, under the page's. They were all in the paragraph that
// holds the filter box and its Clear button, which was fine for one checkbox
// and is not fine for four, a number and a clock: on anything but a wide
// window the Refresh button wrapped to a second line on its own and the row
// jittered as the status text grew and shrank. A line of our own wraps
// nothing at the widths this page is read at, and keeps the page's own
// controls looking like the page's own.
function controlBar() {
	var bar = document.getElementById(BAR_ID);
	if (bar) return bar;
	var clear = document.getElementById('accclear');
	if (!clear || !clear.parentNode || !clear.parentNode.parentNode) return null;
	var row = clear.parentNode;
	bar = document.createElement('p');
	bar.id = BAR_ID;
	row.parentNode.insertBefore(bar, row.nextSibling);
	return bar;
}

function checkbox(bar, id, text, title) {
	var label = document.createElement('label');
	label.htmlFor = id;
	label.title = title;
	var box = document.createElement('input');
	box.type = 'checkbox';
	box.id = id;
	label.appendChild(box);
	label.appendChild(document.createTextNode(' ' + text));
	bar.appendChild(label);
	return box;
}

function addBox(bar, id, key, text, title, get, set) {
	if (!bar || document.getElementById(id)) return;
	var box = checkbox(bar, id, text, title);
	box.checked = get();
	box.addEventListener('change', function () {
		set(box.checked);
		try { localStorage.setItem(key, box.checked ? '1' : ''); } catch (e) {}
		SECTIONS.forEach(function (secId) {
			var el = document.getElementById(secId);
			// Not refresh(): nothing new has been drawn, so there is nothing
			// to decorate, and re-running that pass over a five-thousand-row
			// group for a tick of a box would be work for its own sake.
			if (el) { sortLists(el); applyNames(el); }
		});
		// A sheet is a view of the list, so a box that changes what the list
		// shows changes the sheet too -- Filter names reaches the dig sheet
		// this way, and nothing else would have told it.
		buildSheets();
	});
}

// Use the game's Filter box so the list and Mine veins share one matcher.
// The preset follows the actual field, including a filter restored by KoL.
function addDiamondFilter(bar) {
	var field = document.getElementById('accfilter');
	if (!field || document.getElementById('ehldiamonds')) return;
	var pattern = 'The (Awful|Bestial|Calamitous|Detestable|Evil|Fiendish|Grody|Horrible|'
		+ 'Insufferable|Junk|Karmic|Loathsome|Malignant|Nasty|Obscene|Pernicious|Quiet|'
		+ 'Ruined|Scary|Terrible|Uninviting|Vexatious|Wretched)';
	var box = checkbox(bar, 'ehldiamonds', 'Filter diamonds',
		'Show Hell diamond areas and mine only matching veins. Uncheck to restore your previous filter.');
	var previous = '';
	function sync() {
		box.checked = field.value === pattern;
		if (!box.checked) previous = '';
	}
	function apply(value) {
		field.value = value;
		field.dispatchEvent(new Event('input', { bubbles: true }));
	}
	box.addEventListener('change', function () {
		if (box.checked) previous = field.value;
		apply(box.checked ? pattern : previous);
	});
	field.addEventListener('input', sync);
	var clear = document.getElementById('accclear');
	if (clear) clear.addEventListener('click', function () {
		// Clear can reset the field without firing an input event.
		if (box.checked) apply('');
	});
	sync();
}

// How many a list shows. Beside its checkbox rather than in the view, because
// it is a control and the view is an answer.
function addNumber(bar) {
	if (!bar || document.getElementById(GEMN_ID)) return;
	var label = document.createElement('label');
	label.htmlFor = GEMN_ID;
	label.title = 'How many rows each list of the two sheets above shows';
	var box = document.createElement('input');
	box.type = 'number';
	box.id = GEMN_ID;
	box.min = '1';
	box.max = '100';
	box.value = String(sheetN);
	box.style.width = '4em';
	box.addEventListener('change', function () {
		sheetN = clampN(+box.value);
		box.value = String(sheetN);
		try { localStorage.setItem(GEMN_KEY, String(sheetN)); } catch (e) {}
		buildSheets();
	});
	label.appendChild(box);
	// Said in words, because a bare number box between two checkboxes does not
	// say which of them it belongs to, and it belongs to both.
	label.appendChild(document.createTextNode(' rows in each sheet'));
	bar.appendChild(label);
}

// The sheet itself, above the three lists: it is a short answer and they are
// long ones, and a reader who ticked the box should not have to go looking.
// Outside #accfight / #accpoi / #accdig on purpose -- see buildGems().
function addSection() {
	if (document.getElementById(SECT_ID)) return;
	var acc = document.getElementById('acc');
	var at = document.getElementById('accfight');
	if (!acc || !at) return;

	// AHEAD OF THE WHOLE FIGHT SECTION, not inside it. #accfight is a div
	// within a <section> that also holds its "Hellish Area to Fight" heading,
	// so inserting next to the div -- or next to that heading -- buries this
	// sheet inside a section it has nothing to do with, and it would be
	// hidden along with that section if anything ever hid it. Climbing to
	// #acc's own child is the only anchor that does not depend on how deep
	// the page nests its lists.
	while (at.parentNode && at.parentNode !== acc) at = at.parentNode;
	if (at.parentNode !== acc) return;

	// Gems first, then digs, both ahead of the fight section.
	var gems = document.createElement('section');
	gems.id = SECT_ID;
	gems.style.display = 'none';
	acc.insertBefore(gems, at);

	var digs = document.createElement('section');
	digs.id = DIGSEC_ID;
	digs.style.display = 'none';
	acc.insertBefore(digs, at);
}

function addBoxes() {
	var bar = controlBar();
	if (!bar) return;

	addBox(bar, BOX_ID, SORT_KEY, 'Farthest first',
		'Put the farthest room at the top of every list',
		function () { return sortOn; }, function (v) { sortOn = v; });

	addBox(bar, GEMS_ID, GEMS_KEY, 'Farthest gem piles',
		'Lift the gem piles out of the list into a sheet of their own: the '
			+ 'farthest few of any element, then the farthest few of each. '
			+ 'Opens the five pile groups, since a closed one draws no rows',
		function () { return gemsOn; },
		function (v) {
			gemsOn = v;
			if (v) wantGroups();
			else { closeAll(pileGroups, reopened.piles); buildGems(); }
		});

	addBox(bar, DIGS_ID, DIGS_KEY, 'Farthest digs',
		'Lift the places to dig into a sheet of their own: the farthest few, '
			+ 'of all 26 lists at once. Opens those lists, since a closed one '
			+ 'draws no rows. Filter names still applies -- a dig is a place '
			+ 'to adventure',
		function () { return digsOn; },
		function (v) {
			digsOn = v;
			if (v) wantGroups();
			else { closeAll(digGroups, reopened.digs); buildDigs(); }
		});

	addNumber(bar);

	addBox(bar, NAME_ID, NAME_KEY, 'Filter names',
		INITIALS.length < 2
			? 'Unavailable: the page did not say what to match against'
			: 'Show only zones whose three words start with two different '
				+ 'letters out of ' + INITIALS.join(', ')
				+ '. Gem piles are never filtered.',
		function () { return nameOn; }, function (v) { nameOn = v; });

	addDiamondFilter(bar);
	addStatus(bar);
}

// How stale you are and what the last update brought, at the end of the row.
function addStatus(bar) {
	if (!bar || document.getElementById(STATUS_ID)) return;
	var span = document.createElement('span');
	span.id = STATUS_ID;
	span.className = 'c26status';
	span.title = '';

	// The words in a span of their own, so redrawing them once a second never
	// goes near the button beside them and the listener on it.
	var text = document.createElement('span');
	text.id = TEXT_ID;
	span.appendChild(text);

	var btn = document.createElement('button');
	btn.id = REFRESH_ID;
	btn.className = 'c26refresh';
	btn.type = 'button';
	btn.textContent = 'Refresh';
	btn.title = 'Ask for an update now, instead of waiting for the next poll '
		+ '(25 seconds while this tab is in front, 120 while it is not)';
	btn.addEventListener('click', refreshNow);
	span.appendChild(btn);

	bar.appendChild(span);
	drawStatus();
}

// KoL'S OWN PAGE SCROLLS THIS SHEET OFF THE SCREEN when a player comes back
// out of a point of interest, and it does it on purpose. Its init reads the
// room out of location.hash, the return link carries `?from=poi`, and once the
// sections have been written accRefresh() finishes with
//
//     if (el && accFocusRoom >= 0) el.scrollIntoView({ block: 'center' });
//
// on the next entry under Points of Interest -- which scrolls #acc, the box
// the list lives in, not the window. Measured on a return from a gem pile:
// Points of Interest sat at the top of the box and everything this file draws
// was above it, while the page header never moved.
//
// That is a sensible thing to do for someone working down KoL's own list and
// the wrong thing for someone working down this one, so the first redraw after
// a load puts the window back at the top. Three limits on it, because a page
// that fights the player's own scrolling is worse than one that lands in the
// wrong place:
//
//   - ONCE. KoL clears accFocusRoom after it jumps, so there is exactly one
//     jump to undo and no reason to keep checking.
//   - ONLY IF THE PLAYER HAS NOT MOVED. A gesture before the rooms arrive --
//     the fetch is not instant -- means they are already reading something,
//     and this leaves them there.
//   - ONLY IF SOMETHING SCROLLED. On an ordinary load the window is already
//     at 0 and this does nothing at all.
//
// It has to run AFTER KoL's jump rather than prevent it: the scrollIntoView
// happens synchronously inside accRefresh, and a MutationObserver callback is
// delivered at the end of that same task, so the caller below is second and
// wins without this file touching any of KoL's code.
function topKeeper() {
	var done = false, moved = false;
	var note = function () { moved = true; };
	// A gesture, not the 'scroll' event: a programmatic scroll fires that too,
	// so listening for it would read KoL's own jump as the player's and this
	// would never fire.
	// On window, not on the box: a gesture over the box bubbles out to here,
	// and the box's own contents are replaced on every redraw.
	window.addEventListener('wheel', note, { passive: true });
	window.addEventListener('touchmove', note, { passive: true });
	window.addEventListener('keydown', note);
	return function () {
		if (done || moved) return;
		// THE WINDOW IS NOT THE SCROLLER, and that is the whole trick. The page
		// is a fixed-height flex column whose list box carries
		//
		//     #acc { flex: 1; min-height: 0; overflow: auto; ... }
		//
		// so the rows scroll inside #acc while the window stays at 0 -- which is
		// why the blue header and the Map Mode link sit still while everything
		// under them moves. window.scrollTo() here does nothing whatsoever.
		var box = document.getElementById('acc');
		if (!box) return;
		done = true;
		if (box.scrollTop > 0) box.scrollTop = 0;
	};
}

function start() {
	addBoxes();
	addSection();
	// A box that came up ticked has groups to open and a sheet to draw, and
	// the rows are normally not there yet -- wantGroups() is a no-op until
	// they are, and refresh() asks again on the redraw that brings them.
	wantGroups();

	var keepTop = topKeeper();

	// Observing each section rather than #acc: a section's innerHTML is
	// replaced whole, so one childList record per redraw arrives here, and
	// nothing else on the page -- the map, the bar, the dialogs -- is watched.
	//
	// Records are collapsed to the sections they happened in, so a redraw that
	// reports several does the work once rather than once a record.
	var SEL = SECTIONS.map(function (id) { return '#' + id; }).join(',');
	var obs = new MutationObserver(function (recs) {
		var hit = [], i, sec;
		for (i = 0; i < recs.length; i++) {
			sec = recs[i].target.closest ? recs[i].target.closest(SEL) : null;
			if (sec && hit.indexOf(sec) < 0) hit.push(sec);
		}
		for (i = 0; i < hit.length; i++) refresh(hit[i]);
		keepTop();
	});

	// The clock, so "updated 14s ago" is true between polls and not only at
	// one. It redraws a span outside every observed section; see drawStatus().
	setInterval(drawStatus, 1000);

	SECTIONS.forEach(function (id) {
		var el = document.getElementById(id);
		if (!el) return;
		// Once up front as well as on change: the sections are filled from an
		// async room fetch, so they are normally still empty here -- but a
		// cached load that beat this script would otherwise sit undecorated
		// until the player touched the filter.
		refresh(el);
		obs.observe(el, { childList: true, subtree: true });
	});
}

// AS EARLY AS THIS FILE RUNS, and not inside start(): the tag is spliced in
// before </body>, which is after the page has already fired its first
// fetchUpdates(), so the baseline is set by the first poll instead. Waiting
// for DOMContentLoaded as well would miss that one too.
tapPoll();

// The tag is spliced in before </body>, so the elements exist by the time this
// runs even without the readyState guard. It is here because that placement is
// crimbo26.ash's to choose and this file should not break if it moves.
if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', start);
} else {
	start();
}

})();
