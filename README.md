# SV2 Param Point Tools

Side panel scripts for **Synthesizer V Studio 2 Pro** that let you read and edit points on parameter curves (loudness, tension, breathiness, voicing, gender, pitch deviation, ...) with exact numbers.

[中文说明](#中文说明) · [English](#english)

---

## 中文说明

SV2 的参数曲线只能用鼠标拖动控制点，看不到点的精确位置和数值。这三个侧栏脚本用来做定量编辑。

### 脚本

| 文件 | 侧栏标题 | 用途 |
|---|---|---|
| `SV2_ParamPointEditor.js` | 参数点精确编辑 | 选中一个点，查看并输入它的数值、小节/拍、四分音符、秒；按钮跳到曲线上的前后点 |
| `SV2_ParamPointBatch.js` | 参数点批量调整 | 对同一条曲线上选中的多个点：统一数值、线性/余弦/缓入/缓出过渡、按比例缩放（可设中心）、量化到网格、首尾之间等间距；状态栏显示统计 |
| `SV2_ParamCurveTools.js` | 参数曲线工具 | 播放头处的曲线值与插点、曲线简化、把选中点复制到其他参数或编组 |

三个脚本互相独立，可以只装需要的。

支持所有普通参数曲线和唱法（Vocal Modes）曲线。脚本接口无法列出声库的唱法，所以唱法从当前轨道各音符组的声音设置里读取；如果 SV 在选中点时报告了曲线名，也会自动识别。SV 2.3 的声音设置往往不列出唱法，选区回调也只报告“选中了参数点”而不说是哪条曲线，所以：选中的点在未识别的唱法上时，精确编辑和批量调整会出现一个输入框，填入它在 SV 里显示的名字（如 Mellow）即可。名字只有在选中的点确实位于这条唱法曲线上时才会被接受，打错的名字不会保存，会留在框里等你改正。名字和它出现过的轨道存进工程，三个面板共用，每个工程每个唱法只需填一次；在“参数曲线工具”最下面也可以添加（同样要先选中该曲线上的点）、查看和删除。脚本只在确认存在该唱法的轨道上调用 getParameter（复制目标、播放头读数也一样），不会在工程里留下“不适用”的参数。面板里的数值都是 SV 曲线上显示的数值：参数曲线实际存的是相对于“声音设置”默认值的偏移量，脚本会自动加上这个默认值再显示，写入时再减回去。

### 输入检查

输错时不会改动任何东西，状态栏会说明原因：

- 数字必须是完整的数字：`1,5`、`0.3x` 会被拒绝（不会被当成 1 和 0.3）；全角数字可以直接输入。
- 小节必须是不小于 1 的整数，拍必须在该小节的拍数以内；位置不能早于音符组开头。
- 目标位置已有另一个点时拒绝移动；批量量化 / 等间距会落到未选中的点上时也拒绝执行。
- 数值超出参数范围时会限制到范围内，并提示限制后的数值；复制时会报告被替换的点和被限制的数值数量。

### 安装

1. 需要 Synthesizer V Studio 2 Pro **2.1.2 或更高版本**（侧栏脚本从这个版本开始支持）。
2. 把 `scripts/` 里的 `.js` 文件复制到 SV 的脚本文件夹：
   - Windows：`C:\Users\<用户名>\AppData\Roaming\Dreamtonics\Synthesizer V Studio 2\scripts`
   - macOS：`/Users/<用户名>/Library/Application Support/Dreamtonics/Synthesizer V Studio 2/scripts`
3. 在 SV 里重新扫描脚本，然后在侧栏中启用。

### 界面语言

跟随 SV 的界面语言：简体中文、繁體中文、日本語、English。其他语言显示英文。切换语言后如未生效，请重启 SV。

### 已知限制

这些是 SV 脚本 API 的限制，脚本无法绕过：

- **不能在鼠标悬停时显示坐标**：API 没有鼠标事件。
- **拖动过程中不能实时显示数值**：SV 在松开鼠标前不提供选区和曲线的新数据，所以松开后才更新。
- **插值方式（线性/余弦/样条）是整条参数曲线统一设置的**，脚本无法修改，也不能对某一段单独设置。需要局部直线时，可以用“批量调整 → 过渡 → 按密度生成”加密中间点来近似。
- **撤销（Ctrl+Z）未经验证**：批量操作前建议先保存工程。
- 输入框只在点按钮时执行：SV 在按回车和点到别处时对脚本发出的是同一个通知，无法区分，为避免误执行，没有做“回车执行”。
- 唱法的“音高 / 音色 / 发音”三项设置不相同时，没有单一的默认值，面板显示的是曲线存储的相对值，并会注明。
- 脚本在 SV 中运行时的效果只在自带的模拟环境里测试过，真实环境请以实际使用为准。

### 许可证

[GNU GPL v3.0](LICENSE)。你可以自由使用、修改和分发；分发修改后的版本时，必须同样以 GPL-3.0 开源。

---

## English

In SV2 you can only drag parameter control points with the mouse; their exact position and value are not shown. These three side panels make quantitative editing possible.

### Scripts

| File | Panel title | Purpose |
|---|---|---|
| `SV2_ParamPointEditor.js` | Param Point Editor | Select one point to read and type its value, bar/beat, quarter notes and seconds; step to the previous/next point on the curve |
| `SV2_ParamPointBatch.js` | Param Point Batch | For several selected points on one curve: set one value, linear/cosine/ease transitions, scale around a center, quantize to a grid, space evenly; statistics in the status box |
| `SV2_ParamCurveTools.js` | Param Curve Tools | Curve value at the playhead and insert a point there, simplify a curve, copy selected points to another parameter or note group |

The scripts are independent; install only the ones you need.

All ordinary parameter curves and vocal mode curves are supported. The scripting API cannot list a voice's vocal modes, so they are read from the voice settings of the note groups on the current track, and from the selection callback if SV reports the curve name there. In SV 2.3 the voice settings often list no vocal modes and the selection callback only reports that parameter points were selected, not on which curve. So when selected points are on an unrecognised vocal mode, Point Editor and Point Batch show a box to type its name as shown in SV (e.g. Mellow). A name is accepted only if the selected points really are on that curve; a mistyped name is not saved and stays in the box to be corrected. The name and the tracks it was seen on are stored in the project and shared by all panels, once per vocal mode per project; the bottom of Curve Tools can also add (with a point on that curve selected), list and remove names. getParameter is only called for a vocal mode on a track where it is known to exist (copy targets and the playhead readout included), so no "N/A" parameters are added to the project. Values in the panels are the values SV shows on the curve: a curve stores offsets from the default in the voice settings, so the scripts add that default when reading and subtract it when writing.

### Input checks

Wrong input changes nothing, and the status line says why:

- Numbers must be complete: `1,5` or `0.3x` are rejected (not read as 1 and 0.3); full-width digits are accepted.
- The bar must be a whole number from 1, the beat must lie within that bar, and a position cannot be before the start of the note group.
- Moving a point onto another point is refused; so are quantize / space evenly when a point would land on an unselected point.
- A value outside the parameter's range is limited to it, and the message gives the value used; copy reports replaced points and limited values.

### Install

1. Requires Synthesizer V Studio 2 Pro **2.1.2 or later** (side panel scripts were added in that version).
2. Copy the `.js` files from `scripts/` into the SV scripts folder:
   - Windows: `C:\Users\<user>\AppData\Roaming\Dreamtonics\Synthesizer V Studio 2\scripts`
   - macOS: `/Users/<user>/Library/Application Support/Dreamtonics/Synthesizer V Studio 2/scripts`
3. Rescan scripts in SV and enable the panels in the side bar.

### Languages

The UI follows the SV interface language: Simplified Chinese, Traditional Chinese, Japanese and English. Any other language shows English. Restart SV if a language change does not take effect.

### Known limitations

These come from the SV scripting API and cannot be worked around by a script:

- **No coordinates on mouse hover**: the API has no mouse events.
- **No live value while dragging**: SV does not expose the new selection or curve data until the mouse is released.
- **Interpolation (linear/cosine/spline) is set per parameter curve**, cannot be changed by scripts, and cannot differ per segment. For a local straight line, use Batch → Transition → Generate by density to approximate it with dense points.
- **Undo (Ctrl+Z) has not been verified**: save your project before batch edits.
- Text boxes act only when a button is pressed: SV sends scripts the same notification for Enter and for clicking elsewhere, so "Enter to apply" was left out to avoid unintended edits.
- When a vocal mode's pitch / timbre / pronunciation settings differ there is no single default; the panel then shows the stored offset and says so.
- Behaviour has been tested in the bundled mock only; please verify in your own SV setup.

### License

[GNU GPL v3.0](LICENSE). You may use, modify and distribute it freely; modified versions you distribute must also be released under GPL-3.0.

---

## Development

`scripts/` is generated; edit `src/` instead.

```
src/common.js              shared helpers, inserted into every panel at //@@COMMON@@
src/ParamPointEditor.js    one source file per panel
src/ParamPointBatch.js
src/ParamCurveTools.js
src/i18n/<lang>.json       English text -> translation (zh-cn, zh-tw, ja-jp)
tools/build.py             builds scripts/ and checks the sources
tests/mock_sv.js           mock of the SV scripting API for Node.js
tests/run_tests.js         tests against the built scripts
```

Build and test (Python 3 and Node.js, no dependencies):

```
python3 tools/build.py
node tests/run_tests.js
```

`tools/build.py` fails when:

- a `T("...")` string, parameter name or unit has no translation in one of the languages;
- the `%1`, `%2` ... placeholders differ between English and a translation;
- `getClientInfo()` contains non-ASCII text (SV refuses to load a side panel whose name is not ASCII);
- `SV.T`, `T(` or `SV.refreshSidePanel` runs at the top level of a script. While a script is loading SV has not read `getTranslations` yet, so the panel title would be cached in English.

To add a UI string: wrap the English text in `T("...")` in `src/`, add the same English key to every file in `src/i18n/`, then build. Use `%1`, `%2` for numbers so each language can order them freely.
