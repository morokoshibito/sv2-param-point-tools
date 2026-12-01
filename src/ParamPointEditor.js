// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 morokoshibito. Licensed under the GNU GPL v3; see LICENSE.
/*
 * [SV2] Param Point Editor (1/3, most used)
 * Select one point on a parameter curve to read and set its exact value and position.
 * Requires Synthesizer V Studio 2 Pro 2.1.2+. UI follows the SV language (English / Simplified Chinese).
 * Note: a SidePanelSection script's "name" must be ASCII, so it is not translated.
 */

function getClientInfo() {
	return {
		"name": "Param Point Editor",
		"category": "Utilities",
		"author": "morokoshibito",
		"versionNumber": 11,
		"minEditorVersion": 131330,
		"type": "SidePanelSection"
	};
}

//@@COMMON@@

var status = W("");
var fValue = W(""), fMeasure = W(""), fBeat = W(""), fQn = W(""), fSec = W("");
var bApply = W(0), bRevert = W(0), bPrev = W(0), bNext = W(0);
var FIELDS = { value: fValue, measure: fMeasure, beat: fBeat, qn: fQn, sec: fSec };

var st = { param: -1, pos: null, group: "", base: 0 };
var written = {}, lastKey = "", forceWrite = false, pendingPos = null, panelParam = "";

function setText(k, t) { written[k] = t; FIELDS[k].setValue(t); }
function dirty(k) { return String(FIELDS[k].getValue()) !== written[k]; }
function anyDirty() { for (var k in FIELDS) { if (dirty(k)) { return true; } } return false; }

function writeFields(abs, value) {
	var mb = blickToMB(abs);
	setText("value", fx(value, 4));
	setText("measure", String(mb.measure));
	setText("beat", fx(mb.beat, 4));
	setText("qn", fx(abs / SV.QUARTER, 6));
	setText("sec", fx(timeAxis().getSecondsFromBlick(abs), 6));
}

function clearFields() { for (var k in FIELDS) { setText(k, ""); } }

// target position (project blicks) from whichever box the user edited: { pos } or { err }
function targetPosition(currentAbs) {
	var n;
	if (dirty("measure") || dirty("beat")) {
		var m = num(fMeasure), b = num(fBeat);
		if (isNaN(m) || isNaN(b)) { return { err: T("Invalid number.") }; }
		if (m < 1 || m !== Math.floor(m)) { return { err: T("The bar must be a whole number, 1 or more.") }; }
		var idx = m - 1, marks = timeAxis().getAllMeasureMarks(), mm = marks[0];
		for (var i = 0; i < marks.length; i++) { if (marks[i].position <= idx) { mm = marks[i]; } }
		if (b < 1 || b >= mm.numerator + 1) { return { err: T("In bar %1 the beat must be at least 1 and less than %2.", m, mm.numerator + 1) }; }
		var beatLen = 4 / mm.denominator * SV.QUARTER;
		return { pos: mm.positionBlick + (idx - mm.position) * mm.numerator * beatLen + (b - 1) * beatLen };
	}
	if (dirty("qn")) { n = num(fQn); return isNaN(n) ? { err: T("Invalid number.") } : { pos: n * SV.QUARTER }; }
	if (dirty("sec")) {
		n = num(fSec);
		if (isNaN(n)) { return { err: T("Invalid number.") }; }
		if (n < 0) { return { err: T("That position is before the start of the note group; nothing changed.") }; }
		return { pos: timeAxis().getBlickFromSeconds(n) };
	}
	return { pos: currentAbs };
}

function refresh() {
	var dragging = false;
	try { dragging = selection().hasUnfinishedEdits(); } catch (e) {}
	var pick = scanSelection();

	if (!pick) {
		if (dragging && st.param >= 0) {
			status.setValue(T("%1 · dragging", pName(st.param)) + "\n" + T("Release the mouse to see the new value."));
			return;
		}
		if (st.param !== -1) { clearFields(); }
		st.param = -1;
		st.pos = null;
		lastKey = "";
		status.setValue(T("Click a point on a parameter curve.") + msgLine());
		rebuildIfNeeded();
		return;
	}

	st.param = pick.p;
	st.pos = pick.pos[0];
	st.group = groupKey();
	if (pendingPos !== null) {
		for (var i = 0; i < pick.pos.length; i++) { if (Math.abs(pick.pos[i] - pendingPos) < 1) { st.pos = pick.pos[i]; } }
		pendingPos = null;
	}
	var auto = automation(st.param);
	st.base = baseOf(st.param);
	var value = toAbs(auto.get(st.pos), st.base);          // the value SV shows, not the stored offset
	var pts = sortedPoints(auto), ci = -1;
	for (var j = 0; j < pts.length; j++) { if (Math.abs(pts[j][0] - st.pos) < 1) { ci = j; } }

	var info = T("%1 · curve point %2/%3", pName(st.param), ci + 1, pts.length);
	if (pick.pos.length > 1) { info += "\n" + T("%1 point(s) selected, showing the leftmost.", pick.pos.length); }
	else if (pick.others) { info += "\n" + T("Other parameter curves also have selected points."); }
	status.setValue(info + msgLine());

	// refresh the boxes only when it will not overwrite typing
	var key = st.group + "#" + st.param + "@" + st.pos;
	if (forceWrite || key !== lastKey || !anyDirty()) {
		writeFields(st.pos + offset(), value);
		forceWrite = false;
	}
	lastKey = key;
	rebuildIfNeeded();
}

function rebuildIfNeeded() {
	var k = st.param + "|" + (st.param >= 0 ? st.base : "");
	if (promptChanged() || k !== panelParam) {
		panelParam = k;
		try { SV.refreshSidePanel(); } catch (e) {}
	}
}

// true when the selection still matches what the boxes were filled from
function sameSelection() {
	var pick = scanSelection();
	if (!pick || pick.p !== st.param || groupKey() !== st.group) { return false; }
	for (var i = 0; i < pick.pos.length; i++) { if (Math.abs(pick.pos[i] - st.pos) < 1) { return true; } }
	return false;
}

function apply() {
	if (st.param < 0) { return; }
	if (!sameSelection()) {
		forceWrite = true;
		say(T("The selection or note group changed; check the values and press Apply again."));
		return;
	}
	var off = offset();
	var t = targetPosition(st.pos + off);
	if (t.err) { say(t.err); return; }
	var v = num(fValue);
	if (isNaN(v)) { say(T("Invalid number.")); return; }
	var newPos = Math.round(t.pos - off);
	if (newPos < 0) { say(T("That position is before the start of the note group; nothing changed.")); return; }
	var auto = automation(st.param), pts = sortedPoints(auto);
	for (var i = 0; i < pts.length; i++) {
		if (Math.abs(pts[i][0] - newPos) < 1 && Math.abs(pts[i][0] - st.pos) >= 1) {
			say(T("There is already another point at that position; nothing changed."));
			return;
		}
	}
	var base = baseOf(st.param), rel = toRel(st.param, v, base);   // shown value -> stored offset
	var shownAfter = toAbs(rel, base);
	if (newPos !== st.pos) { auto.remove(st.pos); }
	auto.add(newPos, rel);
	reselect(st.param, [st.pos], [newPos]);
	pendingPos = newPos;
	forceWrite = true;
	say(Math.abs(shownAfter - v) > 1e-9 ? T("Applied; the value was limited to %1 (the parameter's range).", fx(shownAfter, 4)) : T("Applied."));
}

function step(dir) {
	if (st.param < 0 || !sameSelection()) { return; }
	var pts = sortedPoints(automation(st.param)), ci = -1;
	for (var i = 0; i < pts.length; i++) { if (Math.abs(pts[i][0] - st.pos) < 1) { ci = i; } }
	var ni = ci + dir;
	if (ci < 0 || ni < 0 || ni >= pts.length) { say(dir < 0 ? T("Already the first point.") : T("Already the last point.")); return; }
	var all = scanSelection();
	reselect(st.param, all ? all.pos : [], [pts[ni][0]]);
	pendingPos = pts[ni][0];
	forceWrite = true;
}

bApply.setValueChangeCallback(wrap(apply));
bRevert.setValueChangeCallback(wrap(function () { forceWrite = true; }));
bPrev.setValueChangeCallback(wrap(function () { step(-1); }));
bNext.setValueChangeCallback(wrap(function () { step(1); }));

startLoop(50, refresh);

function getSidePanelSectionState() {
	var vl = T("Value");
	if (st.param >= 0) {
		var p = PARAMS[st.param];
		var range = (p.min !== null) ? p.min + " ~ " + p.max : T("no range limit");
		var note = st.base === null ? "; " + T("relative to the vocal mode setting")
			: (st.base !== 0 ? "; " + T("voice default %1", fx(st.base, 3)) : "");
		vl = T("Value (%1)", (p.unit ? pUnit(st.param) + ", " : "") + range + note);
	}
	return {
		"title": T("Param Point Editor"),
		"rows": [
			row([ro(status, 1.0, 40)]),
			label(vl),
			row([box(fValue, 1.0)]),
			label(T("Bar  |  Beat")),
			row([box(fMeasure, 0.5), box(fBeat, 0.5)]),
			label(T("Quarter notes  |  Seconds")),
			row([box(fQn, 0.5), box(fSec, 0.5)]),
			row([btn(T("Apply"), bApply, 0.5), btn(T("Revert"), bRevert, 0.5)]),
			row([btn(T("<< Previous point"), bPrev, 0.5), btn(T("Next point >>"), bNext, 0.5)])
		].concat(vocalModePromptRows())
	};
}
