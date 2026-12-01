# Changelog

## Point Editor 11 · Point Batch 8 · Curve Tools 7

### 中文

修复：
- 数值显示的是相对值：例如张力默认 0.2 时显示为 0。现在三个面板显示和输入的都是 SV 曲线上看到的数值。
- 唱法（Vocal Modes）曲线上的点无法识别和编辑。
- 参数菜单里出现大量"不适用"的唱法：脚本不再对未确认存在的唱法读写曲线。
- 移动点到已有点的位置时，那个点会被删掉。现在会拒绝移动。
- `1,5`、`0.3x` 等错误输入会被当成 1、0.3 执行。现在一律报错，不做任何修改。
- 拍数超出小节、小节为 0、位置早于音符组开头时，点会被悄悄挪走。现在会拒绝执行并说明原因。
- 批量量化或等间距时，点可能覆盖未选中的点。现在会拒绝执行。

改进：
- 唱法识别不出时，面板会出现输入框，输入一次唱法名即可。打错的名字不会保存。
- 曲线工具可以查看和删除已保存的唱法名。
- 数值超出范围被限制时会提示；复制时会报告替换和限制的数量。
- 支持全角数字输入。

### English

Fixed:
- Values were shown relative to the voice defaults (e.g. tension 0.2 shown as 0). All panels now show and take the values SV shows.
- Points on vocal mode curves could not be found or edited.
- Many "N/A" vocal modes appeared in the parameter menu. Curves are no longer read or written for vocal modes not known to exist.
- Moving a point onto another point deleted that point. It is now refused.
- Input such as `1,5` or `0.3x` was applied as 1 or 0.3. It is now an error and nothing changes.
- A beat past the bar, bar 0, or a position before the note group start silently moved the point. These are now refused with a reason.
- Quantize / space evenly could overwrite unselected points. They are now refused.

Improved:
- When a vocal mode is not recognised, the panel asks for its name once. A mistyped name is not saved.
- Curve Tools lists saved vocal mode names and can remove them.
- Values limited to the range are reported; copy reports replaced and limited points.
- Full-width digits are accepted.
