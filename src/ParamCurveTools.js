// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 morokoshibito. Licensed under the GNU GPL v3; see LICENSE.
/*
 * [SV2] Param Curve Tools (3/3, less used)
 * Playhead readout and insert, curve simplification, copy selected points to another parameter or group.
 * Requires Synthesizer V Studio 2 Pro 2.1.2+. UI follows the SV language (English / Simplified Chinese).
 * Note: a SidePanelSection script's "name" must be ASCII, so it is not translated.
 */

function getClientInfo() {
	return {
		"name": "Param Curve Tools",
		"category": "Utilities",
		"author": "morokoshibito",
		"versionNumber": 7,
		"minEditorVersion": 131330,
		"type": "SidePanelSection"
	};
}

//@@COMMON@@

var status = W("");
var phParam = W(2), bInsert = W(0);
var threshold = W("0.002"), bSimplify = W(0);
var tgtParam = W(3), tgtGroup = W(0), dq = W("0"), mapRange = W(false), overwrite = W(false), bCopy = W(0);
var extraNames = W(""), bAddNames = W(0), bRemoveNames = W(0), savedInfo = W("");

var st = { param: -1, pos: [] };
// The group list is read from the project on every refresh. NoteGroupReference
// objects are never kept between refreshes: a deleted group leaves a dead reference
// ("cannot access a deleted NoteGroupReference"), so copy() looks the target up again.
var groupNames = [], groupSig = null;

// The parameter lists show ordinary parameters and the vocal modes known to exist (in the voice
// settings, or seen selected / added by the user). Combo values are positions in this list.
function visible() {
	var v = [];
	for (var i = 0; i < PARAMS.length; i++) {
		var p = PARAMS[i];
		if (!p.vocalMode || (!p.hidden && (p.saved || p.fromVoice || seenAnywhere(p)))) { v.push(i); }
	}
	return v;
}
var shown = visible();                                 // the list the combo boxes were built from
function names() { var n = []; for (var i = 0; i < shown.length; i++) { n.push(pName(shown[i])); } return n; }
function comboParam(w) { var i = shown[Number(w.getValue())]; return i === undefined ? 0 : i; }
function setComboParam(w, pIdx) { var k = shown.indexOf(pIdx); w.setValue(k >= 0 ? k : shown.indexOf(2)); }   // 2 = Loudness

// playhead readout follows the parameter of the selected points; otherwise the combo box
function phIndex() { return st.param >= 0 ? st.param : comboParam(phParam); }

function playhead() {
	var sec = SV.getPlayback().getPlayhead(), abs = timeAxis().getBlickFromSeconds(sec);
	return { sec: sec, abs: abs, local: abs - offset() };
}

// rebuild the parameter lists when vocal modes appear; keep both combo boxes on the same parameter
function syncParamLists() {
	var v = visible();
	if (v.join(",") === shown.join(",")) { return; }
	var ph = comboParam(phParam), tg = comboParam(tgtParam);
	shown = v; setComboParam(phParam, ph); setComboParam(tgtParam, tg);
	try { SV.refreshSidePanel(); } catch (e) {}
}

function refresh() {
	syncGroups();
	syncSelection();
	syncParamLists();
	var p = phIndex(), ph = playhead(), line;
	if (usableOn(p, trackName())) {
		var shown = toAbs(automation(p).get(ph.local), baseOf(p));   // the value SV shows
		line = pName(p) + " = " + fx(shown, 4) + (PARAMS[p].unit ? " " + pUnit(p) : "");
	} else {
		line = pName(p) + ": " + notSeenText();
	}
	status.setValue(T("Playhead %1 · %2 s", mbText(ph.abs), fx(ph.sec, 3)) + "\n" + line + msgLine());
	savedInfo.setValue(savedModesText());
}

// read the selection fresh; called by refresh() and before every action
function syncSelection() {
	var pick = scanSelection();
	if (pick) {
		if (pick.p !== st.param) { syncParamLists(); setComboParam(phParam, pick.p); }
		st.param = pick.p; st.pos = pick.pos;
	} else { st.param = -1; st.pos = []; }
}

function insertAtPlayhead() {
	var p = phIndex(), ph = playhead();
	if (!usableOn(p, trackName())) { say(pName(p) + ": " + notSeenText()); return; }
	if (ph.local < 0) { say(T("The playhead is before the start of the current group.")); return; }
	var pos = Math.round(ph.local), auto = automation(p);
	auto.add(pos, auto.get(pos));
	reselect(p, st.param === p ? st.pos.slice(0) : [], [pos]);
	say(T("Inserted a point at the current curve value."));
}

function simplify() {
	var p = phIndex();
	if (!usableOn(p, trackName())) { say(pName(p) + ": " + notSeenText()); return; }
	var auto = automation(p), th = num(threshold);
	if (isNaN(th) || th <= 0) { say(T("Invalid threshold.")); return; }
	var all = sortedPoints(auto);
	if (all.length < 3) { say(T("Too few points to simplify.")); return; }
	var whole = st.pos.length < 2, b, e;
	if (whole) { b = all[0][0]; e = all[all.length - 1][0]; }
	else { b = st.pos[0]; e = st.pos[st.pos.length - 1]; }
	var before = all.length;
	if (!whole) { reselect(p, st.pos.slice(0), []); }
	auto.simplify(b, e, th);
	var after = auto.getAllPoints().length;
	say(whole ? T("Whole curve: %1 -> %2 point(s).", before, after) : T("Selected range: %1 -> %2 point(s).", before, after));
}

// [{ref, label}] for every note group reference in the project, read fresh
function listGroups() {
	var out = [];
	var project = SV.getProject();
	for (var t = 0; t < project.getNumTracks(); t++) {
		var track = project.getTrack(t);
		for (var g = 0; g < track.getNumGroups(); g++) {
			var ref = track.getGroupReference(g);
			var label = track.getName() + " / " + (g === 0 ? T("Main group") :
				ref.getTarget().getName() + " @ " + T("bar %1", blickToMB(offsetOf(ref)).measure));
			out.push({ ref: ref, label: label, track: track.getName() });
		}
	}
	return out;
}

// Rebuild the target list when groups are added, deleted, renamed or moved.
// The selected target is kept by its label; on the first run the current group is selected.
// Returns true when the chosen target disappeared (the selection fell back to another group).
function syncGroups() {
	var list = listGroups(), labels = [];
	for (var i = 0; i < list.length; i++) { labels.push(list[i].label); }
	var sig = labels.join("\n");
	if (sig === groupSig) { return false; }

	var first = (groupSig === null);
	var prevLabel = groupNames[Number(tgtGroup.getValue())];
	groupSig = sig;
	groupNames = labels;

	var pick = -1;
	if (!first && prevLabel !== undefined) { pick = labels.indexOf(prevLabel); }
	if (pick < 0) {
		var cur = groupRef();
		for (var j = 0; j < list.length; j++) {
			if (list[j].ref.getTarget().getName() === cur.getTarget().getName() && offsetOf(list[j].ref) === offsetOf(cur)) { pick = j; }
		}
	}
	tgtGroup.setValue(pick < 0 ? 0 : pick);
	var lost = !first && prevLabel !== undefined && labels.indexOf(prevLabel) < 0;
	if (lost) { say(T("The target group no longer exists; please choose another one.")); }
	try { SV.refreshSidePanel(); } catch (e) {}
	return lost;
}

function rangeOf(pIdx, auto) {
	try { var r = auto.getDefinition().range; if (r && r[1] > r[0]) { return r; } } catch (e) {}
	return PARAMS[pIdx].min !== null ? [PARAMS[pIdx].min, PARAMS[pIdx].max] : null;
}

function copy() {
	if (st.param < 0) { say(T("Select the points to copy first.")); return; }
	var gi = Number(tgtGroup.getValue()), tp = comboParam(tgtParam), shift = num(dq);
	// look the target up again right now; never reuse a reference from an earlier refresh
	var list = listGroups(), label = groupNames[gi], dst = null, dstTrack = "";
	for (var g = 0; g < list.length; g++) { if (list[g].label === label) { dst = list[g].ref; dstTrack = list[g].track; break; } }
	if (!dst) { syncGroups(); say(T("The target group no longer exists; please choose another one.")); return; }
	if (isNaN(shift)) { say(T("Invalid time offset.")); return; }
	// never call getParameter for a vocal mode on a track where it is not known to exist:
	// that would add an "N/A" parameter to the target group
	if (!usableOn(tp, dstTrack)) { say(T("%1 has not been seen on track \"%2\" yet: select one of its points on that track first (draw one if the curve is empty).", pName(tp), dstTrack)); return; }
	var srcAuto = automation(st.param), dstAuto = autoOf(dst, tp), srcOff = offset(), dstOff = offsetOf(dst);
	var sr = rangeOf(st.param, srcAuto), tr = rangeOf(tp, dstAuto);
	var map = mapRange.getValue() && sr && tr;
	// copy the values SV shows: each group may have different voice defaults
	var srcBase = baseOf(st.param), dstBase = baseOf(tp, dst);

	var out = [], skipped = 0, clipped = 0;
	for (var i = 0; i < st.pos.length; i++) {
		var local = Math.round(st.pos[i] + srcOff - dstOff + shift * SV.QUARTER);
		if (local < 0) { skipped++; continue; }
		var v = toAbs(srcAuto.get(st.pos[i]), srcBase);
		if (map) { v = tr[0] + (v - sr[0]) / (sr[1] - sr[0]) * (tr[1] - tr[0]); }
		var rel = toRel(tp, v, dstBase);
		if (Math.abs(toAbs(rel, dstBase) - v) > 1e-9) { clipped++; }
		out.push([local, rel]);
	}
	if (!out.length) { say(T("All points fall before the start of the target group; nothing copied. Try a larger time offset.")); return; }
	var ex = sortedPoints(dstAuto), replaced = 0;
	if (overwrite.getValue()) {
		for (var j = 0; j < ex.length; j++) {
			if (ex[j][0] >= out[0][0] && ex[j][0] <= out[out.length - 1][0]) { dstAuto.remove(ex[j][0]); }
		}
	} else {
		for (var e = 0; e < ex.length; e++) {
			for (var o = 0; o < out.length; o++) { if (Math.abs(ex[e][0] - out[o][0]) < 1) { replaced++; break; } }
		}
	}
	for (var k = 0; k < out.length; k++) { dstAuto.add(out[k][0], out[k][1]); }
	var msg = [skipped ? T("Copied %1 point(s) to %2; skipped %3.", out.length, pName(tp), skipped)
		: T("Copied %1 point(s) to %2.", out.length, pName(tp))];
	if (replaced) { msg.push(T("%1 existing point(s) at the same positions were replaced.", replaced)); }
	if (clipped) { msg.push(T("%1 value(s) were limited to the target parameter's range.", clipped)); }
	say(msg.join(" "));
}

// needsTarget: stop instead of silently copying into another group when the target vanished
function action(f, needsTarget) {
	return wrap(function () {
		var lost = syncGroups();
		syncSelection();
		if (lost && needsTarget) { return; }
		f();
	});
}
bInsert.setValueChangeCallback(action(insertAtPlayhead, false));
bSimplify.setValueChangeCallback(action(simplify, false));
bCopy.setValueChangeCallback(action(copy, true));
bAddNames.setValueChangeCallback(wrap(function () {
	var r = addTypedVocalModes(extraNames.getValue());
	extraNames.setValue(r.bad.join(", "));
	syncParamLists();
	say(r.msg);
}));
bRemoveNames.setValueChangeCallback(wrap(function () {
	var m = removeVocalModes(extraNames.getValue());
	extraNames.setValue("");
	syncParamLists();
	say(m);
}));

function notSeenText() { return T("select one of its points on this track first"); }

startLoop(100, refresh);

function getSidePanelSectionState() {
	var n = names();
	return {
		"title": T("Param Curve Tools"),
		"rows": [
			row([ro(status, 1.0, 55)]),

			label(T("Playhead (uses this parameter when nothing is selected)")),
			row([combo(phParam, n, 0.5), btn(T("Insert point at playhead"), bInsert, 0.5)]),

			label(T("Simplify (whole curve when nothing is selected): threshold")),
			row([box(threshold, 0.5), btn(T("Simplify"), bSimplify, 0.5)]),

			label(T("Copy selected points to: parameter  |  group")),
			row([combo(tgtParam, n, 0.5), combo(tgtGroup, groupNames.length ? groupNames : [T("(no groups)")], 0.5)]),
			label(T("Time offset (quarter notes)")),
			row([box(dq, 1.0)]),
			row([check(T("Convert values by the ranges of both parameters"), mapRange)]),
			row([check(T("Delete existing points in the target range first"), overwrite)]),
			row([btn(T("Copy"), bCopy, 1.0)]),

			label(T("Other vocal modes: select a point on the curve, then type its name as shown in SV")),
			row([box(extraNames, 0.5), btn(T("Add"), bAddNames, 0.25), btn(T("Remove"), bRemoveNames, 0.25)]),
			row([ro(savedInfo, 1.0, 40)])
		]
	};
}
