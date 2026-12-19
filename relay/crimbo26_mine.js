// crimbo26.php: work down the labyrinth's Gem Veins and Gem Piles from the
// list view, instead of clicking a row for each.
//
// Both are points of interest like any other on this page: the list view
// writes a row linking to `crimbo26.php?action=poi&pos=x,y&page=1`, that page
// opens a choice adventure, and its button takes the gems. With several
// thousand of each dug and a day's turns to spend, the work is the clicking --
// four actions and two page loads for every one adventure, several hundred
// times over on a day with the turns to spend.
//
// So: a number, a button, and a loop that does the same two requests the
// clicking does.
//
// BOTH COST AN ADVENTURE. There are two controls because they are two
// different things to spend a day's turns on and because only the piles have an
// element to choose, not because one of them is free.
//
// Do not try to tell them apart from KoLmafia's session log. It has no crimbo26
// support at all -- no zone, no choice table, nothing -- so it registers
// neither of these as an adventure and writes the "[turn] Zone" line for
// neither. Reading that absence as "a pile is free" is exactly the mistake this
// comment exists to stop someone making twice; the vein, which certainly costs
// a turn, has no such line either.
//
// A FILE OF ITS OWN, NOT PART OF crimbo26_dist.js. That file is a decorator
// and says so -- "Nothing here ever touches a link" -- and it is worth its
// being true. This one spends adventures, which is the one thing on this page
// that cannot be taken back, so it is kept where it can be read, reviewed and
// removed on its own.
//
// WHERE THE POINTS COME FROM: the page's own accData, through the one accessor
// it exposes.
//
//     window.c26acc = function () {
//         return accData && { on: accOn, fight: ..., poi: ..., dig: ... }; };
//
// `poi` is keyed by the point's title with its article stripped -- "Gem Vein",
// "Pile of Cold Gems" -- and each entry is {t, xy, h, i, n}: the row's text,
// its coordinates, the link the row points at, the room's index and the name
// it sorts under. accBuild() has already dropped everything spent, hidden or
// locked, so nothing here has to work out what is still available. What it
// does have to honour is the page's own Filter box, which is the player
// saying which of the available points they actually want; see pageFilter().
//
// Reading accData rather than the rendered rows matters: a closed heading
// draws no rows at all (accRenderSection writes an empty <ul> for one), and
// Gem Vein is one of the biggest groups on the page, so scraping the DOM would
// mean opening it first and would see nothing until that had happened.
//
// THE LOOP NEVER ASSUMES A POINT IS STILL THERE. The labyrinth is shared, the
// page polls every 25 seconds, and a point listed a moment ago may have been
// taken by somebody else since. So nothing is spent on the strength of the
// list: the point is fetched, its own page is read for a button whose words
// say it does the job, and only then is anything submitted. A point that has
// gone quiet is skipped and costs nothing.
//
// A blocked pile can show a disabled button with a numeric requirement
// or repeat the form after submission. Only the blocked-pile handler can
// request optional buffs. The regular pickup path never shops.
//
// AND IT STOPS AT THE FIRST THING IT DOES NOT UNDERSTAND, which on this page
// is not caution for its own sake. Visiting a point of interest puts you IN a
// choice adventure, and a choice left unanswered blocks the rest of the game
// until it is answered. So a point that opens some other choice stops the run
// then and there and says which choice it was, rather than carrying on and
// leaving the player several unanswered choices deep.

(function () {
'use strict';

var BAR_ID = 'ehlminebar';
var GOT_ID = 'ehlminegot';
var LOG_ID = 'ehlminelog';
var STOP_ID = 'ehlminestop';
var ELEM_ID = 'ehlmineelem';
var ELEM_KEY = 'c26mineelem';
var VEIN_ORDER_KEY = 'c26mineveinfar';
var veinOrderBox;
var RES_ID = 'ehlmineres';
var RES_LOG_ID = 'ehlminereslog';

// Between one point and the next. The two requests a point takes are the two a
// click takes, so the only thing that makes a loop different from a player is
// how fast it can ask -- and nothing here needs to be faster than somebody
// working down the list by hand.
var PAUSE_MS = 900;

// Points in a row that turned out to be gone, or that would not offer their
// button. A handful is ordinary -- other people are working the same labyrinth,
// and a pile you have no protection for is meant to be passed over -- but a long
// run of them on a VEIN means the list is no longer describing the game. Piles
// get a longer rope for the resistance reason: with one element's protection
// missing, every pile of that element is a legitimate skip, so a run with that
// element chosen is nothing but skips and the number is really "how long before
// you are told". A hundred is about ninety seconds of that, and any success at
// all puts the count back to nought. A skip spends no adventure whichever kind
// it is -- the turn goes on the button, not on the asking -- so the only thing a
// long rope costs is time.
var MAX_GONE = { vein: 12, pile: 100 };

// What the button says a step costs: "Mine the Vein (1 Adventure)". Read so the
// count of turns is the count of turns and not the count of points -- one that
// ever costs two should spend two of the number asked for. A button that states
// no cost, as the pile's "Pick them Up" does, is taken as the one adventure it
// actually costs.
var COST = /\((\d+)\s*Adventure/i;

// Both KoL's item text and Mafia's formatted quantities are seen here.
var REWARD = /You\s+acquire\s+(?:an item:\s*)?(?:([\d,]+)\s+)?Hell\s+(diamond|ruby|rubies|sapphire|emerald|hematite|amethyst)s?(?=\b|You acquire)(?:\s*\(([\d,]+)\))?/gi;

// The element out of a pile group's own key: "Pile of Cold Gems" -> "Cold".
// Taken from the key rather than from a list of elements, so a sixth kind
// arriving one Crimbo needs nothing changed here; the menu below is built from
// whatever the page is actually showing.
var PILE_ELEM = /^Pile of (\S+) Gems/;

// THE TWO JOBS, and everything that differs between them. Each is a small
// record rather than a branch in the loop, because every difference between
// mining a vein and taking a pile is a value and not a different shape: which
// groups hold them, which button does the job, what a step costs, what order
// to go in, and what one of them is called.
//
// `group` and `button` are both matched loosely, and deliberately. The group
// key is the point's own title and the titles are the game's to change; the
// button's words are what actually decide that something is spent, and being
// loose there costs nothing because a group matched by mistake still has to
// produce a button that says it does the job.
var JOBS = {
	vein: {
		name: 'vein',
		unit: 'turn',
		group: /vein/i,
		button: /\bmine\b.*\bvein\b/i,
		// A turn apiece, said by the button; see COST.
		units: function (label) { var m = COST.exec(label); return m ? +m[1] : 1; },
		// Start in the game's order unless the player opted into distance sorting.
		farthest: false,
		elements: false,
		// THE FILTER BOX NARROWS THIS ONE. A vein's row names the kind of vein
		// it is, so the box is how a player says which kind they want: type
		// the words that kind starts with and only those get mined.
		filtered: true,
		max: 250,
		start: 20
	},
	pile: {
		name: 'pile',
		unit: 'turn',
		group: /^Pile of .* Gems\b/,
		button: /\bpick\b.*\bup\b/i,
		// An adventure apiece, like the vein. The pile's button does not say so
		// -- it reads "Pick them Up" where the vein's reads "Mine the Vein (1
		// Adventure)" -- so the stated cost is read where there is one and one
		// adventure assumed where there is not. See COST.
		units: function (label) { var m = COST.exec(label); return m ? +m[1] : 1; },
		// FARTHEST FIRST, which is about contention rather than cost.
		// The labyrinth is shared and dug outward from one entrance,
		// so the piles near 0,0 are the ones everybody else is standing next to;
		// the far ones are likelier to still be there when the request lands.
		// Distance is the straight line from the entrance, the same number
		// crimbo26_dist.js puts on each row -- it is not the walk, and nothing
		// on this page can tell you the walk.
		farthest: true,
		elements: true,
		// NOT NARROWED BY THE BOX, because the element menu beside these
		// buttons already chooses which piles, and off the pile's own title
		// rather than off its row. Two narrowings on one list would be two
		// ways to say the same thing, and a silent disagreement when they
		// said different things.
		filtered: false,
		max: 250,
		start: 20
	}
};

var running = null;    // the job in hand, or null
var pendingPoint = false;  // Stop can be pressed while a request is in flight
var maximizing = false;
var skippedPiles = [];     // protection may change when the player changes gear
var timer = 0;
var want = 0;          // units asked for
var spent = 0;         // units used
var took = 0;          // points actually taken
var gone = 0;          // points in a row that gave nothing
var veinFilter = '';   // filter in force when the vein queue was built
var queues = {};       // job -> points still to try
var tried = {};        // job -> room index -> 1, so a refill never repeats one
var got = {};          // item name -> how many, over the whole run
var where = '';        // what the last request was about, for the status line

var turns = {};
var elem = '';
try {
	elem = localStorage.getItem(ELEM_KEY) || '';
	JOBS.vein.farthest = localStorage.getItem(VEIN_ORDER_KEY) === '1';
} catch (e) {}
Object.keys(JOBS).forEach(function (k) {
	tried[k] = {};
	queues[k] = [];
	turns[k] = JOBS[k].start;
	try { turns[k] = clamp(k, +localStorage.getItem(numKey(k))); } catch (e) {}
});

function numKey(k) { return 'c26mine' + k + 'n'; }
function boxId(k) { return 'ehlmine' + k + 'n'; }
function goId(k) { return 'ehlmine' + k + 'go'; }

// A typed number is pulled to the nearest end rather than thrown away -- the
// same rule, and the same reason, as the row count in crimbo26_dist.js.
function clamp(k, n) {
	var j = JOBS[k];
	return n >= 1 ? Math.min(j.max, Math.floor(n)) : j.start;
}

function plural(n, word) { return n === 1 ? word : word + 's'; }

// ------------------------------------------------------------- the requests

function get(url) {
	return fetch(url, { credentials: 'same-origin' }).then(function (r) {
		if (!r.ok) throw new Error(url.split('?')[0] + ' answered ' + r.status);
		return r.text();
	});
}

function parse(html) { return new DOMParser().parseFromString(html, 'text/html'); }

// IS THIS A CHOICE AT ALL? A point somebody else has already taken answers with
// an ordinary page and no choice on it, which is the common, harmless case --
// the point is skipped. A choice that is NOT this job's is the dangerous one,
// because the player is now sitting in it; see the header.
function choiceNumber(doc) {
	var h = doc.querySelector('input[name="whichchoice"]');
	if (h && h.value) return h.value;
	var a = doc.querySelector('a[href*="whichchoice="]');
	var m = a && /whichchoice=(\d+)/.exec(a.getAttribute('href') || '');
	return m ? m[1] : '';
}

// The form or link that does the job, read off the page rather than assumed.
// Returns everything needed to submit it, including the page's own password
// hash -- which is where that is taken from on purpose: the choice form
// carries one, so nothing here has to reach for a global the page may stop
// exporting.
function action(doc, job) {
	var forms = doc.querySelectorAll('form'), i, f, which, opt, btn, label;
	for (i = 0; i < forms.length; i++) {
		f = forms[i];
		which = f.querySelector('input[name="whichchoice"]');
		opt = f.querySelector('input[name="option"]');
		btn = f.querySelector('input[type="submit"], button');
		if (!which || !opt || !btn || btn.disabled || btn.hasAttribute('disable')) continue;
		label = (btn.value || btn.textContent || '').trim();
		if (!job.button.test(label)) continue;
		var pw = f.querySelector('input[name="pwd"]');
		return { choice: which.value, option: opt.value, label: label,
			pwd: pw ? pw.value : '' };
	}

	// Some choices are links rather than forms. Same three values, out of the
	// query string instead of out of inputs.
	var links = doc.querySelectorAll('a[href*="whichchoice="]');
	for (i = 0; i < links.length; i++) {
		label = (links[i].textContent || '').trim();
		if (!job.button.test(label)) continue;
		var href = links[i].getAttribute('href') || '';
		var c = /whichchoice=(\d+)/.exec(href), o = /[?&]option=(\d+)/.exec(href);
		var p = /[?&]pwd=([0-9a-f]*)/.exec(href);
		if (c && o) return { choice: c[1], option: o[1], label: label, pwd: p ? p[1] : '' };
	}
	return null;
}

function submit(act) {
	var pwd = act.pwd || window.PWD || '';
	if (!pwd) {
		return Promise.reject(new Error('the choice form carried no password '
			+ 'hash and the page exposes none, so nothing was submitted'));
	}
	var body = new URLSearchParams();
	body.set('whichchoice', act.choice);
	body.set('option', act.option);
	body.set('pwd', pwd);
	return fetch('choice.php', {
		credentials: 'same-origin',
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: body.toString()
	}).then(function (r) {
		if (!r.ok) throw new Error('choice.php answered ' + r.status);
		return r.text();
	});
}

// Generic acquisition text can indicate a side drop. Only an inventory
// increase or a matching Hell gem receipt confirms a gathering reward.
function acquired(text) { return /You acquire/i.test(text); }

function collect(text, expected) {
	var m, found = false;
	REWARD.lastIndex = 0;
	while ((m = REWARD.exec(text))) {
		var name = 'Hell ' + m[2].toLowerCase().replace(/rubies$/, 'ruby');
		var n = Number((m[1] || m[3] || '1').replace(/,/g, ''));
		if ((expected && name !== expected) || !Number.isSafeInteger(n) || n <= 0) continue;
		got[name] = (got[name] || 0) + n;
		found = true;
	}
	return found;
}

// ---------------------------------------------------------------- the queue

// The straight-line distance from the entrance, off the row's own coordinates.
// A row whose coordinates cannot be read sorts as -1, so it goes to the BACK of
// a farthest-first list rather than to the front.
function far(e) {
	var m = /(-?\d+)\s*,\s*(-?\d+)/.exec(e.xy || '');
	return m ? Math.sqrt(+m[1] * +m[1] + +m[2] * +m[2]) : -1;
}

// Which pile elements the page is currently showing, for the menu. Built from
// the live groups rather than from a list written here, for the reason given at
// PILE_ELEM.
function pileElements() {
	var acc = typeof window.c26acc === 'function' ? window.c26acc() : null;
	if (!acc || !acc.poi) return [];
	var out = [];
	Object.keys(acc.poi).forEach(function (k) {
		var m = PILE_ELEM.exec(k);
		if (m && out.indexOf(m[1]) < 0) out.push(m[1]);
	});
	return out.sort();
}

// THE PAGE'S OWN FILTER BOX, read live off the box and not out of the copy it
// keeps in localStorage -- the box is what the player is looking at, and the
// two part company the moment anything else writes that key.
//
// THE PAGE'S OWN MATCHER TOO, where the page still offers it. The box takes
// text or a regular expression, case-insensitively unless the pattern carries
// a capital, falling back to a plain substring when the pattern will not
// compile. Every one of those decisions is accFilterMatch()'s, and reusing it
// is what stops this file and the list disagreeing about what a pattern means.
// The three lines below are the same three lines, for a page that has renamed
// it, and are the only part of this that can drift.
//
// MATCHED AGAINST THE STRING THE PAGE MATCHES, the point's own text and its
// coordinates. accRenderSection() filters on `e.t + ' ' + e.xy`, so matching
// anything else would let a row be on screen and not mined, or mined and not
// on screen -- which is the whole of what this is for.
function filterText() {
	var box = document.getElementById('accfilter');
	return box ? (box.value || '').trim() : '';
}

function pageFilter() {
	var raw = filterText();
	if (!raw) return null;

	if (typeof window.accFilterMatch === 'function') {
		var f = window.accFilterMatch(raw);
		if (f) return { text: raw, test: f };
	}

	try {
		var re = new RegExp(raw, /[A-Z]/.test(raw.replace(/\\./g, '')) ? '' : 'i');
		return { text: raw, test: function (t) { return re.test(t); } };
	} catch (e) {
		var low = raw.toLowerCase();
		return { text: raw, test: function (t) { return t.toLowerCase().indexOf(low) >= 0; } };
	}
}

// The player's own words, for a label or a refusal to say back to them.
// Truncated because a regular expression can be as long as you like and the
// row it is written into cannot.
function quoted(s) {
	return '\u201c' + (s.length > 24 ? s.slice(0, 23) + '\u2026' : s) + '\u201d';
}

// Every point of this job's kind the page knows about right now. null, rather
// than an empty list, when the page has not built its list yet -- a labyrinth
// still loading and a labyrinth with nothing left are different answers and get
// different words.
function points(job) {
	var acc = typeof window.c26acc === 'function' ? window.c26acc() : null;
	if (!acc || !acc.poi) return null;
	var f = job.filtered ? pageFilter() : null;
	var out = [];
	Object.keys(acc.poi).forEach(function (k) {
		if (!job.group.test(k)) return;
		// ONE ELEMENT ONLY, when one is chosen. Matched on the group key, which
		// is the pile's own title, rather than on the rows -- a row names the
		// zone the pile sits in, and a zone called The Icy Cryogenics Vault is
		// not a cold pile.
		var pile = job.elements && PILE_ELEM.exec(k);
		if (job.elements && elem && (!pile || pile[1] !== elem)) return;
		(acc.poi[k] || []).forEach(function (e) {
			if (!e || !e.h) return;
			if (f && !f.test(e.t + ' ' + e.xy)) return;
			// Keep the group even under "Any element", without editing the game's data.
			out.push(pile ? Object.assign({}, e, { kind: pile[1].toLowerCase() }) : e);
		});
	});
	return out;
}

// Points this run has not already had a go at. The queue is refilled rather
// than rebuilt, so the ones already tried are not offered a second time inside
// one run.
//
// SORTED ON EVERY REFILL, not once at the start. A refill happens when the
// queue has run dry and the page has since dug more rooms, and those new points
// belong in distance order with the rest rather than tacked on the end.
function refill(job) {
	var all = points(job);
	if (!all) return null;
	var seen = tried[job.name], q = queues[job.name], added = 0;
	all.forEach(function (e) {
		if (seen[e.i]) return;
		seen[e.i] = 1;
		q.push(e);
		added++;
	});
	if (job.farthest) q.sort(function (a, b) { return far(b) - far(a); });
	return added;
}

// A wave starts at each Mine or Take click. Persist only the new gain from
// each completed action. A page reload reads the character's current KoL day.
var GEMS = ['diamond', 'ruby', 'sapphire', 'emerald', 'hematite', 'amethyst'];
var daily = null, loadingStats = false, savedWave = {};
var waveKey = '', statsError = '', pendingYield = [];
var statsChain = Promise.resolve(), retryTimer = 0, retries = 0;
var counters = GEMS.concat(['adv']);

function gemCounts() {
	var counts = {};
	GEMS.forEach(function (key) { counts[key] = got['Hell ' + key] || 0; });
	return counts;
}

function gemTotal(counts) {
	return GEMS.reduce(function (n, key) { return n + counts[key]; }, 0);
}

function number(n) { return n.toLocaleString('en-US'); }
function average(total, adv) {
	return adv ? (total / adv).toLocaleString('en-US', {
		minimumFractionDigits: 2, maximumFractionDigits: 2
	}) : '—';
}

function displayYield() {
	var wave = gemCounts();
	// Keep confirmed totals visible while pending receipts wait for Mafia.
	var today = daily && Object.assign({}, daily);
	if (today) pendingYield.forEach(function (entry) {
		counters.forEach(function (key) { today[key] += entry[key]; });
	});
	function put(id, value) {
		var el = document.getElementById(id);
		if (el && el.textContent !== value) el.textContent = value;
	}
	function metric(scope, counts, adv) {
		var total = counts && gemTotal(counts);
		put(scope + 'total', counts ? number(total) : '—');
		put(scope + 'adv', counts ? number(adv) : '—');
		put(scope + 'avg', counts ? average(total, adv) : '—');
	}
	metric('ehlwave', wave, spent);
	metric('ehlday', today, today && today.adv);
	GEMS.forEach(function (key) {
		put('ehlwave' + key, number(wave[key]));
		put('ehlday' + key, today ? number(today[key]) : '—');
	});
	var warning = pendingYield.length ? 'Today includes pending pickups. ' : '';
	put('ehlsync', statsError ? warning + statsError + ' Press Refresh to retry.' : '');
}

async function statsRequest(fields) {
	var response = await fetch('/crimbo26_stats.ash', {
		method: 'POST', credentials: 'same-origin', redirect: 'error',
		body: new URLSearchParams(fields)
	});
	if (!response.ok) throw new Error('Gem counters unavailable');
	return response.json();
}

// Keep only counters and receipt IDs in this tab, never the login hash.
function pendingKey() {
	return daily && daily.player ? 'crimbo26.pending.' + daily.player : '';
}

function savePending() {
	var key = pendingKey();
	if (!key) return;
	try {
		if (pendingYield.length) sessionStorage.setItem(key, JSON.stringify(pendingYield));
		else sessionStorage.removeItem(key);
	} catch (err) { /* Private browsing can disable storage. Keep the in-memory queue. */ }
}

function validCounts(data) {
	return data && counters.every(function (k) {
		return Number.isSafeInteger(data[k]) && data[k] >= 0;
	});
}

function restorePending() {
	var key = pendingKey();
	if (!key) return;
	try {
		var entries = JSON.parse(sessionStorage.getItem(key) || '[]');
		if (Array.isArray(entries)) pendingYield = entries.filter(function (e) {
			return validCounts(e) && e.op === 'add' && e.day === daily.day && e.adv > 0 &&
				e.adv <= 999 && /^[a-z0-9-]{1,60}$/.test(e.tag);
		}).concat(pendingYield);
	} catch (err) { /* Storage is optional. */ }
}

async function readDaily(fields) {
	var data = await statsRequest(Object.assign({}, fields, { pwd: window.ehlResPwd }));
	if (data && data.error === 'rollover') return null;
	if (!validCounts(data) || !Number.isSafeInteger(data.day) || data.day <= 0) {
		throw new Error('Invalid daily totals');
	}
	return data;
}

async function loadDaily() {
	var data = await readDaily({ op: 'load', check: pendingYield.length ? pendingYield[0].tag : '' });
	if (!data) throw new Error('Missing daily totals');
	var first = !daily;
	// A new day's seed may already include pickups from the session log.
	if (data.seeded || (daily && (daily.day !== data.day || daily.player !== data.player))) {
		pendingYield = [];
		savePending();
	} else if (data.ack) {
		// Mafia saved the last pickup, but its response never arrived.
		pendingYield.shift();
	}
	daily = data;
	if (first && !data.seeded) restorePending();
	pendingYield.forEach(function (item) { item.day = data.day; });
	savePending();
}

async function updateDaily(op, entry) {
	clearTimeout(retryTimer);
	try {
		if (entry) {
			if (daily) entry.day = daily.day;
			pendingYield.push(entry);
			savePending();
		}
		if (!daily || op === 'load') await loadDaily();
		// A lost response must retry the same tag before sending a later tag.
		// Only the local stats script is retried, never the choice or a purchase.
		while (pendingYield.length) {
			var result = await readDaily(pendingYield[0]);
			if (!result) {
				await loadDaily();
				if (pendingYield.length) throw new Error('Rollover not confirmed');
				break;
			}
			daily = result;
			pendingYield.shift();
			savePending();
		}
		statsError = '';
		retries = 0;
	} catch (err) {
		statsError = daily ? 'Daily sync interrupted.' : 'Daily totals unavailable.';
		if (err.message === 'Invalid daily totals') statsError += ' Mafia returned invalid counters.';
		if (retries < 2) retryTimer = setTimeout(function () {
			syncYield('retry');
		}, 1000 * ++retries);
	}
	displayYield();
}

function syncYield(op, cost) {
	var entry = null;
	if (op === 'add') {
		var counts = gemCounts();
		entry = { op: 'add', tag: waveKey + '-' + spent, adv: cost };
		GEMS.forEach(function (key) { entry[key] = counts[key] - (savedWave[key] || 0); });
		savedWave = counts;
	}
	// Refresh can arrive in the middle of a pickup. Serialize reads and writes.
	statsChain = statsChain.then(function () { return updateDaily(op, entry); });
	return statsChain;
}

function node(parent, tag, cls, text) {
	var el = document.createElement(tag);
	if (cls) el.className = cls;
	if (text) el.textContent = text;
	parent.appendChild(el);
	return el;
}

// Small faceted cuts. Labels carry the meaning even without color.
function stone(parent, i) {
	var cuts = [
		'7,3 17,3 22,10 12,22 2,10',
		'7,2 17,2 22,9 19,18 12,22 5,18 2,9',
		'12,1 21,9 20,17 12,23 4,17 3,9',
		'7,2 17,2 21,6 21,18 17,22 7,22 3,18 3,6',
		'12,1 21,6 21,17 12,23 3,17 3,6',
		'12,1 20,7 18,20 12,23 4,18 5,8'
	];
	var icon = node(parent, 'span', 'ehlstone stone' + i);
	icon.setAttribute('aria-hidden', 'true');
	icon.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor">' +
		'<polygon points="' + cuts[i] + '"/>' +
		'<polygon points="' + cuts[i] + '" fill="white" opacity=".23"/>' +
		'<path d="M4 9L12 5L20 9L12 17Z" fill="currentColor"/>' +
		'<path d="M4 9L12 5L9 10Z" fill="white" opacity=".8"/>' +
		'<path d="M12 5L20 9L9 10Z" fill="white" opacity=".34"/>' +
		'<path d="M20 9L12 17L9 10Z" fill="#122b3a" opacity=".33"/>' +
		'<path d="M4 9L9 10L12 17Z" fill="white" opacity=".12"/></svg>';
}

function addYield(b) {
	var header = node(b, 'div', 'ehlyield');
	[['ehlwave', 'This wave'], ['ehlday', 'Today']].forEach(function (row) {
		var section = node(header, 'div', 'ehlmetric');
		var group = node(section, 'div', 'ehltotal');
		node(group, 'span', 'ehlscope', row[1]);
		node(group, 'strong').id = row[0] + 'total';
		node(group, 'span', 'ehlunit', 'gems');
		var rates = node(section, 'div', 'ehlrates');
		[['adv', 'adv'], ['avg', 'gems/adv']].forEach(function (col) {
			var line = node(rates, 'div');
			node(line, 'b').id = row[0] + col[0];
			node(line, 'span', '', col[1]);
		});
	});
	var gems = node(b, 'div', 'ehlsplit');
	gems.setAttribute('role', 'group');
	gems.setAttribute('aria-label', 'Gems this wave and today');
	var keyLabel = node(gems, 'div', 'ehlkey');
	node(keyLabel, 'b', '', 'Wave');
	node(keyLabel, 'span', '', ' / Today');
	GEMS.forEach(function (key, i) {
		var group = node(gems, 'div', 'ehlgem');
		stone(group, i);
		node(group, 'span', 'ehlgemname', key[0].toUpperCase() + key.slice(1));
		var data = node(group, 'div', 'ehlgemdata');
		node(data, 'b').id = 'ehlwave' + key;
		node(data, 'span', 'ehlslash', ' / ');
		node(data, 'span').id = 'ehlday' + key;
		group.title = 'Hell ' + key + ' · this wave / today';
	});
	node(b, 'div', 'ehlsync').id = 'ehlsync';
	loadingStats = true;
	syncYield('load').finally(function () { loadingStats = false; drawStatus(); });
}

// --------------------------------------------------------------- the status

function drawStatus() {
	displayYield();
	var panel = document.getElementById(BAR_ID);
	if (panel) panel.classList.toggle('ehlactive', !!running);
	var log = document.getElementById(LOG_ID);
	if (log) {
		var unit = running ? running.unit : '';
		if (running) {
			log.innerHTML = 'Working: <b>' + spent + '</b> of ' + want + ' '
				+ plural(want, unit) + (where ? ' · ' + esc(where) : '');
		} else if (want && !where && spent === want) {
			log.innerHTML = 'Wave complete · <b>' + spent + '</b> of ' + want + ' adv';
		} else if (want) {
			log.innerHTML = 'Stopped after <b>' + spent + '</b> of ' + want
				+ ' · ' + esc(where);
		} else {
			// A run that never began still has a reason, and it is the only
			// thing there is to say.
			log.innerHTML = where ? esc(where) : '';
		}
	}

	var gotEl = document.getElementById(GOT_ID);
	if (gotEl) {
		var names = Object.keys(got).sort(function (a, b) { return got[b] - got[a]; });
		gotEl.textContent = names.length
			? took + ' taken: '
				+ names.map(function (n) { return n + ' ' + got[n].toLocaleString(); }).join(', ')
			: '';
	}

	Object.keys(JOBS).forEach(function (k) {
		var go = document.getElementById(goId(k));
		if (!go) return;
		go.textContent = running && running.name === k ? 'Working…'
			: k === 'vein' ? 'Mine veins' + (pageFilter() ? ' · filtered' : '') : 'Take piles';
		var box = document.getElementById(boxId(k));
		if (box) box.disabled = busy();
		// BOTH buttons go dead while either runs. One loop at a time: they
		// share the queue, the counters and the totals line, and two at once
		// would interleave into nonsense.
		go.title = goLabel(k);
		go.disabled = busy() || (k === 'pile' && editing);
	});
	var sel = document.getElementById(ELEM_ID);
	if (sel) sel.disabled = busy();
	if (veinOrderBox) veinOrderBox.disabled = busy();
	var res = document.getElementById(RES_ID);
	if (res) {
		res.disabled = busy() || !resistanceTarget();
		res.textContent = maximizing ? 'Equipping…'
			: 'Maximize ' + (elem || 'all') + ' res';
	}
	if (settingsRow) {
		settingsRow.disabled = busy();
		saveButton.disabled = !editing;
	}
	if (log && skipped) log.appendChild(document.createTextNode(
		' · ' + skipped + ' blocked ' + plural(skipped, 'pile') + ' skipped'));
	var stop = document.getElementById(STOP_ID);
	if (stop) stop.style.display = running ? '' : 'none';
}

function esc(t) {
	return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')
		.replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The tooltip includes the adventure budget and the active filter or element.
function goLabel(k) {
	var n = turns[k], t = n + ' ' + plural(n, 'turn');
	if (k === 'vein') {
		var f = JOBS.vein.filtered ? pageFilter() : null;
		return 'Mine ' + t + ' of veins' + (f ? ' matching ' + quoted(f.text) : '')
			+ (JOBS.vein.farthest ? ', farthest from the entrance first' : '');
	}
	return 'Take ' + t + ' of ' + (elem ? elem + ' ' : '') + 'piles';
}

// ------------------------------------------------------- blocked Gem Piles
var options = null, editing = false, saving = false;
var controls = {}, settingsRow, shopLog, saveButton;
var skipped = 0, retried = null;

async function shopRequest(op, fields) {
	if (!window.ehlResPwd) throw new Error('Reload the labyrinth for a fresh session.');
	var r = await fetch('/crimbo26_shop.ash', {
		method: 'POST', credentials: 'same-origin', redirect: 'error',
		body: new URLSearchParams(Object.assign({ op: op, pwd: window.ehlResPwd }, fields))
	});
	if (!r.ok) throw new Error('Resistance helper HTTP ' + r.status);
	var data = await r.json();
	if (data.state === 'error') {
		if (op === 'boost') showShop(data);
		throw new Error(data.message);
	}
	if (!['ready', 'blocked', 'settings', 'snapshot'].includes(data.state)) {
		throw new Error('Invalid response. Check Mafia and reload the labyrinth.');
	}
	return data;
}

function showShop(data) {
	var policy = document.getElementById('ehlpolicy');
	if (policy) {
		policy.textContent = [data.casts ? 'Buffs on' : 'Buffs off',
			data.enabled ? 'Mall on · ' + number(data.perpile) + ' Meat/pile' : 'Mall off',
			data.skip ? 'Skip blocked' : 'Stop if blocked'].join('  ·  ');
		policy.classList.toggle('ehlarmed', data.enabled === true);
	}
	var charge = data.charged < 0 ? 'Check _crimbo26MallSpent'
		: data.enabled || data.charged ? 'Mall today · ' + number(data.charged)
			+ (data.enabled ? ' of ' + number(data.daily) : '') + ' Meat counted' : '';
	shopLog.textContent = [data.message, charge].filter(Boolean).join(' · ');
}

function readControls() {
	var fields = {};
	Object.keys(controls).forEach(function (key) {
		var input = controls[key];
		fields[key] = input.type === 'checkbox' ? input.checked : input.value;
	});
	return fields;
}

async function syncShop(op) {
	if (op !== 'load' && busy()) return;
	saving = true;
	drawStatus();
	try {
		var data = await shopRequest(op, op === 'save' ? readControls() : {});
		if (data.state !== 'settings') throw new Error('Settings were not confirmed.');
		options = data;
		Object.keys(controls).forEach(function (key) {
			var input = controls[key];
			if (input.type === 'checkbox') input.checked = data[key] === true;
			else input.value = data[key];
		});
		editing = false;
		showShop(data);
	} catch (err) {
		shopLog.textContent = err.message + (options ? '' : ' · Automatic recovery off');
	} finally {
		saving = false;
		drawStatus();
	}
}

function addShop(b) {
	var row = document.createElement('fieldset');
	row.id = 'ehlshop';
	settingsRow = row;
	var legend = document.createElement('legend');
	legend.textContent = 'When a pile needs more resistance';
	row.appendChild(legend);
	function field(key, label, hint, max) {
		var wrap = document.createElement('label');
		var input = document.createElement('input');
		input.id = 'ehlshop' + key;
		input.type = max ? 'number' : 'checkbox';
		if (max) {
			input.min = '0';
			input.max = String(max);
			input.value = '0';
			wrap.appendChild(document.createTextNode(label + ' '));
		}
		wrap.title = hint;
		wrap.appendChild(input);
		if (!max) wrap.appendChild(document.createTextNode(' ' + label));
		row.appendChild(wrap);
		controls[key] = input;
	}
	field('casts', 'Cast buffs first', 'Use current MP for eligible Maximizer spells.');
	field('enabled', 'Buy & use potions (player mall only)', 'Spend Meat only for a plan that covers the shortfall.');
	field('perpile', 'Meat/pile', 'Total cap for all potions for one blocked pile.', 999999999);
	field('daily', 'Meat/day', 'Cap across runs for this character until rollover.', 999999999);
	field('fallback', 'If no number, aim for', 'Only for a confirmed refusal with no level. Zero prevents spending in this case.', 999);
	field('skip', 'Skip blocked piles', 'Move on when resistance is still too low.');
	saveButton = document.createElement('button');
	saveButton.type = 'button';
	saveButton.textContent = 'Save';
	saveButton.addEventListener('click', function () { syncShop('save'); });
	row.appendChild(saveButton);
	shopLog = document.createElement('span');
	shopLog.setAttribute('role', 'status');
	shopLog.className = 'ehlshoplog';
	row.addEventListener('input', function () {
		editing = true;
		shopLog.textContent = 'Save settings before taking piles.';
		drawStatus();
	});
	var details = node(b, 'details', 'ehlsettings');
	var summary = node(details, 'summary');
	node(summary, 'strong', '', 'Resistance & spending');
	node(summary, 'span', 'ehlpolicy').id = 'ehlpolicy';
	details.appendChild(row);
	details.addEventListener('toggle', function () {
		if (editing) details.open = true;
	});
	b.appendChild(shopLog);
	syncShop('load');
}

// The "need some protection" flavor text also appears on successful piles.
// Only use it without a numeric requirement if pickup is missing or refused.
function resistanceGate(doc) {
	var text = (doc.body.textContent || '').replace(/\s+/g, ' ');
	var title = /Pile of (hot|cold|spooky|stench|sleaze) Gems/i.exec(text);
	if (!title || acquired(text) || /out of adventures|(?:not|don't have) enough adventures|too drunk|beaten up|already taken|not enough turns/i.test(text)) return null;
	var kind = title[1].toLowerCase();
	if (elem && elem.toLowerCase() !== kind) return null;
	var m = /requires\s+(\d+)\s+(hot|cold|spooky|stench|sleaze)\s+resistance/i.exec(text);
	if (m && m[2].toLowerCase() === kind && +m[1] > 0 && +m[1] <= 999) {
		return { kind: kind, required: +m[1] };
	}
	if (!m && !/requires\s+\d/i.test(text) &&
			text.toLowerCase().includes('need some ' + kind + ' protection to pick them up')) {
		return { kind: kind, required: 0 };
	}
	return null;
}

async function pileSnapshot(e) {
	var data = await shopRequest('snapshot', { kind: e.kind });
	if (data.state !== 'snapshot' || !data.gem ||
			![data.quantity, data.turns, data.adventures].every(Number.isSafeInteger)) {
		throw new Error('Cannot check pile inventory. Update the relay scripts and reload.');
	}
	return data;
}

async function countPoint(cost) {
	spent += cost;
	took++;
	gone = 0;
	drawStatus();
	await syncYield('add', cost);
	if (running) timer = setTimeout(step, PAUSE_MS);
}

// A vein can give any gem regardless of the pile element selector.
// These reads are local to Mafia and never invoke the shopping endpoint.
async function veinSnapshot() {
	var data = await statsRequest({ op: 'inventory', pwd: window.ehlResPwd });
	if (!GEMS.concat(['turns', 'adventures']).every(function (key) {
		return Number.isSafeInteger(data[key]) && data[key] >= 0;
	})) throw new Error('Cannot check vein inventory. Update the relay scripts and reload.');
	return data;
}

async function settledVein(e, before, cost, text, submitted) {
	var after = await veinSnapshot(), used;
	for (var pass = 0; pass < 2; pass++) {
		used = Math.max(after.turns - before.turns, before.adventures - after.adventures, 0);
		if (used > cost || GEMS.some(function (k) { return after[k] < before[k]; })) {
			stop('unexpected inventory or turn change at ' + e.xy + ' — check the gCLI');
			return true;
		}
		var gained = false;
		GEMS.forEach(function (k) {
			var n = after[k] - before[k];
			if (n <= 0) return;
			var name = 'Hell ' + k;
			got[name] = (got[name] || 0) + n;
			gained = true;
		});
		// Never add the same reward from both inventory and page text.
		if (gained || collect(text)) {
			await countPoint(used || cost);
			return true;
		}
		if (!submitted && !used) return false;
		if (!pass) {
			// Give a delayed receipt one local recheck. Never resubmit the choice.
			await new Promise(function (resolve) { setTimeout(resolve, 200); });
			after = await veinSnapshot();
		}
	}
	if (used) {
		spent += used;
		await syncYield('add', used);
	}
	stop('unconfirmed vein reward at ' + e.xy + ' — check the gCLI before continuing');
	return true;
}

// Check before allowing another submission, skip or shop. A redirect may
// hide the reward from the DOM, or show the pickup button alongside it.
async function settledPile(e, before, cost, text) {
	var after = await pileSnapshot(e);
	var gained = after.quantity - before.quantity;
	var used = Math.max(after.turns - before.turns, before.adventures - after.adventures);
	if (before.gem !== after.gem || gained < 0 || used > cost) {
		stop('unexpected inventory or turn change at ' + e.xy + ' — check the gCLI');
		return true;
	}
	if (gained > 0) {
		got[after.gem] = (got[after.gem] || 0) + gained;
		await countPoint(cost);
		return true;
	}
	// Accept an explicit matching reward even if local inventory lags.
	if (collect(text, before.gem)) {
		await countPoint(cost);
		return true;
	}
	if (used > 0 || acquired(text)) {
		spent += Math.max(0, used);
		if (used > 0) await syncYield('add', used);
		stop('unconfirmed ' + before.gem + ' pickup at ' + e.xy + ' — check the gCLI before continuing');
		return true;
	}
	return false;
}

async function blockedPile(doc, e, gate, before, cost) {
	if (gate.kind !== e.kind) return stop('unexpected pile element at ' + e.xy);
	var choice = choiceNumber(doc);
	if (choice && choice !== '1652') return stop('unexpected choice ' + choice + ' at ' + e.xy);
	if (!running) return;
	var target = gate.required || (options && options.fallback);
	var why = e.xy + ' needs ' + (gate.required || 'more') + ' ' + gate.kind + ' resistance';
	where = why;
	drawStatus();

	// Close the point before trying to cast, buy, or open another one.
	var left = parse(await get('crimbo26.php?action=leave'));
	if (await settledPile(e, before, cost, left.body.textContent || '')) return;
	if (!running) return;
	if (choiceNumber(left) || left.querySelector('form[action*="fight.php"], input[type="password"]')) {
		return stop('could not leave the pile at ' + e.xy + ' safely');
	}
	if (options && (options.casts || options.enabled) && target > 0 && retried !== e.i) {
		where = 'Checking ' + gate.kind + ' resistance for ' + e.xy;
		drawStatus();
		var data = await shopRequest('boost', Object.assign(readControls(), gate));
		if (data.state === 'settings') throw new Error('Missing resistance result.');
		showShop(data);
		if (data.level > 0) document.getElementById(RES_LOG_ID).textContent =
			gate.kind + ' resistance ' + data.level;
		if (!running) return;
		if (data.state === 'ready' && data.level >= target) {
			retried = e.i;
			queues.pile.unshift(e);
			timer = setTimeout(step, PAUSE_MS);
			return;
		}
		why += ' · ' + data.message;
	}
	if (retried === e.i) why += ' · still blocked after retry';
	if (!gate.required && !target) why += ' · no level given, fallback off';
	if (!options || !options.skip) {
		delete tried.pile[e.i];
		return stop(why);
	}
	skippedPiles.push(e.i);
	skipped++;
	gone++;
	where = 'Skipped ' + why;
	drawStatus();
	timer = setTimeout(step, PAUSE_MS);
}

// ---------------------------------------------------------------- the loop

function busy() { return !!running || pendingPoint || maximizing || saving || loadingStats; }

function stop(why) {
	running = null;
	if (timer) { clearTimeout(timer); timer = 0; }
	where = why;
	drawStatus();
}

// Refill marks queued points as tried. Release only unvisited entries when
// the selection changes so a new wave cannot repeat a completed pickup.
function releaseQueue(k) {
	queues[k].forEach(function (e) { delete tried[k][e.i]; });
	queues[k] = [];
}

async function start(k) {
	if (busy() || (k === 'pile' && editing)) return;
	skipped = 0;
	got = {};
	savedWave = {};
	waveKey = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
	retried = null;
	var job = JOBS[k];
	if (job.filtered && filterText() !== veinFilter) {
		releaseQueue(k);
		veinFilter = filterText();
	}
	var all = refill(job);
	if (all === null) {
		where = 'the labyrinth has not finished loading';
		want = spent = took = 0;
		drawStatus();
		return;
	}
	running = job;
	want = turns[k];
	spent = 0;
	took = 0;
	gone = 0;
	where = '';
	// Pick up rollover and any gains from a different relay tab.
	loadingStats = true;
	drawStatus();
	await syncYield('load');
	loadingStats = false;
	drawStatus();
	if (running) step();
}

async function step() {
	var job = running;
	if (!job) return;

	if (spent >= want) {
		return stop('');
	}
	// Finish any room already opened, then require a new click for a new filter.
	if (job.filtered && filterText() !== veinFilter) {
		return stop('vein filter changed · press Mine veins to use the new filter');
	}
	if (gone >= MAX_GONE[job.name]) {
		return stop(MAX_GONE[job.name] + ' ' + plural(2, job.name) + ' in a row gave '
			+ 'nothing' + (job.elements
				? ' — either they have all been taken or you have no protection for them'
				: ', so the list is out of date — press Refresh and try again'));
	}

	if (!queues[job.name].length) {
		var added = refill(job);
		if (added === null) return stop('the page stopped answering for the room list');
		if (!added) {
			var none = job.filtered ? pageFilter() : null;
			return stop('no ' + (job.elements && elem ? elem + ' ' : '')
				+ plural(2, job.name)
				+ (none ? ' match ' + quoted(none.text) : ' left'));
		}
	}

	var e = queues[job.name].shift();
	pendingPoint = true;
	where = e.t + ' at ' + e.xy;
	drawStatus();

	try {
		var before = job.elements ? await pileSnapshot(e) : await veinSnapshot();
		if (!running) { queues[job.name].unshift(e); return; }
		var doc = parse(await get(e.h));
		var act = action(doc, job);
		var cost = act ? job.units(act.label) : 1;
		var opened = doc.body.textContent || '';
		if (job.elements ? await settledPile(e, before, cost, opened)
				: await settledVein(e, before, cost, opened, false)) return;
		if (!running) { queues[job.name].unshift(e); return; }
		if (job.elements && !act) {
			var gate = resistanceGate(doc);
			if (gate) return await blockedPile(doc, e, gate, before, cost);
		}
		if (!act) {
			var c = choiceNumber(doc);
			if (c) {
				return stop('the point of interest at ' + e.xy + ' opened choice '
					+ c + ' instead of a ' + job.name + ' — answer it in the '
					+ 'game before running this again');
			}
			if (job.elements) skippedPiles.push(e.i);
			gone++;
			drawStatus();
			timer = setTimeout(step, PAUSE_MS);
			return;
		}

		if (spent + cost > want) {
			return stop('the next ' + job.name + ' costs ' + cost + ' '
				+ plural(cost, job.unit) + ' and ' + (want - spent) + ' of the '
				+ want + ' asked for ' + (want - spent === 1 ? 'is' : 'are') + ' left');
		}

		// Finish accounting for an already submitted choice even after Stop.
		var rdoc = parse(await submit(act));
		var text = rdoc.body.textContent || '';
		if (!job.elements) return await settledVein(e, before, cost, text, true);
		if (await settledPile(e, before, cost, text)) return;
		var repeated = action(rdoc, job);
		if (running && act.choice === '1652' && (repeated || /requires\s+\d+/i.test(text))) {
			var refusal = resistanceGate(rdoc);
			if (refusal) return await blockedPile(rdoc, e, refusal, before, cost);
		}
		return stop('the pile at ' + e.xy + ' gave nothing — ' + firstWords(text));
	} catch (err) {
		stop('stopped on an error: ' + (err && err.message ? err.message : err));
	} finally {
		pendingPoint = false;
		if (!running) drawStatus();
	}
}

// Enough of KoL's own words to say why it refused, and no more: the status line
// is one line, and the game's answer to "you have no adventures left" is short
// and at the top of it.
function firstWords(text) {
	var t = String(text).replace(/\s+/g, ' ').trim();
	return t.length > 160 ? t.slice(0, 160) + '…' : (t || 'it said nothing');
}

// ------------------------------------------------------------------ the bar

// UNDER crimbo26_dist.js's ROW WHEN THERE IS ONE, under the page's filter box
// when there is not. The two files are independent -- this one needs nothing
// from that one -- and the fallback is what keeps that true: either can be
// removed without the other losing its place.
function bar() {
	var b = document.getElementById(BAR_ID);
	if (b) return b;
	var after = document.getElementById('ehlbar');
	if (!after) {
		var clear = document.getElementById('accclear');
		after = clear && clear.parentNode;
	}
	if (!after || !after.parentNode) return null;
	b = document.createElement('div');
	b.id = BAR_ID;
	after.parentNode.insertBefore(b, after.nextSibling);
	return b;
}

function addJob(b, k) {
	var job = JOBS[k];
	var label = document.createElement('label');
	label.htmlFor = boxId(k);
	label.title = k === 'vein'
		? 'How many adventures to spend mining Gem Veins that match the Filter box above'
		: 'How many adventures to spend taking Gem Piles, farthest from the '
			+ 'entrance first. Check the resistance settings below before starting.';
	var box = document.createElement('input');
	box.type = 'number';
	box.id = boxId(k);
	box.min = '1';
	box.max = String(job.max);
	box.value = String(turns[k]);
	box.setAttribute('aria-label', (k === 'vein' ? 'Vein' : 'Pile') + ' adventures');
	box.addEventListener('change', function () {
		turns[k] = clamp(k, +box.value);
		box.value = String(turns[k]);
		try { localStorage.setItem(numKey(k), String(turns[k])); } catch (e) {}
		drawStatus();
	});
	label.appendChild(box);
	label.appendChild(document.createTextNode(' adv'));
	b.appendChild(label);

	var go = document.createElement('button');
	go.id = goId(k);
	go.type = 'button';
	go.textContent = goLabel(k);
	go.addEventListener('click', function () { start(k); });
	b.appendChild(go);
}

function addVeinOrder(parent) {
	var label = node(parent, 'label');
	label.title = 'Mine matching veins by straight-line distance from the entrance, starting with the farthest.';
	veinOrderBox = node(label, 'input');
	veinOrderBox.type = 'checkbox';
	veinOrderBox.id = 'ehlmineveinfar';
	veinOrderBox.checked = JOBS.vein.farthest;
	veinOrderBox.addEventListener('change', function () {
		// Rebuild from the live list on the next wave, including when switching
		// back to game order. Keep completed pickups marked as tried.
		releaseQueue('vein');
		JOBS.vein.farthest = veinOrderBox.checked;
		try { localStorage.setItem(VEIN_ORDER_KEY, veinOrderBox.checked ? '1' : ''); } catch (e) {}
		drawStatus();
	});
	label.appendChild(document.createTextNode(' Farthest veins first'));
}

// WHICH ELEMENT, and "Any" for all five. A menu rather than five checkboxes:
// one element at a time is what the page can act on, and five boxes would
// invite a two-element answer it cannot give.
//
// Filled from the groups the page is showing, and refilled when the page has
// finished loading them -- at the moment this runs the room fetch is normally
// still out, so the only honest first state is "Any" on its own.
function addElements(b) {
	var sel = document.createElement('select');
	sel.id = ELEM_ID;
	sel.setAttribute('aria-label', 'Pile element');
	sel.title = 'Take only piles of one element, or Any for all of them';
	sel.addEventListener('change', function () {
		releaseQueue('pile');
		elem = sel.value;
		try { localStorage.setItem(ELEM_KEY, elem); } catch (e) {}
		drawStatus();
	});
	b.appendChild(sel);
	fillElements();
}

function fillElements() {
	var sel = document.getElementById(ELEM_ID);
	if (!sel) return;
	var els = pileElements();
	// The remembered element is kept in the menu even when no pile of it is
	// showing, so a reload in the middle of a Cold run does not silently turn
	// into an Any run.
	if (elem && els.indexOf(elem) < 0) els.push(elem);
	var wanted = [''].concat(els.sort());
	var have = Array.prototype.map.call(sel.options, function (o) { return o.value; });
	if (String(have) === String(wanted)) return;
	sel.innerHTML = '';
	wanted.forEach(function (v) {
		var o = document.createElement('option');
		o.value = v;
		o.textContent = v || 'Any element';
		sel.appendChild(o);
	});
	sel.value = elem;
	drawStatus();
}

function resistanceTarget() {
	if (!elem) return 'elemental';
	return /^(hot|cold|spooky|stench|sleaze)$/i.test(elem) ? elem.toLowerCase() : '';
}

async function equipResistance() {
	var target = resistanceTarget();
	if (busy() || !target) return;
	var log = document.getElementById(RES_LOG_ID);
	var pwd = window.ehlResPwd;
	if (!pwd) {
		log.textContent = 'Reload the labyrinth to refresh your session.';
		return;
	}
	maximizing = true;
	log.textContent = 'Maximizing ' + target + ' resistance…';
	drawStatus();
	try {
		var reply = await fetch('/crimbo26_res.ash', {
			method: 'POST',
			credentials: 'same-origin',
			redirect: 'error',
			body: new URLSearchParams({ pwd: pwd, target: target })
		});
		if (!reply.ok) throw new Error('HTTP ' + reply.status);
		var result = (await reply.text()).trim();
		if (!result.startsWith('OK ')) {
			log.textContent = result && result.length < 120 && !result.includes('<')
				? result : 'Unexpected Maximizer reply. Check the gCLI.';
			return;
		}
		log.textContent = 'Resistance levels · ' + result.slice(3);
		skippedPiles.forEach(function (id) { delete tried.pile[id]; });
		skippedPiles = [];
	} catch (err) {
		log.textContent = 'Cannot confirm the gear change. Check equipment and the gCLI. '
			+ err.message;
	} finally {
		maximizing = false;
		drawStatus();
	}
}

function addResistance(b) {
	var btn = document.createElement('button');
	btn.id = RES_ID;
	btn.type = 'button';
	btn.title = 'Equip gear for the selected resistance. Any element maximizes the sum '
		+ 'of all five. Gear stays equipped. No piles are taken.';
	btn.addEventListener('click', equipResistance);
	b.appendChild(btn);
	var log = document.createElement('span');
	log.id = RES_LOG_ID;
	log.className = 'c26status';
	log.setAttribute('role', 'status');
	b.appendChild(log);
}

function build() {
	var b = bar();
	if (!b || document.getElementById(goId('vein'))) return;

	addYield(b);
	document.addEventListener('click', function (event) {
		if (event.target.closest('#ehlrefresh')) syncYield('load');
	});
	var actions = node(b, 'div', 'ehlactions');
	var piles = node(actions, 'div', 'ehlpiles');
	addElements(piles);
	addJob(piles, 'pile');
	var veins = node(actions, 'div', 'ehlveins');
	addJob(veins, 'vein');
	addVeinOrder(veins);
	addResistance(actions);
	var status = node(b, 'div', 'ehlprogress');

	var halt = document.createElement('button');
	halt.id = STOP_ID;
	halt.type = 'button';
	halt.textContent = 'Stop';
	halt.style.display = 'none';
	halt.title = 'Finish the one in hand and do no more';
	halt.addEventListener('click', function () { stop('stopped by hand'); });
	status.appendChild(halt);

	var log = document.createElement('span');
	log.id = LOG_ID;
	log.className = 'c26status';
	log.setAttribute('role', 'status');
	status.appendChild(log);

	// WHAT CAME OUT, on a line of its own. It is the answer rather than a
	// control, it grows as the run goes on, and it is the part worth reading
	// afterwards -- so it is not squeezed in beside the number boxes.
	var gotEl = document.createElement('p');
	gotEl.id = GOT_ID;
	gotEl.className = 'c26status';
	status.appendChild(gotEl);
	addShop(b);

	// The rooms arrive from a fetch that is normally still out at this point,
	// so the element menu is filled again once they land. Cheap, and a no-op
	// once the menu matches.
	setInterval(fillElements, 2000);

	// THE BUTTON NAMES THE FILTER, so it cannot be left saying what the box
	// said a moment ago. The page has its own listener on this box and both
	// run; this one redraws nothing but our own row. Reading the box on every
	// draw rather than remembering it is what keeps the two in step.
	var fbox = document.getElementById('accfilter');
	if (fbox) fbox.addEventListener('input', function () { drawStatus(); });

	drawStatus();
}

// The tag is spliced in before </body>, so #acc and its filter box exist by the
// time this runs. The guard is here because that placement is crimbo26.ash's to
// choose and this file should not break if it moves.
if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', build);
} else {
	build();
}

})();
