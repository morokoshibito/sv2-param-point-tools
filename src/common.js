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
// Strict number parsing: "1,5", "0.3x" or "12abc" are rejected (NaN) instead of being read as 1, 0.3, 12.
// Full-width digits, point and signs typed with a Chinese / Japanese input method are accepted.
function parseNum(text) {
	var s = String(text).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
		.replace(/．/g, ".").replace(/[－−]/g, "-").replace(/＋/g, "+").replace(/^\s+|\s+$/g, "");
	if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s)) { return NaN; }
	return parseFloat(s);
}
function num(w) { return parseNum(w.getValue()); }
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

// Vocal mode names cannot be listed through the scripting API, and NoteGroup#getParameter
// adds a parameter to the note group for any name it is given (it then shows as "N/A" in SV).
// So getParameter is only called for a vocal mode on a track where it is known to exist:
//  - it is in the voice settings (vocalModeParams) of a note group on that track, or
//  - points on that curve were seen selected on that track (getSelectedPoints has no side effects).
// Names typed by the user are accepted only when selected points are found on that curve.
// Known names and the tracks they were seen on are saved in the project, shared by all panels.
var VOCAL_MODES_KEY = "sv2ParamPointTools.vocalModes";            // { "Mellow": ["Track 1", ...] }
var LEGACY_VOCAL_MODES_KEY = "sv2ParamPointTools.extraVocalModes"; // older versions: unchecked names
var VM_PREFIX = "vocalMode_";

function isArray(v) { return Object.prototype.toString.call(v) === "[object Array]"; }
function savedModes() {
	try {
		var v = SV.getProject().getScriptData(VOCAL_MODES_KEY);
		if (v && typeof v === "object" && !isArray(v)) { return v; }
	} catch (e) {}
	return {};
}
function writeSavedModes(o) { try { SV.getProject().setScriptData(VOCAL_MODES_KEY, o); } catch (e) {} }
function legacyModes() {
	try {
		var v = SV.getProject().getScriptData(LEGACY_VOCAL_MODES_KEY);
		return isArray(v) ? v.slice(0) : [];
	} catch (e) { return []; }
}
function writeLegacyModes(a) { try { SV.getProject().setScriptData(LEGACY_VOCAL_MODES_KEY, a); } catch (e) {} }

function trackName() { try { return SV.getMainEditor().getCurrentTrack().getName(); } catch (e) { return ""; } }

// vocal mode names in the voice settings of the note groups on the current track
function voiceVocalModes() {
	var names = [];
	function add(voice) {
		var vm = voice && voice.vocalModeParams;
		if (!vm) { return; }
		for (var k in vm) { if (vm.hasOwnProperty(k) && names.indexOf(k) < 0) { names.push(k); } }
	}
	try { add(groupRef().getVoice()); } catch (e) {}
	try {
		var tr = SV.getMainEditor().getCurrentTrack();
		for (var g = 0; g < tr.getNumGroups(); g++) { add(tr.getGroupReference(g).getVoice()); }
	} catch (e2) {}
	return names;
}

function typeCandidates(name) {
	var b = String(name).replace(/\s+/g, "_"), c = capitalizeParts(b);
	return b === c ? [VM_PREFIX + b] : [VM_PREFIX + b, VM_PREFIX + c];
}
function sameMode(a, b) { return String(a).replace(/\s+/g, "_").toLowerCase() === String(b).replace(/\s+/g, "_").toLowerCase(); }
function findVocalMode(name) {
	for (var j = 0; j < PARAMS.length; j++) { if (PARAMS[j].vocalMode && sameMode(PARAMS[j].vocalMode, name)) { return j; } }
	return -1;
}
// reads the range with getParameter: only where the vocal mode exists (usableOn the current track)
function setRange(p) {
	try {
		var r = groupRef().getTarget().getParameter(p.type).getDefinition().range;
		if (r && r[1] > r[0]) { p.min = r[0]; p.max = r[1]; }
	} catch (e) {}
	p.rangeRead = true;
}
// adds an entry (no getParameter call); returns its index
function addVocalMode(name) {
	var j = findVocalMode(name);
	if (j < 0) {
		var c = typeCandidates(name);
		PARAMS.push({ type: c[0], cands: c, name: name, vocalMode: name, unit: "", min: 0, max: 150,
			tracks: {}, saved: false, fromVoice: false, hidden: false, rangeRead: false });
		j = PARAMS.length - 1;
	}
	return j;
}
// true when getParameter may be called for this parameter on the named track
function usableOn(pIdx, tName) {
	var p = PARAMS[pIdx];
	return !p.vocalMode || !!p.tracks[tName];
}
function seenAnywhere(p) { for (var t in p.tracks) { if (p.tracks.hasOwnProperty(t)) { return true; } } return false; }

// records that the vocal mode exists on the current track, and saves it in the project
function markSeen(p) {
	var t = trackName();
	if (p.tracks[t]) { return; }
	p.tracks[t] = true;
	if (p.fromVoice) { return; }
	var exact = p.type.slice(VM_PREFIX.length), o = savedModes(), list = [];
	for (var k in o) {
		if (o.hasOwnProperty(k) && sameMode(k, exact)) {
			if (isArray(o[k])) { list = list.concat(o[k]); }
			delete o[k];
		}
	}
	if (list.indexOf(t) < 0) { list.push(t); }
	o[exact] = list;
	writeSavedModes(o);
	var leg = legacyModes(), keep = [];
	for (var i = 0; i < leg.length; i++) { if (!sameMode(leg[i], exact)) { keep.push(leg[i]); } }
	if (keep.length !== leg.length) { writeLegacyModes(keep); }
	p.saved = true;
}

// Adds vocal modes to PARAMS (append only, so indices stay valid). There is no event for
// "another note group was opened" or "the voice was changed", so every refresh compares the open
// group and its vocal mode names with the last check and re-reads at once when they differ;
// otherwise the whole track is re-read once a second.
var lastSync = 0, lastVoiceKey = "";
function currentVoiceKey() {
	var k = groupKey();
	try {
		var vm = groupRef().getVoice().vocalModeParams, n = [];
		for (var x in vm) { if (vm.hasOwnProperty(x)) { n.push(x); } }
		k += "|" + n.join(",");
	} catch (e) {}
	return k;
}
function syncParams() {
	var now = Date.now(), key = currentVoiceKey();
	if (key === lastVoiceKey && now - lastSync < 1000) { return; }
	lastSync = now; lastVoiceKey = key;
	var v = voiceVocalModes(), o = savedModes(), leg = legacyModes(), t = trackName(), i, p;
	for (i = 0; i < v.length; i++) {
		p = PARAMS[addVocalMode(v[i])];
		p.fromVoice = true; p.hidden = false; p.tracks[t] = true;
		if (!p.rangeRead) { setRange(p); }
	}
	for (var name in o) {
		if (!o.hasOwnProperty(name)) { continue; }
		p = PARAMS[addVocalMode(name)];
		if (!p.saved) { p.saved = true; p.hidden = false; p.type = VM_PREFIX + name; }
		var tl = isArray(o[name]) ? o[name] : [];
		for (var j = 0; j < tl.length; j++) { p.tracks[tl[j]] = true; }
	}
	for (i = 0; i < leg.length; i++) { addVocalMode(leg[i]); }   // only looked for among selected points
}

// The selection callback tells that points were selected on *some* parameter curve: SV 2.3
// reports only "parameter", not which curve. If no known curve then has selected points, the
// points are on a vocal mode whose name is unknown, and the panel asks for that name.
// (If a future SV reports the curve name, e.g. "vocalMode_Mellow", it is used directly.)
var paramSelected = false;                   // points selected on a parameter, not found yet
function watchSelection() {
	try {
		selection().registerSelectionCallback(function (kind, isSelected) {
			var k = String(kind), m = /^vocalMode_(.+)$/i.exec(k);
			if (m) { PARAMS[addVocalMode(m[1])].hidden = false; }
			if (/parameter|point|vocalMode/i.test(k)) { paramSelected = !!isSelected; }
		});
		selection().registerClearCallback(function () { paramSelected = false; });
	} catch (e) {}
}

function parseNames(text) {
	var list = String(text).split(/[,，、;；\n]+/), out = [];
	for (var i = 0; i < list.length; i++) { var n = list[i].replace(/^\s+|\s+$/g, ""); if (n) { out.push(n); } }
	return out;
}

// the exact name of a vocal mode that has selected points under one of the spellings of name, or null
function verifyVocalMode(name) {
	var c = typeCandidates(name);
	for (var i = 0; i < c.length; i++) {
		var got;
		try { got = selection().getSelectedPoints(c[i]); } catch (e) { continue; }
		if (got && got.length) { return c[i].slice(VM_PREFIX.length); }
	}
	return null;
}
// Adds typed names, but only those with selected points on their curve.
// Returns { msg, bad }: bad = names not added, left in the box for correction.
function addTypedVocalModes(text) {
	var names = parseNames(text), ok = [], bad = [];
	if (!names.length) { return { msg: T("Type vocal mode names first, separated by commas."), bad: [] }; }
	for (var i = 0; i < names.length; i++) {
		var exact = verifyVocalMode(names[i]);
		if (exact === null) { bad.push(names[i]); continue; }
		var p = PARAMS[addVocalMode(exact)];
		p.type = VM_PREFIX + exact; p.hidden = false;
		markSeen(p);
		if (!p.rangeRead) { setRange(p); }
		ok.push(exact);
	}
	var msg = [];
	if (ok.length) { msg.push(T("Added vocal modes: %1", ok.join(", "))); }
	if (bad.length) { msg.push(T("Not added: %1. Select a point on that vocal mode's curve first, and type the name as shown in SV.", bad.join(", "))); }
	return { msg: msg.join(" "), bad: bad };
}
// Forgets saved names (a typo, or a vocal mode no longer used). Returns the message.
function removeVocalModes(text) {
	var names = parseNames(text), voice = voiceVocalModes(), o = savedModes(), leg = legacyModes();
	var done = [], missing = [], blocked = [], i, k;
	if (!names.length) { return T("Type vocal mode names first, separated by commas."); }
	for (i = 0; i < names.length; i++) {
		var n = names[i], inVoice = false, found = false;
		for (k = 0; k < voice.length; k++) { if (sameMode(voice[k], n)) { inVoice = true; } }
		if (inVoice) { blocked.push(n); continue; }
		for (k in o) { if (o.hasOwnProperty(k) && sameMode(k, n)) { delete o[k]; found = true; } }
		var keep = [];
		for (k = 0; k < leg.length; k++) { if (sameMode(leg[k], n)) { found = true; } else { keep.push(leg[k]); } }
		leg = keep;
		var j = findVocalMode(n);
		if (j >= 0) { PARAMS[j].hidden = true; PARAMS[j].saved = false; PARAMS[j].tracks = {}; }
		(found || j >= 0 ? done : missing).push(n);
	}
	writeSavedModes(o); writeLegacyModes(leg);
	var msg = [];
	if (done.length) { msg.push(T("Removed vocal modes: %1", done.join(", "))); }
	if (missing.length) { msg.push(T("Not in the list: %1", missing.join(", "))); }
	if (blocked.length) { msg.push(T("From the voice settings, cannot be removed: %1", blocked.join(", "))); }
	return msg.join(" ");
}
// names saved in the project, unchecked ones from older versions marked
function savedModesText() {
	var o = savedModes(), leg = legacyModes(), out = [];
	for (var k in o) { if (o.hasOwnProperty(k)) { out.push(k); } }
	for (var i = 0; i < leg.length; i++) { out.push(T("%1 (unconfirmed)", leg[i])); }
	return out.length ? T("Saved vocal modes: %1", out.join(", ")) : T("Saved vocal modes: none");
}

// prompt shown by Point Editor and Point Batch while points sit on an unknown vocal mode
var vmName = W(""), bVmAdd = W(0), promptShown = false;
function promptActive() { return paramSelected; }
// true when the prompt appeared or disappeared (the panel must be rebuilt)
function promptChanged() {
	var a = promptActive();
	if (a === promptShown) { return false; }
	promptShown = a; return true;
}
function vocalModePromptRows() {
	if (!promptShown) { return []; }
	return [label(T("Points on a vocal mode that was not recognised? Type its name as shown in SV:")),
		row([box(vmName, 0.65), btn(T("Add"), bVmAdd, 0.35)])];
}
bVmAdd.setValueChangeCallback(function () {
	try {
		var r = addTypedVocalModes(vmName.getValue());
		vmName.setValue(r.bad.join(", "));
		say(r.msg);
	} catch (e) { say(T("Error: %1", e)); }
});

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
		var m = null, vm = voice.vocalModeParams || {};
		for (var k in vm) { if (vm.hasOwnProperty(k) && sameMode(k, p.vocalMode)) { m = vm[k]; } }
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
	try { syncParams(); } catch (e) {}
	var sel = selection();
	var pick = null, others = 0;
	for (var i = 0; i < PARAMS.length; i++) {
		var p = PARAMS[i], cands = p.cands || [p.type], arr = null;
		if (p.hidden) { continue; }
		if (p.vocalMode && p.saved) { cands = [p.type]; }                    // exact name known
		for (var c = 0; c < cands.length; c++) {
			var got;
			try { got = sel.getSelectedPoints(cands[c]); } catch (e) { continue; }
			if (got && got.length) {
				arr = got;
				if (p.type !== cands[c]) { p.type = cands[c]; p.rangeRead = false; }   // this spelling has the points
				if (p.vocalMode) { markSeen(p); if (!p.rangeRead) { setRange(p); } }
				break;
			}
		}
		if (!arr) { continue; }
		if (pick) { others++; continue; }
		var pos = [];
		for (var j = 0; j < arr.length; j++) { pos.push((arr[j] instanceof Array) ? arr[j][0] : arr[j]); }
		pos.sort(function (a, b) { return a - b; });
		pick = { p: i, pos: pos };
	}
	if (pick) { pick.others = others; paramSelected = false; }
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
	SV.setTimeout(START_DELAY_MS, function () { watchSelection(); loop(); });
}
