// Optional offline test. Run from the repository root with Playwright installed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function run(browser, scenario, overrides = {}, turns = 1) {
	const page = await browser.newPage();
	try {
		page.setDefaultTimeout(3000);
		if (scenario === 'diamonds') {
			await page.setContent('<div id="acc"><p><input id="accfilter"><button id="accclear">Clear</button></p>' +
				'<div id="accfight"></div><div id="accpoi"></div><div id="accdig"></div></div>');
		} else await page.setContent('<div id="acc"><input id="accfilter"><p id="ehlbar"><button id="ehlrefresh">Refresh</button></p></div>');
		await page.evaluate(({ scenario, overrides }) => {
			const prefs = { casts: false, enabled: false, skip: false, daily: 0,
				perpile: 0, fallback: 0, charged: 0, ...overrides };
			window.ehlResPwd = 'fixture';
			window.calls = [];
			const spooky = scenario.startsWith('spooky');
			const kind = spooky ? 'Spooky' : 'Stench';
			const title = 'Pile of ' + kind + ' Gems';
			const points = Array.from({ length: spooky ? 11 : 2 }, (_, i) => ({
				i, t: 'A ' + title, xy: i ? '1, 0' : spooky ? '325, 598' : '315, -617',
				h: 'pile' + (i ? 1 : 2)
			}));
			const vein = { i: 20, t: 'Diamond', xy: '5, 5', h: 'vein' };
			const veins = [vein, { i: 21, t: 'Diamond', xy: '6, 6', h: 'vein2' },
				{ i: 22, t: 'Ruby', xy: '7, 7', h: 'vein3' }];
			if (scenario === 'diamonds') {
				veins[0].t = 'The Deep-Frozen Museum';
				veins[1].t = 'The Calamitous Quarry';
				const field = document.getElementById('accfilter');
				field.addEventListener('input', () => {
					window.visible = veins.filter(v => new RegExp(field.value).test(v.t)).map(v => v.h);
				});
				document.getElementById('accclear').onclick = () => { field.value = ''; };
			}
			if (scenario.startsWith('vein')) {
				veins.length = 0;
				const n = scenario === 'veinLong' ? 74 : scenario === 'veinSyncMixed' ? 28 : 5;
				for (let i = 0; i < n; i++) veins.push({ i: 50 + i, t: 'A Gem Vein', xy: i + ', 2', h: 'vein' + i });
			}
			window.c26acc = () => ({ poi: { [title]: points, 'Gem Vein': veins } });
			const day = { day: 555, adv: 0, diamond: 0, ruby: 0, sapphire: 0, emerald: 0, hematite: 0, amethyst: 0 };
			if (scenario === 'veinFive') Object.assign(day, { adv: 373, ruby: 4608, sapphire: 1346,
				emerald: 9860, hematite: 4794, amethyst: 5424 });
			const stock = { diamond: 320, ruby: 13, sapphire: 24, emerald: 8, hematite: 4794, amethyst: 42 };
			let late = false, lastTag = '', adds = 0;
			window.online = false;
			window.statActions = [];
			if (scenario.startsWith('veinSync')) Object.assign(day, { adv: 378, hematite: 4817 });
			const mine = button => button.replace('Pick them Up (1)', 'Mine the Vein (1 Adventure)');
			const timeout = window.setTimeout;
			window.setTimeout = (fn, ms) => timeout(fn, ms === 900 ? 10 : ms);
			const room = '<b>A ' + title + '</b>You find a pile of ' +
				(spooky ? 'Hell hematite' : 'Hell emeralds') + ". You're going to need some " +
				kind.toLowerCase() + ' protection to pick them up.';
			const button = room + '<form><input name="whichchoice" value="1652">' +
				'<input name="option" value="1"><input name="pwd" value="fixture">' +
				'<input type="submit" value="Pick them Up (1)"></form>';
			const blocked = room + '<input type="button" disable="" value="Pick them Up (1)">' +
				'(requires <b>51</b> ' + kind.toLowerCase() + ' resistance)';
			let boosted = false, current, quantity = 239, used = 0;
			function gain() {
				quantity += scenario === 'spookyWave' ? [102, 64, 78, 74, 76, 78, 78, 60, 60, 60][used] : 102;
				used++;
			}
			window.fetch = async (url, init) => {
				if (url === '/crimbo26_stats.ash') {
					const fields = Object.fromEntries(init.body);
					if (fields.op === 'inventory') {
						const snap = { ...stock, turns: 500 + used, adventures: 150 - used };
						if (late) { stock.diamond += 5; late = false; }
						return Response.json(snap);
					}
					window.statActions.push(fields.op);
					if (fields.op === 'add') {
						adds++;
						if (scenario === 'spookyStatsFail' || (['veinSyncRefresh', 'veinSyncMixed'].includes(scenario) && !window.online)) {
							return new Response('', { status: 500 });
						}
						if (scenario === 'veinSyncRejected' && adds === 1) return Response.json({});
						if (lastTag !== fields.tag) {
							for (const key in day) if (key !== 'day') day[key] += Number(fields[key]);
							lastTag = fields.tag;
						}
						if (scenario === 'veinSyncLost' && adds === 1) throw new Error('Response lost after save');
					}
					return Response.json(day);
				}
				if (url === '/crimbo26_shop.ash') {
					const fields = Object.fromEntries(init.body);
					if (fields.op === 'snapshot') {
						if (fields.kind !== kind.toLowerCase()) throw new Error('Wrong gem');
						return Response.json({ state: 'snapshot', quantity, turns: 400 + used,
							adventures: 70 - used, gem: spooky ? 'Hell hematite' : 'Hell emerald' });
					}
					if (fields.op === 'load') return Response.json({ ...prefs, state: 'settings' });
					if (fields.op === 'save') {
						for (const key of ['casts', 'enabled', 'skip']) prefs[key] = fields[key] === 'true';
						for (const key of ['daily', 'perpile', 'fallback']) prefs[key] = Number(fields[key]);
						return Response.json({ ...prefs, state: 'settings' });
					}
					calls.push([fields.op, fields.kind, fields.required]);
					boosted = true;
					const state = scenario === 'budget' ? 'blocked' : scenario === 'error' ? 'error' : 'ready';
					return Response.json({ ...prefs, state, level: state === 'ready' ? (spooky ? 52 : 55) : 46,
						message: state === 'error' ? 'Purchase unconfirmed' : 'Checked' });
				}
				calls.push(url);
				if (url === 'crimbo26.php?action=leave') {
					if (scenario === 'spookyLate' && boosted) gain();
					return new Response('Left');
				}
				if (url === 'choice.php') {
					if (scenario.startsWith('vein')) {
						if (scenario === 'veinEmpty') return new Response(mine(button));
						used++;
						if (scenario === 'veinSyncMixed') {
							if (used <= 9) stock.sapphire += 92;
							else stock.amethyst += used === 28 ? 78 : 82;
							return new Response('Back to the labyrinth');
						}
						if (scenario === 'veinFive') {
							stock.hematite += [6, 4, 5, 3, 5][used - 1];
							return new Response('You acquire <span>some gems</span>');
						}
						if (scenario === 'veinLong') {
							stock.diamond += used % 2 ? 4 : 5;
							return new Response(used % 2 ? mine(button) : 'Back to the labyrinth');
						}
						if (scenario === 'veinOnlyTurn') return new Response('You acquire an effect: Lucky');
						if (scenario === 'veinLate') { late = true; return new Response('Done'); }
						stock.diamond += 4;
						stock.ruby += 2;
						return new Response(mine(button) + 'You acquire Hell diamond (4) You acquire 2 Hell rubies');
					}
					if (current === 'vein' && scenario === 'changedFilter') {
						document.getElementById('accfilter').value = 'Ruby';
					}
					if (current.startsWith('vein')) return new Response('You acquire Hell diamond (7)' +
						'You acquire 3 Hell rubies You acquire an item: rock');
					if (spooky) {
						if (scenario === 'spookyTurnOnly') used++;
						else if (scenario !== 'spookyLate' && scenario !== 'spookyText') gain();
						if (scenario === 'spookyBoth' || scenario === 'spookyText') {
							return new Response(button + 'You acquire <b>Hell hematite</b> (102)');
						}
						return new Response(button);
					}
					if (current === 'pile2' && scenario === 'refusal' && !boosted) return new Response(button);
					if (scenario === 'noTurns') return new Response(button + 'Out of adventures');
					return new Response('You acquire an item: Hell emerald');
				}
				current = url;
				if (scenario === 'veinAuto') {
					stock.diamond += 4;
					used++;
					return new Response(mine(button));
				}
				if (scenario.startsWith('vein')) return new Response(mine(button));
				if (url.startsWith('vein')) return new Response(button.replace('Pick them Up (1)', 'Mine the Vein (2 Adventures)'));
				if (scenario === 'spookyAuto' && boosted) gain();
				if (scenario === 'other') return new Response('<input name="whichchoice" value="999">');
				if (url === 'pile1' || (boosted && scenario !== 'repeat') ||
						['refusal', 'noTurns', 'normal'].includes(scenario)) return new Response(button);
				return new Response(blocked);
			};
		}, { scenario, overrides });
		if (scenario === 'diamonds') await page.addScriptTag({ path: 'relay/crimbo26_dist.js' });
		await page.addScriptTag({ path: 'relay/crimbo26_mine.js' });
		const ready = () => page.waitForFunction(() => !document.querySelector('#ehlminepilego').disabled);
		await ready();
		if (scenario === 'diamonds') {
			const box = page.getByLabel('Filter diamonds');
			const filter = page.locator('#accfilter');
			const prior = 'Deep-Frozen|Ruby';
			await filter.fill(prior);
			await box.check();
			const pattern = new RegExp(await filter.inputValue());
			for (const prefix of ('Awful Bestial Calamitous Detestable Evil Fiendish Grody Horrible Insufferable ' +
				'Junk Karmic Loathsome Malignant Nasty Obscene Pernicious Quiet Ruined Scary Terrible ' +
				'Uninviting Vexatious Wretched').split(' ')) assert(pattern.test('The ' + prefix + ' Mine'), prefix);
			assert.deepEqual(await page.evaluate(() => window.visible), ['vein2']);
			await page.fill('#ehlmineveinn', '4');
			await page.click('#ehlmineveingo');
			await ready();
			assert.deepEqual(await page.evaluate(() => window.calls), ['vein2', 'choice.php']);
			await box.uncheck();
			assert.equal(await filter.inputValue(), prior);
			await box.check();
			await filter.fill('Ruby');
			assert.equal(await box.isChecked(), false);
			await box.check();
			await page.click('#accclear');
			assert.equal(await box.isChecked(), false);
			assert.equal(await filter.inputValue(), '');
			assert.deepEqual(await page.evaluate(() => window.visible), ['vein', 'vein2', 'vein3']);
			return;
		}
		if (scenario === 'filter' || scenario === 'changedFilter') {
			const mine = async (filter, budget) => {
				await page.fill('#accfilter', filter);
				await page.fill('#ehlmineveinn', String(budget));
				await page.click('#ehlmineveingo');
				await ready();
			};
			await mine('Diamond', scenario === 'filter' ? 2 : 4);
			assert.deepEqual(await page.evaluate(() => window.calls), ['vein', 'choice.php']);
			await mine('No match', 2);
			assert.deepEqual(await page.evaluate(() => window.calls), ['vein', 'choice.php']);
			await mine('Ruby', 2);
			await mine('Diamond', 2);
			assert.deepEqual(await page.evaluate(() => window.calls),
				['vein', 'choice.php', 'vein3', 'choice.php', 'vein2', 'choice.php']);
			return;
		}
		if (scenario === 'refusal') {
			await page.click('.ehlsettings summary');
			await page.check('#ehlshopenabled');
			await page.fill('#ehlshopperpile', '1000');
			await page.fill('#ehlshopdaily', '2000');
			await page.fill('#ehlshopfallback', '51');
			assert(await page.isDisabled('#ehlminepilego'));
			await page.click('#ehlshop button');
			await ready();
		}
		const job = scenario.startsWith('vein') ? 'vein' : 'pile';
		await page.fill('#ehlmine' + job + 'n', String(turns));
		await page.click('#ehlmine' + job + 'go');
		await ready();
		const metrics = () => page.evaluate(() =>
			['ehlwavetotal', 'ehlwaveadv', 'ehlwaveavg', 'ehldaytotal', 'ehldayadv', 'ehldayavg']
				.map(id => document.getElementById(id).textContent));
		if (scenario === 'veinSyncMixed') {
			const wave = ['2,382', '28', '85.07', '7,199', '406', '17.73'];
			assert.deepEqual(await metrics(), wave);
			assert.match(await page.textContent('#ehlsync'), /pending/i);
			await page.evaluate(() => { window.online = true; });
			await page.click('#ehlrefresh');
			await page.waitForFunction(() => !document.querySelector('#ehlsync').textContent);
			assert.deepEqual(await metrics(), wave);
			assert.equal(await page.textContent('#ehldaysapphire'), '828');
			assert.equal(await page.textContent('#ehldayamethyst'), '1,554');
		}
		if (scenario === 'veinSyncRefresh') {
			assert.deepEqual(await metrics(), ['12', '2', '6.00', '4,829', '380', '12.71']);
			assert.match(await page.textContent('#ehlsync'), /pending/i);
			await page.evaluate(() => { window.online = true; });
			await page.click('#ehlrefresh');
			await page.waitForFunction(() => !document.querySelector('#ehlsync').textContent);
			assert.equal(await page.evaluate(() => window.statActions.filter(op => op === 'load').length), 3);
		}
		if (scenario === 'spookyWave') {
			assert.deepEqual(await metrics(), ['730', '10', '73.00', '730', '10', '73.00']);
			await page.fill('#ehlmineveinn', '2');
			await page.click('#ehlmineveingo');
			await ready();
			assert.equal(await page.textContent('#ehldayhematite'), '730');
			assert.equal(await page.textContent('#ehlwavehematite'), '0');
			assert.equal(await page.textContent('#ehlwaveruby'), '3');
			assert.equal(await page.textContent('#ehldaydiamond'), '7');
		}
		return { calls: await page.evaluate(() => window.calls), metrics: await metrics(),
			diamonds: await page.textContent('#ehldaydiamond'), hematite: await page.textContent('#ehldayhematite'),
			got: await page.textContent('#ehlminegot'), log: await page.textContent('#ehlminelog') };
	} finally {
		await page.close();
	}
}

async function main() {
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
	try {
		await run(browser, 'diamonds');
		console.log('PASS diamond area prefixes, vein selection, filter restoration, edits and Clear');
		for (const scenario of ['veinSyncRefresh', 'veinSyncLost', 'veinSyncRejected']) {
			const result = await run(browser, scenario, {}, 2);
			assert.deepEqual(result.metrics, ['12', '2', '6.00', '4,829', '380', '12.71'], scenario);
			assert.deepEqual(result.calls, ['vein0', 'choice.php', 'vein1', 'choice.php'], scenario);
		}
		const mixed = await run(browser, 'veinSyncMixed', {}, 28);
		assert.equal(mixed.calls.filter(c => c === 'choice.php').length, 28);
		console.log('PASS daily recovery after a failed save, dropped acknowledgment and manual Refresh');
		const five = await run(browser, 'veinFive', {}, 5);
		assert.deepEqual(five.metrics, ['23', '5', '4.60', '26,055', '378', '68.93']);
		assert.equal(five.hematite, '4,817');
		const long = await run(browser, 'veinLong', { casts: true, enabled: true, perpile: 100, daily: 500 }, 74);
		assert.deepEqual(long.metrics, ['333', '74', '4.50', '333', '74', '4.50']);
		assert.equal(long.diamonds, '333');
		assert.equal(long.calls.filter(c => c === 'choice.php').length, 74);
		assert.equal(long.calls.filter(Array.isArray).length, 0);
		const both = await run(browser, 'veinBoth');
		assert.deepEqual(both.metrics, ['6', '1', '6.00', '6', '1', '6.00']);
		assert.equal(both.diamonds, '4');
		const auto = await run(browser, 'veinAuto');
		assert.deepEqual(auto.calls, ['vein0']);
		assert.equal(auto.diamonds, '4');
		assert.equal((await run(browser, 'veinLate')).diamonds, '5');
		for (const scenario of ['veinOnlyTurn', 'veinEmpty']) {
			const uncertain = await run(browser, scenario, {}, 5);
			assert.deepEqual(uncertain.calls, ['vein0', 'choice.php']);
			assert.equal(uncertain.metrics[1], scenario === 'veinOnlyTurn' ? '1' : '0');
			assert.match(uncertain.log, /unconfirmed/);
		}
		console.log('PASS vein inventory, five-turn hematite, 74 diamond turns, repeated forms and uncertain results');
		await run(browser, 'filter');
		await run(browser, 'changedFilter');
		console.log('PASS vein filter changes between waves and during a wave');
		const leave = 'crimbo26.php?action=leave', pick = 'choice.php';
		const boost = ['boost', 'stench', '51'];
		const paid = { skip: true, enabled: true, daily: 2000, perpile: 500, fallback: 50 };
		assert.deepEqual((await run(browser, 'normal', paid)).calls, ['pile2', pick]);
		assert.deepEqual((await run(browser, 'blocked')).calls, ['pile2', leave]);
		assert.deepEqual((await run(browser, 'blocked', { skip: true })).calls, ['pile2', leave, 'pile1', pick]);
		for (const opts of [paid, { casts: true }]) {
			assert.deepEqual((await run(browser, 'blocked', opts)).calls, ['pile2', leave, boost, 'pile2', pick]);
		}
		const refused = await run(browser, 'refusal');
		assert.deepEqual(refused.calls, ['pile2', pick, leave, ['boost', 'stench', '0'], 'pile2', pick]);
		assert.match(refused.log, /Wave complete · 1 of 1 adv/);
		assert.deepEqual((await run(browser, 'repeat', paid)).calls,
			['pile2', leave, boost, 'pile2', leave, 'pile1', pick]);
		assert.deepEqual((await run(browser, 'budget', paid)).calls, ['pile2', leave, boost, 'pile1', pick]);
		assert.deepEqual((await run(browser, 'error', paid)).calls, ['pile2', leave, boost]);
		assert.deepEqual((await run(browser, 'noTurns', paid)).calls, ['pile2', pick]);
		assert.deepEqual((await run(browser, 'other', paid)).calls, ['pile2']);
		const spookyPrefs = { enabled: true, perpile: 10000, daily: 100000, fallback: 0 };
		const retry = ['pile2', leave, ['boost', 'spooky', '51'], 'pile2'];
		for (const scenario of ['spookyAuto', 'spookyStale', 'spookyText', 'spookyBoth', 'spookyLate']) {
			const result = await run(browser, scenario, spookyPrefs);
			const extra = scenario === 'spookyAuto' ? [] : scenario === 'spookyLate' ? [pick, leave] : [pick];
			assert.deepEqual(result.calls, retry.concat(extra), scenario);
			assert.equal(result.got, '1 taken: Hell hematite 102', scenario);
			assert.match(result.log, /Wave complete · 1 of 1 adv/, scenario);
		}
		const full = await run(browser, 'spookyStale', spookyPrefs, 10);
		assert.equal(full.calls.filter(c => c === pick).length, 10);
		assert.equal(full.calls.filter(Array.isArray).length, 1);
		assert.match(full.log, /Wave complete · 10 of 10 adv/);
		assert.equal(full.got, '10 taken: Hell hematite ' + (1020).toLocaleString());
		const uncertain = await run(browser, 'spookyTurnOnly', paid, 10);
		assert.deepEqual(uncertain.calls, retry.concat(pick));
		assert.match(uncertain.log, /1 of 10.*unconfirmed/);
		assert.equal(uncertain.got, '');
		assert.deepEqual(uncertain.metrics, ['0', '1', '0.00', '0', '1', '0.00']);
		assert.deepEqual((await run(browser, 'blocked')).metrics, ['0', '0', '—', '0', '0', '—']);
		assert.deepEqual((await run(browser, 'spookyWave', spookyPrefs, 10)).metrics,
			['10', '2', '5.00', '740', '12', '61.67']);
		const offline = await run(browser, 'spookyStatsFail', spookyPrefs);
		assert.deepEqual(offline.calls, retry.concat(pick));
		assert.deepEqual(offline.metrics, ['102', '1', '102.00', '102', '1', '102.00']);
		console.log('PASS wave reset, weighted daily yield, multi-gem vein, skipped and unconfirmed turns, stats failure');
		console.log('PASS repeated forms, auto-pickup, late gains, single accounting and ten-turn limit');
		console.log('PASS pile checks, preferences, single retry, skip and error handling');
	} finally {
		await browser.close();
	}
}
main().catch(err => { console.error(err); process.exitCode = 1; });
