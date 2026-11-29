// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 morokoshibito. Licensed under the GNU GPL v3; see LICENSE.
// ------------------------------------------------------------------ i18n
// T("text %1 %2", a, b): translate with SV.T, then fill %1, %2 ...
function T(s) {
	var r = SV.T(s);
	for (var i = 1; i < arguments.length; i++) { r = r.split("%" + i).join(String(arguments[i])); }
	return r;
}

// ------------------------------------------------------------------ common
// voiceKey: the matching default in the note group's voice settings (NoteGroupReference#getVoice).
var PARAMS = [
	{ type: "pitchDelta",   name: "Pitch Deviation",  unit: "cents", min: -1200, max: 1200 },
	{ type: "vibratoEnv",   name: "Vibrato Envelope", unit: "x",     min: 0,     max: 2 },
	{ type: "loudness",     name: "Loudness",         unit: "dB",    min: -48,   max: 12, voiceKey: "paramLoudness" },
	{ type: "tension",      name: "Tension",          unit: "",      min: -1,    max: 1,  voiceKey: "paramTension" },
	{ type: "breathiness",  name: "Breathiness",      unit: "",      min: -1,    max: 1,  voiceKey: "paramBreathiness" },
	{ type: "voicing",      name: "Voicing",          unit: "",      min: 0,     max: 1 },
	{ type: "gender",       name: "Gender",           unit: "",      min: -1,    max: 1,  voiceKey: "paramGender" },
	{ type: "toneShift",    name: "Tone Shift",       unit: "",      min: null,  max: null, voiceKey: "paramToneShift" },
	{ type: "mouthOpening", name: "Mouth Opening",    unit: "",      min: null,  max: null }
];
// Vocal modes (vocalMode_<Name>) are appended by syncParams(). Entries are only ever appended,
// so an index into PARAMS stays valid while the script runs.
function pName(i) { return PARAMS[i].vocalMode ? T("Vocal mode: %1", PARAMS[i].vocalMode) : T(PARAMS[i].name); }
function pUnit(i) { return PARAMS[i].unit ? T(PARAMS[i].unit) : ""; }

function W(v) { var w = SV.create("WidgetValue"); w.setValue(v); return w; }
function fx(n, d) { return (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
function num(w) { return parseFloat(w.getValue()); }
function selection() { return SV.getMainEditor().getSelection(); }
function groupRef() { return SV.getMainEditor().getCurrentGroup(); }
function offsetOf(ref) { try { return ref.getTimeOffset(); } catch (e) { return 0; } }
function offset() { return offsetOf(groupRef()); }
// Identifies the note group open in the piano roll. Point positions are group-local,
// so a remembered position is only valid while this key stays the same.
function groupKey() {
	try {
		var ed = SV.getMainEditor(), ref = ed.getCurrentGroup();
		return ed.getCurrentTrack().getName() + "/" + ref.getTarget().getName() + "@" + offsetOf(ref);
	} catch (e) { return ""; }
}
function timeAxis() { return SV.getProject().getTimeAxis(); }
function autoOf(ref, pIdx) { return ref.getTarget().getParameter(PARAMS[pIdx].type); }
function automation(pIdx) { return autoOf(groupRef(), pIdx); }

function clampValue(pIdx, v) {
	var p = PARAMS[pIdx];
	if (p.min !== null && v < p.min) { v = p.min; }
	if (p.max !== null && v > p.max) { v = p.max; }
	return v;
}

// ------------------------------------------------------------------ vocal modes
function capitalizeParts(name) {
	var parts = name.split("_");
	for (var i = 0; i < parts.length; i++) { parts[i] = parts[i].charAt(0).toUpperCase() + parts[i].slice(1).toLowerCase(); }
	return parts.join("_");
}

// vocal mode names from the voice settings of the open group and of its track's main group
function vocalModeNames(ref) {
	var names = [];
	function add(voice) {
		var vm = voice && voice.vocalModeParams;
		if (!vm) { return; }
		for (var k in vm) { if (vm.hasOwnProperty(k) && names.indexOf(k) < 0) { names.push(k); } }
	}
	try { add(ref.getVoice()); } catch (e) {}
	try { add(SV.getMainEditor().getCurrentTrack().getGroupReference(0).getVoice()); } catch (e2) {}
	return names;
}

// parameter type for a vocal mode: the name as written, else with each part capitalized
function vocalModeType(ref, name) {
	var base = name.replace(/\s+/g, "_"), cands = [base, capitalizeParts(base)];
	for (var i = 0; i < cands.length; i++) {
		try { if (ref.getTarget().getParameter("vocalMode_" + cands[i])) { return "vocalMode_" + cands[i]; } } catch (e) {}
	}
	return null;
}

// add vocal modes found in the voice settings; returns true when the list grew
function syncParams(ref) {
	var grew = false, names = vocalModeNames(ref);
	for (var i = 0; i < names.length; i++) {
		var known = false;
		for (var j = 0; j < PARAMS.length; j++) { if (PARAMS[j].vocalMode === names[i]) { known = true; } }
		if (known) { continue; }
		var type = vocalModeType(ref, names[i]);
		if (!type) { continue; }
		var lo = 0, hi = 150;
		try { var r = ref.getTarget().getParameter(type).getDefinition().range; if (r && r[1] > r[0]) { lo = r[0]; hi = r[1]; } } catch (e) {}
		PARAMS.push({ type: type, name: names[i], vocalMode: names[i], unit: "", min: lo, max: hi });
		grew = true;
	}
	return grew;
}

// ------------------------------------------------------------------ absolute values
// Curve points are stored as offsets from the note group's default voice settings, so the
// value SV shows = default + stored value. baseOf() returns that default (0 when there is
// none), or null for a vocal mode whose pitch / timbre / pronunciation settings differ
// (then there is no single default and the stored value is shown as it is).
function baseOf(pIdx, ref) {
	var p = PARAMS[pIdx], voice;
	try { voice = (ref || groupRef()).getVoice(); } catch (e) { return 0; }
	if (!voice) { return 0; }
	if (p.voiceKey) { return typeof voice[p.voiceKey] === "number" ? voice[p.voiceKey] : 0; }
	if (p.vocalMode) {
		var m = voice.vocalModeParams && voice.vocalModeParams[p.vocalMode];
		if (!m) { return 0; }
		if (m.pitch === m.timbre && m.timbre === m.pronunciation && typeof m.pitch === "number") { return m.pitch; }
		return null;
	}
	return 0;
}
function toAbs(rel, base) { return base === null ? rel : rel + base; }
// absolute value -> stored value, kept inside the parameter's range both ways
function toRel(pIdx, abs, base) {
	var r = base === null ? clampValue(pIdx, abs) : clampValue(pIdx, abs) - base;
	return clampValue(pIdx, r);
}
// a stored value that is valid as stored and as shown
function clampStored(pIdx, rel, base) { return toRel(pIdx, toAbs(rel, base), base); }

function sortedPoints(auto) {
	var pts = auto.getAllPoints();
	pts.sort(function (a, b) { return a[0] - b[0]; });
	return pts;
}

function blickToMB(blick) {
	var mm = timeAxis().getMeasureMarkAtBlick(blick);
	var beatLen = 4 / mm.denominator * SV.QUARTER;
	var beats = Math.round((blick - mm.positionBlick) / beatLen * 1e6) / 1e6;
	var mOff = Math.floor(beats / mm.numerator);
	return { measure: mm.position + mOff + 1, beat: beats - mOff * mm.numerator + 1 };
}

function mbText(blick) {
	var mb = blickToMB(blick);
	return T("Bar %1  Beat %2", mb.measure, fx(mb.beat, 3));
}

// first parameter with selected points: {p, pos: sorted group-local positions, others}
function scanSelection() {
	try { syncParams(groupRef()); } catch (e) {}
	var sel = selection();
	var pick = null, others = 0;
	for (var i = 0; i < PARAMS.length; i++) {
		var arr;
		try { arr = sel.getSelectedPoints(PARAMS[i].type); } catch (e) { continue; }
		if (!arr || !arr.length) { continue; }
		if (pick) { others++; continue; }
		var pos = [];
		for (var j = 0; j < arr.length; j++) { pos.push((arr[j] instanceof Array) ? arr[j][0] : arr[j]); }
		pos.sort(function (a, b) { return a - b; });
		pick = { p: i, pos: pos };
	}
	if (pick) { pick.others = others; }
	return pick;
}

function reselect(pIdx, olds, news) {
	var sel = selection();
	if (olds.length) { sel.unselectPoints(PARAMS[pIdx].type, olds); }
	if (news.length) { sel.selectPoints(PARAMS[pIdx].type, news); }
}

// status messages disappear after 4 s
var message = "", messageTime = 0;
function say(t) { message = t; messageTime = Date.now(); }
function msgLine() { return (message && Date.now() - messageTime < 4000) ? "\n" + message : ""; }

function row(cols) { return { "type": "Container", "columns": cols }; }
function label(t) { return { "type": "Label", "text": t }; }
function box(v, w) { return { "type": "TextBox", "value": v, "width": w }; }
function ro(v, w, h) { return { "type": "TextArea", "value": v, "height": h || 20, "width": w, "readOnly": true }; }
function btn(t, v, w) { return { "type": "Button", "text": t, "value": v, "width": w }; }
function combo(v, choices, w) { return { "type": "ComboBox", "value": v, "choices": choices, "height": 50, "width": w }; }
function check(t, v) { return { "type": "CheckBox", "text": t, "value": v, "width": 1.0 }; }
function wrap(f) { return function () { try { f(); } catch (e) { say(T("Error: %1", e)); } }; }
// The first run is deferred: while the script is still loading, SV has not read
// getTranslations yet, so SV.T returns English. If SV.refreshSidePanel() is called
// at that moment the panel title is cached in English. Never call SV.T or
// SV.refreshSidePanel() at the top level of a script.
var START_DELAY_MS = 300;
function startLoop(ms, f) {
	function loop() {
		try { f(); } catch (e) { say(T("Error: %1", e)); }
		SV.setTimeout(ms, loop);
	}
	SV.setTimeout(START_DELAY_MS, loop);
}
