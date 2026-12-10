import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./local-path-switch.tsx", import.meta.url), "utf8");

test("the LOCAL panel keeps its existing OLD/NEW buttons and switch logic", () => {
  assert.match(source, /data-testid="local-path-switch"/);
  assert.match(source, /data-testid=\{`local-switch-\$\{key\}`\}/);
  assert.match(source, /handleSwitch/);
  assert.match(source, /const url = `\$\{PANEL_ORIGIN\}\/switch\?target=\$\{target\}`/);
  assert.match(source, /تم تأكيد تشغيل/);
});

test("the LOCAL panel is draggable from its title area only", () => {
  assert.match(source, /data-testid="local-path-switch-drag"/);
  assert.match(source, /onPointerDown=\{startDrag\}/);
  assert.match(source, /onPointerMove=\{moveDrag\}/);
  assert.match(source, /onPointerUp=\{endDrag\}/);
  assert.match(source, /onPointerCancel=\{endDrag\}/);
  assert.doesNotMatch(source, /onPointerDown=\{[^}]*\}\s+className="grid/);
  assert.match(source, /clampPanelPosition/);
});

test("the LOCAL panel can be hidden and re-shown without stopping the server", () => {
  assert.match(source, /data-testid="local-path-switch-hide"/);
  assert.match(source, /data-testid="local-path-switch-show"/);
  assert.match(source, /setHidden\(true\)/);
  assert.match(source, /setHidden\(false\)/);
  // Hiding only toggles UI state; the switch/status logic must be untouched.
  assert.doesNotMatch(source, /setHidden\([^)]*\)[\s\S]{0,80}fetchPanelStatus\(/);
});

test("position and visibility are persisted locally and clamped on resize", () => {
  assert.match(source, /const POSITION_STORAGE_KEY = "rwqan:local-switch:position"/);
  assert.match(source, /const HIDDEN_STORAGE_KEY = "rwqan:local-switch:hidden"/);
  assert.match(source, /window\.localStorage\.setItem\(POSITION_STORAGE_KEY/);
  assert.match(source, /window\.localStorage\.setItem\(HIDDEN_STORAGE_KEY/);
  assert.match(source, /window\.addEventListener\("resize", handleResize\)/);
});

test("the LOCAL panel shows the real path, branch and port of each design", () => {
  assert.match(source, /const target = panelState\?\.targets\?\.\[key\]/);
  assert.match(source, /target\.expectedBranch/);
  assert.match(source, /target\.dir/);
  assert.match(source, /target\.port/);
});
