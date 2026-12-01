// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 morokoshibito. Licensed under the GNU GPL v3; see LICENSE.
// Run with:  node tests/run_tests.js
// Tests the built scripts in scripts/ against tests/mock_sv.js.
"use strict";
var path = require("path");
var assert = require("assert");
var mock = require("./mock_sv");
var Q = mock.Q;

var DIR = path.join(__dirname, "..", "scripts");
var EDITOR = path.join(DIR, "SV2_ParamPointEditor.js");
var BATCH = path.join(DIR, "SV2_ParamPointBatch.js");
var TOOLS = path.join(DIR, "SV2_ParamCurveTools.js");

var passed = 0, failed = 0;
function test(name, fn) {
	try { fn(); passed++; console.log("  ok   " + name); }
	catch (e) { failed++; console.log("  FAIL " + name + "\n       " + (e && e.message)); }
}
function pts(c) { return c.pts.map(function (p) { return [+(p[0] / Q).toFixed(3), +p[1].toFixed(3)]; }); }
function near(a, b) { assert.ok(Math.abs(a - b) < 1e-6, a + " != " + b); }

console.log("Param Point Editor");

test("shows exact position and value of the selected point", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.curve().add(0, -6); sv.curve().add(4.75 * Q, -7.5); sv.curve().add(8 * Q, 3);
	sv.select("loudness", [4.75 * Q]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "-7.5000");
	assert.strictEqual(c.fMeasure.getValue(), "2");
	assert.strictEqual(c.fBeat.getValue(), "1.7500");
	assert.strictEqual(c.fQn.getValue(), "4.750000");
	assert.strictEqual(c.fSec.getValue(), "2.375000");
	assert.ok(sv.status().indexOf("curve point 2/3") >= 0);
});

test("applies an edited beat and value", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.curve().add(0, -6); sv.curve().add(4.75 * Q, -7.5); sv.curve().add(8 * Q, 3);
	sv.select("loudness", [4.75 * Q]); sv.tick();
	c.fBeat.setValue("3.5"); c.fValue.setValue("-3"); c.bApply.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -6], [6.5, -3], [8, 3]]);
	assert.deepStrictEqual(sv.selected.loudness, [6.5 * Q]);
});

test("applies an edited quarter-note position and clamps the value", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.curve().add(0, 0); sv.curve().add(2 * Q, 0);
	sv.select("loudness", [2 * Q]); sv.tick();
	c.fQn.setValue("3"); c.fValue.setValue("99"); c.bApply.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), [[0, 0], [3, 12]]);
});

test("previous / next point moves the selection along the curve", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.curve().add(0, 1); sv.curve().add(Q, 2); sv.curve().add(2 * Q, 3);
	sv.select("loudness", [Q]); sv.tick();
	c.bNext.fire(); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "3.0000");
	c.bPrev.fire(); sv.tick(); c.bPrev.fire(); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "1.0000");
});

test("keeps the last values while dragging instead of clearing", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.curve().add(Q, 2); sv.select("loudness", [Q]); sv.tick();
	sv.setDragging(true); sv.select("loudness", []); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "2.0000");
	assert.ok(sv.status().indexOf("dragging") >= 0);
});

console.log("Param Point Batch");

function batchWith(points) {
	var sv = mock.load(BATCH, "en-us");
	points.forEach(function (p) { sv.curve().add(p[0] * Q, p[1]); });
	sv.select("loudness", points.map(function (p) { return p[0] * Q; }));
	sv.tick();
	return sv;
}
var FOUR = [[0, -6], [1, -3], [1.5, 0], [4, 6]];

test("statistics in the status box", function () {
	var s = batchWith(FOUR).status();
	assert.ok(s.indexOf("4 point(s) selected") >= 0 && s.indexOf("Min -6.000") >= 0 && s.indexOf("Avg -0.750") >= 0, s);
});

test("set one value", function () {
	var sv = batchWith(FOUR); sv.ctx.setVal.setValue("-2"); sv.ctx.bSet.fire();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -2], [1, -2], [1.5, -2], [4, -2]]);
});

test("linear transition recalculates middle points", function () {
	var sv = batchWith(FOUR); sv.ctx.bRecalc.fire();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -6], [1, -3], [1.5, -1.5], [4, 6]]);
});

test("cosine transition generates points by density", function () {
	var sv = batchWith([[0, 0], [4, 6]]);
	sv.curve().add(0.3 * Q, 1);
	sv.ctx.shape.setValue(1); sv.ctx.density.setValue("1"); sv.ctx.bGenerate.fire();
	assert.deepStrictEqual(pts(sv.curve()), [[0, 0], [1, 0.879], [2, 3], [3, 5.121], [4, 6]]);
});

test("scale around the average and around a given center", function () {
	var sv = batchWith(FOUR); sv.ctx.factor.setValue("2"); sv.ctx.center.setValue("0"); sv.ctx.bScale.fire();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -12], [1, -6], [1.5, 0], [4, 12]]);
	sv = batchWith([[0, 1], [1, 3]]); sv.ctx.factor.setValue("2"); sv.ctx.center.setValue(""); sv.ctx.bScale.fire();
	assert.deepStrictEqual(pts(sv.curve()), [[0, 0], [1, 4]]);
});

test("quantize merges points on the same grid line and fixes the selection", function () {
	var sv = batchWith([[0, -6], [1.1, -3], [1.2, 0], [3.9, 6]]);
	sv.ctx.grid.setValue(0); sv.ctx.bQuant.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -6], [1, 0], [4, 6]]);
	assert.strictEqual(sv.selected.loudness.length, 3);
});

test("space evenly between ends", function () {
	var sv = batchWith(FOUR); sv.ctx.bSpace.fire();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -6], [1.333, -3], [2.667, 0], [4, 6]]);
});

console.log("Param Curve Tools");

test("playhead readout and insert keeps the curve shape", function () {
	var sv = mock.load(TOOLS, "en-us");
	sv.curve().add(0, 0); sv.curve().add(4 * Q, 6); sv.tick();
	assert.ok(sv.status().indexOf("Loudness = 3.7500 dB") >= 0, sv.status());
	sv.ctx.bInsert.fire();
	assert.deepStrictEqual(pts(sv.curve()), [[0, 0], [2.5, 3.75], [4, 6]]);
});

test("simplify the whole curve when nothing is selected", function () {
	var sv = mock.load(TOOLS, "en-us");
	[0, 1, 2, 3, 4].forEach(function (x) { sv.curve().add(x * Q, x); }); sv.tick();
	sv.ctx.bSimplify.fire();
	assert.ok(sv.curve().pts.length < 5);
});

test("copy to another group with range conversion", function () {
	var sv = mock.load(TOOLS, "en-us");
	sv.curve().add(0, -48); sv.curve().add(4 * Q, 12);
	sv.select("loudness", [0, 4 * Q]); sv.tick();
	sv.ctx.tgtParam.setValue(3); sv.ctx.tgtGroup.setValue(1); sv.ctx.dq.setValue("8"); sv.ctx.mapRange.setValue(true);
	sv.ctx.bCopy.fire();
	assert.deepStrictEqual(pts(sv.chorus.getParameter("tension")), [[0, -1], [4, 1]]);
});

console.log("Localization");

[EDITOR, BATCH, TOOLS].forEach(function (file) {
	var short = path.basename(file);
	test(short + ": no panel refresh before translations are loaded (title stays translated)", function () {
		var sv = mock.load(file, "zh-cn");
		sv.curve().add(0, 0); sv.tick(3);
		sv.titlesAtRefresh.forEach(function (r) {
			assert.ok(r.ready, "refreshSidePanel() was called while the script was still loading");
		});
		assert.ok(/[^\x00-\x7f]/.test(sv.ctx.getSidePanelSectionState().title), "title is not translated");
	});
	test(short + ": name in getClientInfo is ASCII in every language", function () {
		["zh-cn", "zh-tw", "ja-jp", "en-us"].forEach(function (lang) {
			var sv = mock.load(file, lang); sv.tick();
			assert.ok(!/[^\x00-\x7f]/.test(sv.ctx.getClientInfo().name));
		});
	});
});

test("titles in each language", function () {
	var expect = {
		"zh-cn": ["参数点精确编辑", "参数点批量调整", "参数曲线工具"],
		"zh-tw": ["參數點精確編輯", "參數點批次調整", "參數曲線工具"],
		"ja-jp": ["パラメータ点の精密編集", "パラメータ点の一括調整", "パラメータカーブツール"],
		"en-us": ["Param Point Editor", "Param Point Batch", "Param Curve Tools"],
		"de-de": ["Param Point Editor", "Param Point Batch", "Param Curve Tools"]
	};
	Object.keys(expect).forEach(function (lang) {
		[EDITOR, BATCH, TOOLS].forEach(function (file, i) {
			var sv = mock.load(file, lang); sv.tick();
			assert.strictEqual(sv.ctx.getSidePanelSectionState().title, expect[lang][i], lang);
		});
	});
});

console.log("Deleted / recreated / switched note groups");

function noError(sv) { assert.ok(!/Error|错误|__invocation_error__/.test(sv.status()), sv.status()); }

test("tools: copy works after the target group is deleted and recreated (reported bug)", function () {
	var sv = mock.load(TOOLS, "zh-cn"), c = sv.ctx;
	sv.curve().add(0, 0.5); sv.curve().add(Q, -0.5);
	sv.select("loudness", [0, Q]); sv.tick();
	c.tgtParam.setValue(6); c.tgtGroup.setValue(1); c.dq.setValue("8");
	c.bCopy.fire(); sv.tick(); noError(sv);
	sv.deleteGroup(sv.refs[1]); sv.tick();
	var again = sv.addGroup("chorus", 8); sv.tick();
	c.tgtGroup.setValue(1); c.bCopy.fire(); sv.tick();
	noError(sv);
	assert.strictEqual(again.getTarget().getParameter("gender").pts.length, 2);
});

test("tools: list follows added and deleted groups without a refresh button", function () {
	var sv = mock.load(TOOLS, "en-us"); sv.tick();
	assert.strictEqual(sv.ctx.groupNames.length, 3);                 // Vocal: main + chorus, Harmony: main
	sv.addGroup("bridge", 16); sv.tick();
	assert.strictEqual(sv.ctx.groupNames.length, 4);
	sv.deleteGroup(sv.refs[1]); sv.tick();
	assert.strictEqual(JSON.stringify(sv.ctx.groupNames), JSON.stringify(["Vocal / Main group", "Vocal / bridge @ bar 5", "Harmony / Main group"]));
	noError(sv);
});

test("tools: keeps the chosen target when another group is deleted", function () {
	var sv = mock.load(TOOLS, "en-us"); sv.addGroup("bridge", 16); sv.tick();
	sv.ctx.tgtGroup.setValue(2); sv.tick();
	sv.deleteGroup(sv.refs[1]); sv.tick();
	assert.strictEqual(sv.ctx.groupNames[sv.ctx.tgtGroup.getValue()], "Vocal / bridge @ bar 5");
});

test("tools: deleting the chosen target between refreshes gives a message, not an error", function () {
	var sv = mock.load(TOOLS, "en-us"), c = sv.ctx;
	sv.curve().add(0, 1); sv.select("loudness", [0]); sv.tick();
	c.tgtGroup.setValue(1); sv.tick();
	sv.deleteGroup(sv.refs[1]);                 // no tick: the panel has not seen the deletion yet
	c.dq.setValue("8"); c.bCopy.fire(); sv.tick();
	noError(sv);
	assert.ok(/no longer exists/.test(sv.status()), sv.status());
	assert.strictEqual(sv.main.getParameter("tension").pts.length, 0, "copied into another group instead of stopping");
});

[EDITOR, BATCH, TOOLS].forEach(function (file) {
	test(path.basename(file) + ": the open group is deleted and recreated", function () {
		var sv = mock.load(file, "zh-cn");
		var r = sv.addGroup("verse", 4); sv.openGroup(r);
		sv.curve().add(0, 1); sv.select("loudness", [0]); sv.tick();
		sv.deleteGroup(r); sv.tick(2);
		var r2 = sv.addGroup("verse", 4); sv.openGroup(r2);
		sv.curve().add(Q, 2); sv.select("loudness", [Q]); sv.tick(2);
		noError(sv);
	});
});

test("editor: switching groups refreshes the boxes even if they were edited", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.curve().add(Q, 1); sv.select("loudness", [Q]); sv.tick();
	c.fValue.setValue("5");                      // typed but not applied
	sv.openGroup(sv.refs[1]); sv.curve().add(Q, -3); sv.select("loudness", [Q]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "-3.0000");
});

test("editor: Apply is refused when the group changed since the last refresh", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.curve().add(Q, 1); sv.select("loudness", [Q]); sv.tick();
	c.fValue.setValue("5");
	sv.openGroup(sv.refs[1]); sv.curve().add(Q, -3); sv.select("loudness", [Q]);   // no tick
	c.bApply.fire(); sv.tick();
	assert.strictEqual(sv.curve().get(Q), -3, "value was written into the wrong group");
	assert.strictEqual(sv.main.getParameter("loudness").get(Q), 1);
});

test("batch: an action uses the current selection, not the one from the last refresh", function () {
	var sv = mock.load(BATCH, "en-us"), c = sv.ctx;
	sv.curve().add(0, 1); sv.curve().add(Q, 1); sv.select("loudness", [0, Q]); sv.tick();
	sv.openGroup(sv.refs[1]); sv.curve().add(2 * Q, 4); sv.select("loudness", [2 * Q]);   // no tick
	c.setVal.setValue("-1"); c.bSet.fire();
	assert.deepStrictEqual(pts(sv.main.getParameter("loudness")), [[0, 1], [1, 1]]);
	assert.deepStrictEqual(pts(sv.curve()), [[2, -1]]);
});

console.log("Voice defaults (absolute values) and vocal modes");

// The user's case: tension default 0.2 in the voice settings. A point shown at 0.2 is stored as 0,
// a point shown at 0.31 is stored as 0.11.
function withTensionDefault(file) {
	var sv = mock.load(file, "en-us");
	sv.refs[0].setVoice({ paramTension: 0.2 });
	sv.curve("tension").add(0, 0); sv.curve("tension").add(Q, 0.11); sv.curve("tension").add(2 * Q, -0.3);
	return sv;
}

test("editor shows the value SV shows (default + stored), not the stored offset", function () {
	var sv = withTensionDefault(EDITOR), c = sv.ctx;
	sv.select("tension", [0]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "0.2000");
	sv.select("tension", [Q]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "0.3100");
	assert.ok(/voice default 0\.200/.test(c.getSidePanelSectionState().rows[1].text), c.getSidePanelSectionState().rows[1].text);
});

test("editor writes the shown value back as an offset, clipped to the range", function () {
	var sv = withTensionDefault(EDITOR), c = sv.ctx;
	sv.select("tension", [Q]); sv.tick();
	c.fValue.setValue("0.5"); c.bApply.fire(); sv.tick();
	near(sv.curve("tension").get(Q), 0.3);
	assert.strictEqual(c.fValue.getValue(), "0.5000");
	c.fValue.setValue("3"); c.bApply.fire(); sv.tick();      // shown value can be at most 1
	near(sv.curve("tension").get(Q), 0.8);
	assert.strictEqual(c.fValue.getValue(), "1.0000");
});

test("editor: loudness default also counts", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.refs[0].setVoice({ paramLoudness: -3 });
	sv.curve().add(Q, -2); sv.select("loudness", [Q]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "-5.0000");
});

test("editor recognises points on a vocal mode curve and edits them", function () {
	var sv = mock.load(EDITOR, "zh-cn"), c = sv.ctx;
	sv.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 0, timbre: 0, pronunciation: 0 }, Powerful: { pitch: 0, timbre: 0, pronunciation: 0 } } });
	sv.curve("vocalMode_Powerful").add(Q, 40);
	sv.select("vocalMode_Powerful", [Q]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "40.0000");
	assert.ok(sv.status().indexOf("唱法：Powerful") >= 0, sv.status());
	c.fValue.setValue("120"); c.bApply.fire(); sv.tick();
	assert.strictEqual(sv.curve("vocalMode_Powerful").get(Q), 120);
	c.fValue.setValue("999"); c.bApply.fire(); sv.tick();
	assert.strictEqual(sv.curve("vocalMode_Powerful").get(Q), 150);
});

test("vocal mode with one shared setting is shown as setting + stored value", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 100, timbre: 100, pronunciation: 100 } } });
	sv.curve("vocalMode_Soft").add(Q, -20); sv.select("vocalMode_Soft", [Q]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "80.0000");
});

test("vocal mode with different pitch / timbre / pronunciation shows the stored value and says so", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx;
	sv.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 100, timbre: 50, pronunciation: 0 } } });
	sv.curve("vocalMode_Soft").add(Q, 30); sv.select("vocalMode_Soft", [Q]); sv.tick();
	assert.strictEqual(c.fValue.getValue(), "30.0000");
	assert.ok(/relative to the vocal mode setting/.test(c.getSidePanelSectionState().rows[1].text));
});

test("batch: statistics and 'set one value' use shown values", function () {
	var sv = withTensionDefault(BATCH), c = sv.ctx;
	sv.select("tension", [0, Q, 2 * Q]); sv.tick();
	assert.ok(sv.status().indexOf("Min -0.100 · Max 0.310") >= 0, sv.status());
	c.setVal.setValue("0.5"); c.bSet.fire();
	[0, Q, 2 * Q].forEach(function (p) { near(sv.curve("tension").get(p), 0.3); });
});

test("batch: scale around a shown center, transitions and vocal modes", function () {
	var sv = withTensionDefault(BATCH), c = sv.ctx;
	sv.select("tension", [0, Q, 2 * Q]); sv.tick();
	c.factor.setValue("2"); c.center.setValue("0.2"); c.bScale.fire();      // shown 0.2, 0.31, -0.1
	near(sv.curve("tension").get(0), 0); near(sv.curve("tension").get(Q), 0.22); near(sv.curve("tension").get(2 * Q), -0.6);
	var v = mock.load(BATCH, "en-us");
	v.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 0, timbre: 0, pronunciation: 0 } } });
	[0, 1, 2].forEach(function (x) { v.curve("vocalMode_Soft").add(x * Q, x * 10); });
	v.select("vocalMode_Soft", [0, Q, 2 * Q]); v.tick();
	v.ctx.setVal.setValue("60"); v.ctx.bSet.fire();
	assert.strictEqual(v.curve("vocalMode_Soft").get(Q), 60);
});

test("tools: playhead readout shows the shown value", function () {
	var sv = mock.load(TOOLS, "en-us");
	sv.refs[0].setVoice({ paramTension: 0.2 });
	sv.curve("tension").add(0, 0.1); sv.curve("tension").add(4 * Q, 0.1);
	sv.select("tension", [0]); sv.tick();
	assert.ok(/Tension = 0\.3000/.test(sv.status()), sv.status());
});

test("tools: copy keeps the shown value across groups with different voice defaults", function () {
	var sv = mock.load(TOOLS, "en-us");
	sv.refs[0].setVoice({ paramTension: 0.2 }); sv.refs[1].setVoice({ paramTension: -0.1 });
	sv.curve("tension").add(0, 0.1);                 // shown 0.3
	sv.select("tension", [0]); sv.tick();
	sv.ctx.tgtParam.setValue(3); sv.ctx.tgtGroup.setValue(1); sv.ctx.dq.setValue("8"); sv.ctx.bCopy.fire();
	near(sv.chorus.getParameter("tension").get(0), 0.4);   // -0.1 + 0.4 = shown 0.3
});

test("tools: vocal modes appear in the parameter lists", function () {
	var sv = mock.load(TOOLS, "zh-cn");
	sv.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 0, timbre: 0, pronunciation: 0 } } }); sv.tick(2);
	var rows = sv.ctx.getSidePanelSectionState().rows, combos = [];
	rows.forEach(function (r) { (r.columns || []).forEach(function (c) { if (c.choices) { combos.push(c.choices); } }); });
	assert.ok(combos[0].indexOf("唱法：Soft") >= 0 && combos[1].indexOf("唱法：Soft") >= 0, JSON.stringify(combos[0]));
});

console.log("Vocal modes that are not in the open group's voice settings");

function noModes(sv) { sv.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 0, timbre: 0, pronunciation: 0 } } }); }

test("no built-in name list: a vocal mode in no source is not guessed, and no curve is created for it", function () {
	var sv = mock.load(EDITOR, "zh-cn"); noModes(sv);
	sv.select("vocalMode_Powerful", [Q]); sv.tick(3);
	assert.ok(sv.status().indexOf("Powerful") < 0, sv.status());
	var vm = sv.main._types().filter(function (t) { return t.indexOf("vocalmode_") === 0; });
	assert.strictEqual(JSON.stringify(vm), JSON.stringify(["vocalmode_soft"]), "curves created: " + vm);
});

test("Powerful is found when SV reports its curve name to the selection callback", function () {
	var sv = mock.load(EDITOR, "zh-cn"); noModes(sv);
	sv.curve("vocalMode_Powerful").add(Q, 60); sv.select("vocalMode_Powerful", [Q]); sv.tick();
	sv.fireSelection("vocalMode_Powerful"); sv.tick();
	assert.strictEqual(sv.ctx.fValue.getValue(), "60.0000");
	sv.ctx.fValue.setValue("90"); sv.ctx.bApply.fire(); sv.tick();
	assert.strictEqual(sv.curve("vocalMode_Powerful").get(Q), 90);
});

test("Powerful is found after its name is added in Curve Tools", function () {
	var e = mock.load(EDITOR, "zh-cn"); noModes(e);
	e.scriptData["sv2ParamPointTools.extraVocalModes"] = ["Powerful"];
	e.curve("vocalMode_Powerful").add(Q, 60); e.select("vocalMode_Powerful", [Q]); e.tick();
	assert.ok(e.status().indexOf("唱法：Powerful") >= 0, e.status());
});

test("an added name that has no points on this voice creates no curve", function () {
	var sv = mock.load(EDITOR, "en-us"); noModes(sv);
	sv.scriptData["sv2ParamPointTools.extraVocalModes"] = ["Growl"]; sv.tick(3);
	assert.ok(sv.main._types().indexOf("vocalmode_growl") < 0, sv.main._types().join(","));
});

test("a lower-case name in the voice settings still finds the capitalized curve", function () {
	var sv = mock.load(EDITOR, "en-us");
	sv.refs[0].setVoice({ vocalModeParams: { breathy: { pitch: 50, timbre: 50, pronunciation: 50 } } });
	sv.curve("vocalMode_Breathy").add(Q, 10); sv.select("vocalMode_Breathy", [Q]); sv.tick();
	assert.strictEqual(sv.ctx.fValue.getValue(), "60.0000");        // default 50 found despite the case
});

test("a vocal mode set only in another group's voice settings is found", function () {
	var sv = mock.load(EDITOR, "en-us");
	sv.refs[1].setVoice({ vocalModeParams: { Grit: { pitch: 0, timbre: 0, pronunciation: 0 } } });
	sv.curve("vocalMode_Grit").add(Q, 33); sv.select("vocalMode_Grit", [Q]); sv.tick();
	assert.strictEqual(sv.ctx.fValue.getValue(), "33.0000");
});

test("a custom vocal mode is found after adding its name in Curve Tools (stored in the project)", function () {
	var sv = mock.load(TOOLS, "zh-cn"), c = sv.ctx;
	sv.curve("vocalMode_Shout").add(Q, 20); sv.select("vocalMode_Shout", [Q]); sv.tick();
	assert.ok(sv.status().indexOf("Shout") < 0, "found before it was added?");
	c.extraNames.setValue("Shout，Rasp"); c.bAddNames.fire(); sv.tick();
	// Shout has selected points and is saved; Rasp has none, is not saved and stays in the box
	assert.strictEqual(JSON.stringify(sv.scriptData["sv2ParamPointTools.vocalModes"]), JSON.stringify({ Shout: ["Vocal"] }));
	assert.strictEqual(c.extraNames.getValue(), "Rasp");
	assert.ok(sv.status().indexOf("未添加：Rasp") >= 0, sv.status());
	var choices = c.getSidePanelSectionState().rows[2].columns[0].choices;
	assert.ok(choices.indexOf("唱法：Shout") >= 0 && choices.indexOf("唱法：Rasp") < 0, JSON.stringify(choices));
	assert.ok(sv.status().indexOf("唱法：Shout") >= 0, sv.status());
	// another panel in the same project reads the stored names
	var e = mock.load(EDITOR, "zh-cn");
	e.scriptData["sv2ParamPointTools.vocalModes"] = { Shout: ["Vocal"] };
	e.curve("vocalMode_Shout").add(Q, 20); e.select("vocalMode_Shout", [Q]); e.tick();
	assert.strictEqual(e.ctx.fValue.getValue(), "20.0000");
});

test("parameter lists show only this voice's vocal modes, and keep the chosen parameter when they grow", function () {
	var sv = mock.load(TOOLS, "en-us"), c = sv.ctx; noModes(sv); sv.tick();
	var choices = c.getSidePanelSectionState().rows[2].columns[0].choices;
	assert.strictEqual(choices.length, 10, JSON.stringify(choices));     // 9 parameters + Soft
	c.tgtParam.setValue(9);                                              // Vocal mode: Soft
	sv.curve("vocalMode_Powerful").add(Q, 5); sv.select("vocalMode_Powerful", [Q]); sv.fireSelection("vocalMode_Powerful"); sv.tick();
	choices = c.getSidePanelSectionState().rows[2].columns[0].choices;
	assert.strictEqual(choices.length, 11);
	assert.strictEqual(choices[c.tgtParam.getValue()], "Vocal mode: Soft");
	assert.strictEqual(choices[c.phParam.getValue()], "Vocal mode: Powerful");
});

test("scanning every known vocal mode stays cheap", function () {
	var sv = mock.load(EDITOR, "en-us"); sv.tick();
	var before = sv.selectedCalls(); sv.tick();
	assert.ok(sv.selectedCalls() - before < 80, "getSelectedPoints calls per refresh: " + (sv.selectedCalls() - before));
});

console.log("Re-detecting vocal modes when the group or the voice changes");

function popy() { var m = {}; ["Powerful", "Soft", "Mellow", "Joyful"].forEach(function (n) { m[n] = { pitch: 100, timbre: 100, pronunciation: 100 }; }); return m; }

test("every vocal mode listed in the voice settings works, whatever its name (Mellow, Joyful)", function () {
	["Mellow", "Joyful", "Powerful", "Soft"].forEach(function (n) {
		var sv = mock.load(EDITOR, "en-us");
		sv.refs[0].setVoice({ vocalModeParams: popy() });
		sv.curve("vocalMode_" + n).add(Q, -10); sv.select("vocalMode_" + n, [Q]); sv.tick();
		assert.strictEqual(sv.ctx.fValue.getValue(), "90.0000", n);
	});
});

test("opening another note group re-detects at once (no one-second wait)", function () {
	var sv = mock.load(EDITOR, "en-us"); sv.tick();
	var r = sv.addGroup("verse", 4); r.setVoice({ vocalModeParams: { Mellow: { pitch: 0, timbre: 0, pronunciation: 0 } } });
	sv.openGroup(r); sv.curve("vocalMode_Mellow").add(Q, 25); sv.select("vocalMode_Mellow", [Q]); sv.tick();
	assert.strictEqual(sv.ctx.fValue.getValue(), "25.0000");
});

test("changing the voice of the open group re-detects at once", function () {
	var sv = mock.load(EDITOR, "en-us");
	sv.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 0, timbre: 0, pronunciation: 0 } } }); sv.tick();
	sv.refs[0].setVoice({ vocalModeParams: { Joyful: { pitch: 0, timbre: 0, pronunciation: 0 } } });
	sv.curve("vocalMode_Joyful").add(Q, 70); sv.select("vocalMode_Joyful", [Q]); sv.tick();
	assert.strictEqual(sv.ctx.fValue.getValue(), "70.0000");
});

console.log("SV 2.3 as diagnosed: empty voice settings, callback only says 'parameter'");

function promptRows(sv) {
	return sv.ctx.getSidePanelSectionState().rows.filter(function (r) { return r.text && /not recognised|未识别/.test(r.text); }).length;
}

[EDITOR, BATCH].forEach(function (file) {
	test(path.basename(file) + ": asks for the name, then recognises Mellow and Joyful", function () {
		var sv = mock.load(file, "zh-cn"), c = sv.ctx; sv.tick();
		sv.curve("vocalMode_Mellow").add(Q, 40); sv.curve("vocalMode_Mellow").add(2 * Q, 60);
		sv.select("vocalMode_Mellow", [Q, 2 * Q]); sv.fireSelection("parameter"); sv.tick();
		assert.strictEqual(promptRows(sv), 1, "no prompt");
		c.vmName.setValue("Mellow，Joyful"); c.bVmAdd.fire(); sv.tick();
		assert.strictEqual(promptRows(sv), 0, "prompt still shown");
		assert.ok(sv.status().indexOf("唱法：Mellow") >= 0, sv.status());
		// only Mellow has selected points: Joyful is not saved yet and stays in the box
		assert.strictEqual(JSON.stringify(sv.scriptData["sv2ParamPointTools.vocalModes"]), JSON.stringify({ Mellow: ["Vocal"] }));
		assert.strictEqual(c.vmName.getValue(), "Joyful");
		sv.select("vocalMode_Mellow", []); sv.curve("vocalMode_Joyful").add(Q, 10); sv.select("vocalMode_Joyful", [Q]);
		sv.fireSelection("parameter"); sv.tick();
		assert.strictEqual(promptRows(sv), 1, "no prompt for Joyful");
		c.bVmAdd.fire(); sv.tick();
		assert.strictEqual(promptRows(sv), 0);
		assert.ok(sv.status().indexOf("唱法：Joyful") >= 0, sv.status());
		assert.strictEqual(JSON.stringify(sv.scriptData["sv2ParamPointTools.vocalModes"]), JSON.stringify({ Mellow: ["Vocal"], Joyful: ["Vocal"] }));
	});
});

test("no prompt for points on ordinary parameters or known vocal modes", function () {
	var sv = mock.load(EDITOR, "en-us"); sv.tick();
	sv.curve("tension").add(Q, 0.1); sv.select("tension", [Q]); sv.fireSelection("parameter"); sv.tick();
	assert.strictEqual(promptRows(sv), 0);
});

test("the prompt goes away when the selection is cleared or the points are unselected", function () {
	var sv = mock.load(EDITOR, "en-us"); sv.tick();
	sv.curve("vocalMode_Mellow").add(Q, 40); sv.select("vocalMode_Mellow", [Q]); sv.fireSelection("parameter"); sv.tick();
	assert.strictEqual(promptRows(sv), 1);
	sv.select("vocalMode_Mellow", []); sv.fireClear("parameter"); sv.tick();
	assert.strictEqual(promptRows(sv), 0);
	sv.select("vocalMode_Mellow", [Q]); sv.fireSelection("parameter"); sv.tick();
	sv.select("vocalMode_Mellow", []); sv.fireSelection("parameter", false); sv.tick();
	assert.strictEqual(promptRows(sv), 0);
});

test("a name typed in lower case still finds the points (getSelectedPoints is case-sensitive)", function () {
	var sv = mock.load(EDITOR, "en-us"); sv.tick();
	sv.curve("vocalMode_Mellow").add(Q, 40); sv.select("vocalMode_Mellow", [Q]); sv.fireSelection("parameter"); sv.tick();
	sv.ctx.vmName.setValue("mellow"); sv.ctx.bVmAdd.fire(); sv.tick();
	assert.strictEqual(sv.ctx.fValue.getValue(), "40.0000");
});


console.log("Wrong input changes nothing and says why");

function editorAt(lang) {
	var sv = mock.load(EDITOR, lang || "en-us");
	sv.curve().add(0, -6); sv.curve().add(2 * Q, -3); sv.curve().add(4 * Q, 3);
	sv.select("loudness", [2 * Q]); sv.tick();
	return sv;
}
var START = [[0, -6], [2, -3], [4, 3]];

test("'1,5', '0.3x' and '12abc' are rejected instead of being read as 1, 0.3 and 12", function () {
	["1,5", "0.3x", "12abc", "", "-"].forEach(function (t) {
		var sv = editorAt(), c = sv.ctx;
		c.fValue.setValue(t); c.bApply.fire(); sv.tick();
		assert.deepStrictEqual(pts(sv.curve()), START, t);
		assert.ok(sv.status().indexOf("Invalid number") >= 0, t + ": " + sv.status());
	});
});

test("full-width digits from an input method are accepted", function () {
	var sv = editorAt(), c = sv.ctx;
	c.fValue.setValue("－１．５"); c.bApply.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -6], [2, -1.5], [4, 3]]);
});

test("moving a point onto another point is refused (the other point is kept)", function () {
	var sv = editorAt(), c = sv.ctx;
	c.fQn.setValue("4"); c.bApply.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), START);
	assert.ok(sv.status().indexOf("already another point") >= 0, sv.status());
});

test("a beat past the end of the bar, bar 0 and bar 2.5 are refused", function () {
	[["1", "9"], ["0", "1"], ["2.5", "1"], ["1", "0.5"]].forEach(function (mb) {
		var sv = editorAt(), c = sv.ctx;
		c.fMeasure.setValue(mb[0]); c.fBeat.setValue(mb[1]); c.bApply.fire(); sv.tick();
		assert.deepStrictEqual(pts(sv.curve()), START, mb.join("/"));
		assert.ok(/beat must be|bar must be/.test(sv.status()), mb.join("/") + ": " + sv.status());
	});
	var sv = editorAt(), c = sv.ctx;                                  // last beat of the bar is fine
	c.fMeasure.setValue("1"); c.fBeat.setValue("4.5"); c.bApply.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -6], [3.5, -3], [4, 3]]);
});

test("a position before the group start is refused instead of moved to the start", function () {
	var sv = editorAt(), c = sv.ctx;
	c.fSec.setValue("-1"); c.bApply.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), START);
	assert.ok(sv.status().indexOf("before the start") >= 0, sv.status());
	var g = mock.load(EDITOR, "en-us"); g.openGroup(g.refs[1]);       // chorus starts at quarter 8
	g.curve().add(2 * Q, 1); g.select("loudness", [2 * Q]); g.tick();
	g.ctx.fQn.setValue("6"); g.ctx.bApply.fire(); g.tick();
	assert.deepStrictEqual(pts(g.curve()), [[2, 1]]);
});

test("a value outside the range is limited, and the message says so", function () {
	var sv = editorAt("zh-cn"), c = sv.ctx;
	c.fValue.setValue("99"); c.bApply.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), [[0, -6], [2, 12], [4, 3]]);
	assert.ok(sv.status().indexOf("被限制为 12.0000") >= 0, sv.status());
});

test("batch: quantizing onto a point that is not selected is refused", function () {
	var sv = mock.load(BATCH, "en-us"), c = sv.ctx;
	sv.curve().add(0, 1); sv.curve().add(0.9 * Q, 2); sv.curve().add(1 * Q, 3); sv.curve().add(2.1 * Q, 4);
	sv.select("loudness", [0.9 * Q, 2.1 * Q]); sv.tick();
	c.grid.setValue(0); c.bQuant.fire(); sv.tick();                  // 0.9 -> 1, where an unselected point is
	assert.deepStrictEqual(pts(sv.curve()), [[0, 1], [0.9, 2], [1, 3], [2.1, 4]]);
	assert.ok(sv.status().indexOf("not selected; nothing changed") >= 0, sv.status());
});

test("batch: setting a value outside the range says it was limited", function () {
	var sv = mock.load(BATCH, "en-us"), c = sv.ctx;
	sv.curve().add(0, 1); sv.curve().add(Q, 2); sv.select("loudness", [0, Q]); sv.tick();
	c.setVal.setValue("50"); c.bSet.fire(); sv.tick();
	assert.deepStrictEqual(pts(sv.curve()), [[0, 12], [1, 12]]);
	assert.ok(sv.status().indexOf("limited to the parameter's range") >= 0, sv.status());
});

test("a mistyped vocal mode name is not saved and creates no curve", function () {
	var sv = mock.load(EDITOR, "en-us"), c = sv.ctx; sv.tick();
	sv.curve("vocalMode_Mellow").add(Q, 40); sv.select("vocalMode_Mellow", [Q]); sv.fireSelection("parameter"); sv.tick();
	c.vmName.setValue("Melow"); c.bVmAdd.fire(); sv.tick();
	assert.strictEqual(sv.scriptData["sv2ParamPointTools.vocalModes"], undefined);
	assert.strictEqual(c.vmName.getValue(), "Melow");                 // left in the box to correct
	assert.ok(sv.status().indexOf("Not added: Melow") >= 0, sv.status());
	assert.ok(sv.main._types().join(",").toLowerCase().indexOf("melow") < 0, sv.main._types().join(","));
	c.vmName.setValue("mellow"); c.bVmAdd.fire(); sv.tick();          // corrected (any case)
	assert.strictEqual(JSON.stringify(sv.scriptData["sv2ParamPointTools.vocalModes"]), JSON.stringify({ Mellow: ["Vocal"] }));
});

test("copying to a vocal mode never seen on the target track is refused and creates no curve", function () {
	var sv = mock.load(TOOLS, "en-us"), c = sv.ctx; sv.tick();
	sv.curve("vocalMode_Mellow").add(Q, 40);
	sv.curve().add(0, 1); sv.curve().add(Q, 2);
	sv.select("vocalMode_Mellow", [Q]); sv.tick();
	c.extraNames.setValue("Mellow"); c.bAddNames.fire(); sv.tick();   // Mellow seen on "Vocal"
	sv.select("vocalMode_Mellow", []); sv.select("loudness", [0, Q]); sv.tick();
	c.tgtParam.setValue(c.shown.indexOf(c.findVocalMode("Mellow")));
	c.tgtGroup.setValue(c.groupNames.indexOf("Harmony / Main group")); c.bCopy.fire(); sv.tick();
	assert.ok(sv.status().indexOf("has not been seen on track \"Harmony\"") >= 0, sv.status());
	assert.deepStrictEqual(sv.harmonyRefs[0].getTarget()._types(), []);
	c.tgtGroup.setValue(c.groupNames.indexOf("Vocal / Main group")); c.bCopy.fire(); sv.tick();   // same track: fine
	assert.ok(sv.status().indexOf("Copied 2 point(s)") >= 0, sv.status());
});

test("the playhead readout does not touch a vocal mode on a track where it was not seen", function () {
	var sv = mock.load(TOOLS, "en-us"), c = sv.ctx; sv.tick();
	sv.curve("vocalMode_Mellow").add(Q, 40); sv.select("vocalMode_Mellow", [Q]); sv.tick();
	c.extraNames.setValue("Mellow"); c.bAddNames.fire(); sv.tick();
	sv.select("vocalMode_Mellow", []); sv.tick();
	c.phParam.setValue(c.shown.indexOf(c.findVocalMode("Mellow")));
	sv.openGroup(sv.harmonyRefs[0]); sv.tick(3);
	assert.deepStrictEqual(sv.harmonyRefs[0].getTarget()._types(), []);
	assert.ok(sv.status().indexOf("select one of its points on this track first") >= 0, sv.status());
	c.bInsert.fire(); c.bSimplify.fire(); sv.tick();
	assert.deepStrictEqual(sv.harmonyRefs[0].getTarget()._types(), []);
});

test("copy reports replaced points and limited values", function () {
	var sv = mock.load(TOOLS, "en-us"), c = sv.ctx; sv.tick();
	sv.curve().add(0, -40); sv.curve().add(Q, 5); sv.curve("tension").add(Q, 0.2);
	sv.select("loudness", [0, Q]); sv.tick();
	c.tgtParam.setValue(c.shown.indexOf(3)); c.tgtGroup.setValue(0); c.bCopy.fire(); sv.tick();   // to Tension
	assert.ok(sv.status().indexOf("1 existing point(s) at the same positions were replaced") >= 0, sv.status());
	assert.ok(sv.status().indexOf("2 value(s) were limited") >= 0, sv.status());
});

test("saved names can be removed; old unchecked names are listed as unconfirmed and never used for getParameter", function () {
	var sv = mock.load(TOOLS, "en-us"), c = sv.ctx;
	sv.scriptData["sv2ParamPointTools.extraVocalModes"] = ["Melow"];                 // typo saved by an older version
	sv.scriptData["sv2ParamPointTools.vocalModes"] = { Mellow: ["Vocal"] };
	sv.tick(3);
	assert.ok(c.savedInfo.getValue().indexOf("Mellow") >= 0 && c.savedInfo.getValue().indexOf("Melow (unconfirmed)") >= 0, c.savedInfo.getValue());
	var choices = c.getSidePanelSectionState().rows[2].columns[0].choices;
	assert.ok(choices.indexOf("Vocal mode: Mellow") >= 0 && choices.indexOf("Vocal mode: Melow") < 0, JSON.stringify(choices));
	assert.ok(sv.main._types().join(",").toLowerCase().indexOf("melow") < 0);
	c.extraNames.setValue("Melow, Mellow"); c.bRemoveNames.fire(); sv.tick();
	assert.ok(sv.status().indexOf("Removed vocal modes: Melow, Mellow") >= 0, sv.status());
	assert.deepStrictEqual(sv.scriptData["sv2ParamPointTools.vocalModes"], {});
	assert.deepStrictEqual(sv.scriptData["sv2ParamPointTools.extraVocalModes"], []);
	choices = c.getSidePanelSectionState().rows[2].columns[0].choices;
	assert.ok(choices.indexOf("Vocal mode: Mellow") < 0, JSON.stringify(choices));
	sv.refs[0].setVoice({ vocalModeParams: { Soft: { pitch: 0, timbre: 0, pronunciation: 0 } } }); sv.tick(2);
	c.extraNames.setValue("Soft"); c.bRemoveNames.fire(); sv.tick();
	assert.ok(sv.status().indexOf("cannot be removed: Soft") >= 0, sv.status());
});

test("an old unchecked name is promoted once its points are selected", function () {
	var sv = mock.load(EDITOR, "en-us");
	sv.scriptData["sv2ParamPointTools.extraVocalModes"] = ["mellow"];
	sv.curve("vocalMode_Mellow").add(Q, 40); sv.select("vocalMode_Mellow", [Q]); sv.tick(2);
	assert.strictEqual(sv.ctx.fValue.getValue(), "40.0000");
	assert.strictEqual(JSON.stringify(sv.scriptData["sv2ParamPointTools.vocalModes"]), JSON.stringify({ Mellow: ["Vocal"] }));
	assert.deepStrictEqual(sv.scriptData["sv2ParamPointTools.extraVocalModes"], []);
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
