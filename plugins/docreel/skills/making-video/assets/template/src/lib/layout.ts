// 配置の検査（npm run check-layout）。画像を見る代わりに、各フレームの DOM の位置と大きさを測って崩れを見つける。
// 動画の中（src/lib/video.tsx の LayoutProbe）が measureLayout() の結果を console に書き、scripts/check-layout.ts が集める。
// 入力の props に layoutCheck: true があるときだけ測る（ふつうの書き出しでは何もしない）。
// node からも読むので "@/" の別名と JSX を使わない。
import { AREAS, type AreaName } from "./config.ts";

export const LAYOUT_LOG = "[layout]";
export const LAYOUT_PROP = "layoutCheck";

export type IssueKind =
  | "outside"
  | "clip"
  | "spill"
  | "overlap"
  | "line"
  | "edge"
  | "corner"
  | "small"
  | "font"
  | "placeholder"
  | "switch";

export const ISSUE_LABEL: Record<IssueKind, string> = {
  outside: "区画の外に出る",
  clip: "文字が切れる",
  spill: "文字が箱からはみ出す",
  overlap: "文字どうしが重なる",
  line: "線が文字にかかる",
  edge: "文字が箱の縁にかかる",
  corner: "枠の角に中の地が重なる",
  small: "文字が小さい（21px 未満）",
  font: "字体が読み込まれていない",
  placeholder: "仮のシーン（作成中）",
  switch: "画面の切り替えの途中で話し始める",
};

export type LayoutIssue = {
  kind: IssueKind;
  /** 問題の文字（ラベルなら、そのラベル全体） */
  text: string;
  /** 相手（重なる文字・箱・線、小さい文字の大きさ） */
  other?: string;
  /** 画面の位置 [x, y, 幅, 高さ]（px） */
  rect: readonly [number, number, number, number];
};
export type LayoutReport = {
  frame: number;
  issues: LayoutIssue[];
  /** 出ている文字と濃さ（visibleTexts）。話し始めの検査が、ステップの前後で比べる */
  texts?: Record<string, number>;
};

/** 区画の印。この要素の子孫は、その区画に収まるかを測る（SceneFrame が付ける。画面全体を使う型は "safe"） */
export const layoutArea = (area: AreaName) => ({ "data-layout-area": area });
/** 検査から外す印。意図して重ねる飾り（取り消し線など）に付ける。子孫も外れる */
export const LAYOUT_IGNORE = { "data-layout-ignore": "" } as const;
/** 仮のシーン（PlaceholderScene）の印 */
export const LAYOUT_PLACEHOLDER = { "data-layout-placeholder": "" } as const;
/** 動画の一番外の要素の印（位置の原点。書き出しのとき、Remotion はコンポジションを画面の外に置いて描く） */
export const LAYOUT_ROOT = { "data-layout-root": "" } as const;
/**
 * 寄る枠（Camera）の印。枠で切った部分は意図して隠したものとして測らない（枠の外の文字・箱・線は除き、
 * 枠にかかる文字は見えている部分だけを測る）。枠の中で寄った先の文字は、ふつうに測る
 */
export const LAYOUT_CAMERA = { "data-layout-camera": "" } as const;

/** text-sm（21px）より小さい文字を指摘する（拡大・縮小の途中を除くため少し緩める） */
const MIN_TEXT_PX = 20.5;
/** 位置の許し（px） */
const TOL = 2;
/** 区画の外に出たとみなす量（px）。区画の縁に載せたラベル（範囲の囲みの名前）など、目で見て気にならない量は許す */
const OUT_TOL = 12;
/** これより薄い要素は、重なりを測らない（薄くした要素・消えかけの要素） */
const VISIBLE = 0.5;
/** 日本語の字体。fonts.ts で読む字体が、書き出しのページで使えるかを確かめる */
const FONT_FAMILY = "Noto Sans JP";

type Box = { left: number; top: number; right: number; bottom: number };
type TextItem = {
  owner: Element;
  /** 同じ段落か（同じ段落の中の文節どうしは重なりを測らない） */
  block: Element;
  /** 行ごとの字面の範囲（行間を除き、文字の大きさの高さにそろえる） */
  rects: Box[];
  size: number;
  opacity: number;
  area: Box;
};

/** 画面の位置の原点と倍率（measureLayout の頭で決める） */
let origin = { x: 0, y: 0, scale: 1 };
const toBox = (r: DOMRect): Box => ({
  left: (r.left - origin.x) / origin.scale,
  top: (r.top - origin.y) / origin.scale,
  right: (r.right - origin.x) / origin.scale,
  bottom: (r.bottom - origin.y) / origin.scale,
});
/** a と b の重なる部分。重ならなければ null */
const intersect = (a: Box, b: Box): Box | null => {
  const r = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
  return r.right - r.left > 0.5 && r.bottom - r.top > 0.5 ? r : null;
};
const overlapOf = (a: Box, b: Box) => ({
  w: Math.min(a.right, b.right) - Math.max(a.left, b.left),
  h: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top),
});
const inside = (a: Box, b: Box, tol = TOL) =>
  a.left >= b.left - tol &&
  a.right <= b.right + tol &&
  a.top >= b.top - tol &&
  a.bottom <= b.bottom + tol;
const shrink = (b: Box, d: number): Box => ({
  left: b.left + d,
  top: b.top + d,
  right: b.right - d,
  bottom: b.bottom - d,
});
const unionOf = (bs: readonly Box[]): Box => ({
  left: Math.min(...bs.map((b) => b.left)),
  top: Math.min(...bs.map((b) => b.top)),
  right: Math.max(...bs.map((b) => b.right)),
  bottom: Math.max(...bs.map((b) => b.bottom)),
});
const rectOf = (b: Box) =>
  [
    Math.round(b.left),
    Math.round(b.top),
    Math.round(b.right - b.left),
    Math.round(b.bottom - b.top),
  ] as const;
const snippet = (s: string | null | undefined, n = 24) => {
  const t = (s ?? "").replace(/[\s⁠]+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

/** 色の不透明度（rgb・rgba・oklch(… / a) などの計算値） */
const alphaOf = (c: string) => {
  if (!c || c === "transparent" || c === "none") return 0;
  const slash = c.match(/\/\s*([\d.]+)(%?)\s*\)$/);
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
  const rgba = c.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/);
  return rgba ? Number(rgba[1]) : 1;
};

/**
 * 字体が使えるか。字体の名前を指定した文字の幅が、代わりの字体（monospace）と同じなら、読み込まれていない
 * （読み込みの import がバンドルで消えたときなど。読み込みに失敗したときは @remotion/google-fonts が書き出しを止める）
 */
let fontReady = false;
export const fontLoaded = (root: Element) => {
  if (fontReady) return true;
  const width = (font: string) => {
    const span = document.createElement("span");
    span.style.cssText = `position:absolute;white-space:nowrap;font:${font}`;
    span.textContent = "あいう漢字ABCabc012";
    root.appendChild(span);
    const w = span.getBoundingClientRect().width;
    span.remove();
    return w;
  };
  fontReady =
    width(`700 40px "${FONT_FAMILY}", monospace`) !==
    width("700 40px monospace");
  return fontReady;
};

/**
 * 画面に出ている文字の一覧（文字 → 濃さ。区画の中の、検査から外していない文字だけ）。
 * 話し始めの検査（scripts/check-layout.ts）が、前のステップの落ち着いた時点と、このステップの話し始め・落ち着いた時点を比べ、
 * 画面を切り替えるステップで、前の図が消えきる前や次の図が出る前に話し始めていないかを見る
 */
export const visibleTexts = (root: Element): Record<string, number> => {
  const out: Record<string, number> = {};
  const cache = new Map<Element, number>();
  const opacity = (el: Element | null): number => {
    if (!el || el === document.documentElement) return 1;
    const hit = cache.get(el);
    if (hit !== undefined) return hit;
    const s = getComputedStyle(el);
    const own =
      s.visibility === "hidden" || s.display === "none"
        ? 0
        : Number.parseFloat(s.opacity);
    const v = own * opacity(el.parentElement);
    cache.set(el, v);
    return v;
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const owner = n.parentElement;
    if (!owner || !n.textContent?.replace(/⁠/g, "").trim()) continue;
    if (owner.closest("[data-layout-ignore]")) continue;
    const area = owner
      .closest("[data-layout-area]")
      ?.getAttribute("data-layout-area");
    if (!area || !(area in AREAS)) continue;
    const o = opacity(owner);
    if (o < 0.05) continue;
    const t = snippet(owner.textContent);
    out[t] = Math.max(out[t] ?? 0, Math.round(o * 100) / 100);
  }
  return out;
};

/** 1 フレームぶんの配置を測る（ブラウザの中で、動画の一番外の要素 root の中だけを測る） */
export const measureLayout = (root: Element, width: number): LayoutIssue[] => {
  const o = root.getBoundingClientRect();
  origin = { x: o.left, y: o.top, scale: o.width / width || 1 };
  const issues: LayoutIssue[] = [];
  const seen = new Set<string>();
  const add = (i: LayoutIssue) => {
    const key = `${i.kind}|${i.text}|${i.other ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push(i);
  };

  const placeholder = root.querySelector("[data-layout-placeholder]");
  if (placeholder)
    add({
      kind: "placeholder",
      text: snippet(placeholder.textContent),
      rect: [0, 0, 0, 0],
    });
  if (!fontLoaded(root))
    add({ kind: "font", text: FONT_FAMILY, rect: [0, 0, 0, 0] });

  const styles = new Map<Element, CSSStyleDeclaration>();
  const style = (el: Element) => {
    let s = styles.get(el);
    if (!s) {
      s = getComputedStyle(el);
      styles.set(el, s);
    }
    return s;
  };
  const opacities = new Map<Element, number>();
  const opacity = (el: Element | null): number => {
    if (!el || el === document.documentElement) return 1;
    const hit = opacities.get(el);
    if (hit !== undefined) return hit;
    const s = style(el);
    const own =
      s.visibility === "hidden" || s.display === "none"
        ? 0
        : Number.parseFloat(s.opacity);
    const v = own * opacity(el.parentElement);
    opacities.set(el, v);
    return v;
  };
  const ignored = (el: Element) => el.closest("[data-layout-ignore]") !== null;
  /** はみ出しを隠す要素か */
  const clipsEl = (el: Element) => {
    const s = style(el);
    return s.overflowX !== "visible" || s.overflowY !== "visible";
  };
  /** 要素を囲む寄る枠（Camera）の範囲。寄っていない枠（切らない）や、枠の外の要素は null */
  const cameraOf = (el: Element): Box | null => {
    const c = el.closest("[data-layout-camera]");
    if (!c || !clipsEl(c)) return null;
    return toBox(c.getBoundingClientRect());
  };
  const areaOf = (el: Element): Box | null => {
    const name = el
      .closest("[data-layout-area]")
      ?.getAttribute("data-layout-area");
    return name && name in AREAS ? AREAS[name as AreaName] : null;
  };
  const blockOf = (el: Element): Element => {
    if (el instanceof SVGElement) return el.closest("text") ?? el;
    for (let e: Element | null = el; e; e = e.parentElement) {
      const d = style(e).display;
      if (d !== "inline" && d !== "contents") return e;
    }
    return el;
  };
  /** 画面の上での文字の大きさ（拡大・縮小を含む） */
  const fontPx = (el: Element) => {
    const size = Number.parseFloat(style(el).fontSize);
    if (el instanceof SVGGraphicsElement) {
      const m = el.getScreenCTM();
      return m ? size * Math.hypot(m.a, m.b) : size;
    }
    if (el instanceof HTMLElement && el.offsetHeight > 0)
      return size * (el.getBoundingClientRect().height / el.offsetHeight);
    return size;
  };
  /** 枠線か地の色がある要素（カード・箱・チップ・線として描いた細い要素） */
  const isBox = (el: Element) => {
    const s = style(el);
    if (alphaOf(s.backgroundColor) >= 0.1) return true;
    return ["top", "right", "bottom", "left"].some(
      (side) =>
        Number.parseFloat(s.getPropertyValue(`border-${side}-width`)) >= 1 &&
        s.getPropertyValue(`border-${side}-style`) !== "none" &&
        alphaOf(s.getPropertyValue(`border-${side}-color`)) >= 0.1,
    );
  };
  const svgPainted = (el: Element) => {
    const s = style(el);
    return alphaOf(s.stroke) >= 0.1 || alphaOf(s.fill) >= 0.1;
  };

  // 文字（テキストノードを、親の要素ごとにまとめる）
  const texts = new Map<Element, TextItem>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.replace(/⁠/g, "").trim()) continue;
    const owner = n.parentElement;
    if (!owner || ignored(owner)) continue;
    const area = areaOf(owner);
    if (!area) continue;
    const op = opacity(owner);
    if (op < 0.05) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    let raw = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0.5 && r.height > 0.5,
    );
    if (!raw.length && owner instanceof SVGGraphicsElement)
      raw = [owner.getBoundingClientRect()];
    if (!raw.length) continue;
    // 寄る枠の中では、枠で切れて見えない部分を除く（全部見えない文字は測らない）
    const cam = cameraOf(owner);
    let boxes = raw.map(toBox);
    if (cam) {
      boxes = boxes
        .map((b) => intersect(b, cam))
        .filter((b): b is Box => b !== null);
      if (!boxes.length) continue;
    }
    let item = texts.get(owner);
    if (!item) {
      item = {
        owner,
        block: blockOf(owner),
        rects: [],
        size: fontPx(owner),
        opacity: op,
        area,
      };
      texts.set(owner, item);
    }
    // 行の箱は字体の上下の余白を含むので、文字の大きさの高さ（字面）にそろえる
    for (const r of boxes) {
      const cy = (r.top + r.bottom) / 2;
      const h = Math.min(r.bottom - r.top, item.size);
      item.rects.push({
        left: r.left,
        right: r.right,
        top: cy - h / 2,
        bottom: cy + h / 2,
      });
    }
  }
  const label = (t: TextItem) => snippet(t.block.textContent);

  for (const t of texts.values()) {
    const u = unionOf(t.rects);
    if (t.rects.some((r) => !inside(r, t.area, OUT_TOL)))
      add({ kind: "outside", text: label(t), rect: rectOf(u) });
    if (t.size < MIN_TEXT_PX)
      add({
        kind: "small",
        text: label(t),
        other: `${t.size.toFixed(1)}px`,
        rect: rectOf(u),
      });
    // 祖先のうち、はみ出しを隠す要素（切れる）と、いちばん近い箱（はみ出す）を見る。
    // 位置を指定した要素（absolute）を越えた先の箱は見ない（範囲の囲みの縁に載せた名前など、意図して置いたもの）
    let placed = style(t.owner).position === "absolute";
    for (let a = t.owner.parentElement; a; a = a.parentElement) {
      if (a.hasAttribute("data-layout-area")) break;
      // 寄る枠で切るのは意図したもの（見えている部分だけを rects に残してある）
      if (a.hasAttribute("data-layout-camera")) break;
      const s = style(a);
      const clipX = s.overflowX !== "visible";
      const clipY = s.overflowY !== "visible";
      const b = toBox(a.getBoundingClientRect());
      if (clipX || clipY) {
        // 一部だけ見えて一部が隠れている文字（全部隠れているのは、出てくる前の動き）
        const cut = t.rects.some((r) => {
          const o = overlapOf(r, b);
          const shown = (!clipX || o.w > 1) && (!clipY || o.h > 1);
          const hidden =
            (clipX && (r.left < b.left - 1 || r.right > b.right + 1)) ||
            (clipY && (r.top < b.top - 1 || r.bottom > b.bottom + 1));
          return shown && hidden;
        });
        if (cut) {
          add({ kind: "clip", text: label(t), rect: rectOf(u) });
          break;
        }
      }
      if (!placed && isBox(a)) {
        if (t.rects.some((r) => !inside(r, b)))
          add({ kind: "spill", text: label(t), rect: rectOf(u) });
        break;
      }
      if (s.position === "absolute" || s.position === "fixed") placed = true;
    }
  }

  // 箱（枠か地のある要素と、SVG の面）と線（SVG の線・パス）
  const boxes: {
    el: Element;
    b: Box;
    thin: boolean;
    dashed: boolean;
    name: string;
  }[] = [];
  const lines: { el: Element; b: Box; pts: [number, number][] }[] = [];
  for (const el of Array.from(root.querySelectorAll("[data-layout-area] *"))) {
    if (ignored(el) || opacity(el) < VISIBLE) continue;
    const area = areaOf(el);
    if (!area) continue;
    const isLine =
      el instanceof SVGLineElement ||
      el instanceof SVGPathElement ||
      el instanceof SVGPolylineElement;
    if (isLine) {
      if (!svgPainted(el)) continue;
      const m = el.getScreenCTM();
      if (!m) continue;
      const len = el.getTotalLength();
      const n = Math.min(2000, Math.max(2, Math.ceil(len / 3)));
      const pts: [number, number][] = [];
      for (let k = 0; k <= n; k++) {
        const p = el.getPointAtLength((len * k) / n);
        const s = new DOMPoint(p.x, p.y).matrixTransform(m);
        pts.push([
          (s.x - origin.x) / origin.scale,
          (s.y - origin.y) / origin.scale,
        ]);
      }
      let b = toBox(el.getBoundingClientRect());
      const cam = cameraOf(el);
      if (cam) {
        // 寄る枠の外の点は見えない
        const shown = pts.filter(
          ([x, y]) =>
            x >= cam.left && x <= cam.right && y >= cam.top && y <= cam.bottom,
        );
        const cut = intersect(b, cam);
        if (!shown.length || !cut) continue;
        pts.splice(0, pts.length, ...shown);
        b = cut;
      }
      lines.push({ el, b, pts });
      if (
        pts.some(
          ([x, y]) =>
            x < area.left - OUT_TOL ||
            x > area.right + OUT_TOL ||
            y < area.top - OUT_TOL ||
            y > area.bottom + OUT_TOL,
        )
      )
        add({ kind: "outside", text: "線", rect: rectOf(b) });
      continue;
    }
    const painted =
      el instanceof SVGGeometryElement
        ? svgPainted(el)
        : !(el instanceof SVGElement) && isBox(el);
    if (!painted) continue;
    let b = toBox(el.getBoundingClientRect());
    const cam = cameraOf(el);
    if (cam) {
      // 寄る枠の外の部分は見えない
      const cut = intersect(b, cam);
      if (!cut) continue;
      b = cut;
    }
    const w = b.right - b.left;
    const h = b.bottom - b.top;
    if (w < 0.5 || h < 0.5) continue;
    const words = snippet(el.textContent, 12);
    const name = words ? `箱「${words}」` : "箱";
    const st = style(el);
    const dashed = ["top", "right", "bottom", "left"].some((side) =>
      ["dashed", "dotted"].includes(
        st.getPropertyValue(`border-${side}-style`),
      ),
    );
    boxes.push({ el, b, thin: Math.min(w, h) <= 8, dashed, name });
    if (!inside(b, area, OUT_TOL))
      add({ kind: "outside", text: name, rect: rectOf(b) });
  }

  // 角丸の枠の角に、中の要素の四角い地が重なる（見出しの行の地などが、枠の角の線を覆って欠けて見える）。
  // 中身を overflow で切る枠（角丸の内側で切れる）と、中の要素も同じだけ角を丸めたものは除く
  const radiusOf = (
    el: Element,
    v: string,
    h: string,
    w: number,
    ht: number,
  ) => {
    const raw = style(el).getPropertyValue(`border-${v}-${h}-radius`);
    const n = Number.parseFloat(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const r = raw.trim().endsWith("%") ? (n / 100) * Math.min(w, ht) : n;
    return Math.min(r, w / 2, ht / 2);
  };
  const sideShown = (el: Element, side: string) => {
    const s = style(el);
    return (
      Number.parseFloat(s.getPropertyValue(`border-${side}-width`)) >= 1 &&
      s.getPropertyValue(`border-${side}-style`) !== "none" &&
      alphaOf(s.getPropertyValue(`border-${side}-color`)) >= 0.1
    );
  };
  const CORNERS = [
    ["top", "left", 1, 1],
    ["top", "right", -1, 1],
    ["bottom", "left", 1, -1],
    ["bottom", "right", -1, -1],
  ] as const;
  for (const el of Array.from(root.querySelectorAll("[data-layout-area] *"))) {
    if (el instanceof SVGElement || ignored(el) || clipsEl(el)) continue;
    if (opacity(el) < VISIBLE || !areaOf(el)) continue;
    const b = toBox(el.getBoundingClientRect());
    const w = b.right - b.left;
    const ht = b.bottom - b.top;
    if (w < 4 || ht < 4) continue;
    // 寄る枠で一部でも切れている要素は、角が見えないことがある
    const cam = cameraOf(el);
    if (cam && !inside(b, cam, 0)) continue;
    const s = style(el);
    for (const [v, h, dx, dy] of CORNERS) {
      if (!sideShown(el, v) && !sideShown(el, h)) continue;
      const r = radiusOf(el, v, h, w, ht);
      const bw = (side: string) =>
        Number.parseFloat(s.getPropertyValue(`border-${side}-width`)) || 0;
      // 枠の内側の角の丸み。これが小さければ、四角い地が重なっても目立たない
      const inner = Math.min(r - bw(h), r - bw(v));
      if (inner < 2) continue;
      // 枠の内側の角（中の要素の地が四角いまま届くと、ここが枠の線に重なる）
      const px = (dx > 0 ? b.left : b.right) + dx * (bw(h) + 1);
      const py = (dy > 0 ? b.top : b.bottom) + dy * (bw(v) + 1);
      for (const d of Array.from(el.querySelectorAll("*"))) {
        if (d instanceof SVGElement || ignored(d) || opacity(d) < VISIBLE)
          continue;
        if (alphaOf(style(d).backgroundColor) < 0.1) continue;
        const db = toBox(d.getBoundingClientRect());
        if (!(px > db.left && px < db.right && py > db.top && py < db.bottom))
          continue;
        const dw = db.right - db.left;
        const dh = db.bottom - db.top;
        if (radiusOf(d, v, h, dw, dh) >= inner - 1) continue;
        // 間に、角丸で中身を切る要素があれば重ならない
        let cut = false;
        for (let a = d.parentElement; a && a !== el; a = a.parentElement) {
          const ab = toBox(a.getBoundingClientRect());
          if (
            clipsEl(a) &&
            radiusOf(a, v, h, ab.right - ab.left, ab.bottom - ab.top) >=
              inner - 1
          ) {
            cut = true;
            break;
          }
        }
        if (cut) continue;
        const words = snippet(el.textContent, 12);
        add({
          kind: "corner",
          text: words ? `箱「${words}」` : "箱",
          other: `${v === "top" ? "上" : "下"}${h === "left" ? "左" : "右"}の角`,
          rect: rectOf({
            left: dx > 0 ? b.left : b.right - r,
            top: dy > 0 ? b.top : b.bottom - r,
            right: dx > 0 ? b.left + r : b.right,
            bottom: dy > 0 ? b.top + r : b.bottom,
          }),
        });
        break;
      }
    }
  }

  /** 文字の下に不透明な地がある（ラベルの地が、後ろの線を隠している） */
  const backed = (t: TextItem) => {
    const u = unionOf(t.rects);
    for (let a: Element | null = t.owner; a; a = a.parentElement) {
      if (a.hasAttribute("data-layout-area")) return false;
      if (
        alphaOf(style(a).backgroundColor) >= 0.9 &&
        inside(u, toBox(a.getBoundingClientRect()), 1)
      )
        return true;
    }
    return false;
  };

  // 文字と、ほかの文字・箱・線の重なり（薄い要素は除く）
  const visible = [...texts.values()].filter((t) => t.opacity >= VISIBLE);
  for (const [i, a] of visible.entries()) {
    for (const b of visible.slice(i + 1)) {
      if (a.block === b.block) continue;
      const hit = a.rects.some((ra) =>
        b.rects.some((rb) => {
          const o = overlapOf(ra, rb);
          return o.w > TOL && o.h > 0.3 * Math.min(a.size, b.size);
        }),
      );
      if (hit)
        add({
          kind: "overlap",
          text: label(a),
          other: label(b),
          rect: rectOf(unionOf([...a.rects, ...b.rects])),
        });
    }
    for (const x of boxes) {
      if (x.el.contains(a.owner) || a.owner.contains(x.el)) continue;
      // 破線の囲み（範囲）の縁は、地のあるラベルが上に載ってよい（囲みの名前・囲みをまたぐ機器）
      if (x.dashed && backed(a)) continue;
      const hit = a.rects.find((r) => {
        const o = overlapOf(r, x.b);
        return o.w > TOL && o.h > TOL && !inside(r, x.b, 1);
      });
      if (hit)
        add({
          kind: x.thin ? "line" : "edge",
          text: label(a),
          other: x.thin ? "線" : x.name,
          rect: rectOf(hit),
        });
    }
    for (const l of lines) {
      if (a.block.contains(l.el)) continue;
      const hit = a.rects.find((r) => {
        const s = shrink(r, 2);
        const o = overlapOf(s, l.b);
        if (o.w < 0 || o.h < 0) return false;
        return l.pts.some(
          ([x, y]) => x > s.left && x < s.right && y > s.top && y < s.bottom,
        );
      });
      if (hit)
        add({ kind: "line", text: label(a), other: "線", rect: rectOf(hit) });
    }
  }
  return issues;
};
