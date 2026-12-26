import { cn } from "@kit/lib/cn";
import {
  CalendarDays,
  Coffee,
  Crosshair,
  Landmark,
  Laptop,
  Layers,
  Minus,
  Plus,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { placeKindLabel, type PlaceKind } from "../domain";
import { Monogram } from "../design/brand";
import { Basemap } from "./basemap";
import {
  hasMapbox,
  MapboxBasemap,
  mapboxProjector,
  type MapboxMap,
} from "./mapbox";
import {
  pan as panCamera,
  projector,
  reducedMotion,
  toWorld,
  fromWorld,
  worldSize,
  zoomAbout,
  type Camera,
  type LngLat,
  type Point,
  type Projector,
  type Size,
} from "./projection";
import { plural } from "../app/chrome";
import { HOME, ZOOM_LIMITS } from "./spokane";

/**
 * The map, and everything that sits on it.
 *
 * The centrepiece of the redesign is one idea: **the map and the list are the
 * same query**. Hovering a row lights its pin and hovering a pin lights its
 * row; filtering removes from both at once; panning offers to re-run the
 * search over what is now on screen. In the original comps the two were
 * unrelated — eleven results in the list, two pins on the map, and no way to
 * get from one to the other.
 *
 * Everything above the basemap is DOM rather than canvas. A marker carrying a
 * count is a button with text in it: it inherits the type ramp, it is
 * reachable by Tab, and a screen reader gets "Latah Systems, 3 open roles"
 * rather than nothing at all. At this scale — a few dozen pins — the cost of
 * that is zero and the alternative is a canvas that nobody can use without a
 * mouse.
 *
 * **The camera has two speeds, and that split is the performance model.**
 * While a gesture is live — a drag, a wheel, an arrow key, one of Mapbox's own
 * eases — the camera belongs to this component: it changes a local state per
 * animation frame and re-renders the map alone. Only when the gesture ends is
 * the camera *committed* upward through `onCamera`, so the rest of the app —
 * the list, the strip, the detail column — re-renders once per gesture rather
 * than once per frame. The first build committed every frame, and dragging the
 * map meant reconciling the entire screen at 60Hz; that was the clunk.
 */

export type Pin = {
  id: string;
  at: LngLat;
  label: string;
  /** The company's self-hosted logo, or null for its monogram. */
  logo?: string | null | undefined;
  /** The monogram's hue, used when there is no logo. */
  hue: number;
  /** What the mark counts on this tab. */
  count?: number;
  /**
   * The singular noun `count` is in — "open role" on Companies and Jobs,
   * "person" on People. A mark that reads "3" has to be able to say what
   * three of, and the answer changes with the tab.
   */
  unit: string;
  /**
   * Ember rather than grey. It means one thing — this company is hiring — so
   * it is false on the People tab, where the count is people and an orange
   * mark would be claiming something the number does not say.
   */
  hiring: boolean;
  /** A company that is no longer trading — drawn desaturated, on History. */
  ghost?: boolean;
  /**
   * The singular noun for the mark itself, for a cluster's spoken name ("5
   * organisations here"). Defaults to the count's unit when a mark carries no
   * count (Community, History), and to "company" when it does.
   */
  kind?: string;
  /**
   * What kind of place this is, on Community. Drawn as an icon on the mark's
   * corner, so the kind stays readable when the mark is the place's own logo.
   */
  place?: PlaceKind;
};

const kindOf = (pin: Pin) =>
  pin.kind ?? (pin.count == null ? pin.unit : "company");

/* The icon is the encoding, not the hue: four hues at marker size are not
   reliably told apart by everyone, a cup and a laptop are. */
const PLACE_ICON = {
  coffee: Coffee,
  coworking: Laptop,
  meetup: CalendarDays,
  organization: Landmark,
} satisfies Record<PlaceKind, unknown>;

/* A marker's position. The half-size offset is part of the button's own
   transform, not an inner element's, so the button box (and with it the focus
   ring) sits on the pin rather than below and to the right of it. */
const markTransform = (x: number, y: number) =>
  `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;

/* How far the map may drift under a live Mapbox move before the marks are
   re-clustered. Less than the 80px cull margin in `cluster`, so a pin coming
   in from off screen is rendered before it reaches the edge. */
const RECLUSTER_PX = 64;

/** Room the panels take out of the map, so `fit` never centres under one. */
export type Padding = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

type Cluster = {
  key: string;
  at: Point;
  pins: Pin[];
};

/** A rendered mark, as the live-move writer needs it. */
type Placed = { key: string; pins: Pin[]; offset: Point };

/* Two pins closer than this on screen are one mark. Less than a marker's own
   width, on purpose: neighbouring logos may overlap by a third and both still
   read, and a logo you can half-see says more than a "7" does. Only pins that
   would sit almost on top of each other become a number. */
const CLUSTER_PX = 22;

function clusterPins(
  pins: Pin[],
  p: Projector,
  size: Size,
  zoom: number,
): Cluster[] {
  /* Past this zoom every pin stands alone — the point of zooming in is to
     stop clustering. */
  const clustering = zoom < 12.5;
  const buckets = new Map<string, Cluster>();

  for (const pin of pins) {
    const at = p.project(pin.at);
    /* Off-screen pins still cost a projection but not a DOM node. The margin
       keeps a marker that is half out of frame from popping. */
    if (
      at.x < -80 ||
      at.y < -80 ||
      at.x > size.width + 80 ||
      at.y > size.height + 80
    )
      continue;

    /* Bucketed in world pixels at a whole zoom level, not screen pixels.
       Screen buckets slide under the pins as the map pans, so groups split
       and merge mid-drag and their markers are torn down and rebuilt — the
       flicker. World buckets only change when the zoom crosses a whole level. */
    const key = clustering ? bucketOf(pin.at, zoom) : pin.id;
    const found = buckets.get(key);
    if (found) {
      found.pins.push(pin);
      /* The cluster sits at the mean of its members, so it moves smoothly as
         the map pans rather than snapping to whichever pin arrived first. */
      const n = found.pins.length;
      found.at = {
        x: found.at.x + (at.x - found.at.x) / n,
        y: found.at.y + (at.y - found.at.y) / n,
      };
    } else {
      buckets.set(key, { key, at, pins: [pin] });
    }
  }

  const out = [...buckets.values()];
  if (!clustering) fan(out);

  /* A marker's identity is who is in it, not where it is. A lone pin keeps
     its company's id and a cluster the ids of its members, so React keeps
     the same node — and its loaded logo — for as long as that is true. */
  for (const c of out)
    c.key =
      c.pins.length === 1
        ? c.pins[0].id
        : `cluster:${c.pins
            .map((pin) => pin.id)
            .sort()
            .join("|")}`;

  /* Southernmost last, so a marker lower on the screen overlaps the one above
     it — the same depth cue a physical map gets for free. */
  return out.sort((a, b) => a.at.y - b.at.y);
}

/** The world-pixel cell a point falls in at the current whole zoom level. */
function bucketOf(at: LngLat, zoom: number) {
  const scale = 256 * Math.pow(2, Math.floor(zoom));
  const x = ((at.lng + 180) / 360) * scale;
  const s = Math.sin((at.lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
  return `${Math.floor(x / CLUSTER_PX)}:${Math.floor(y / CLUSTER_PX)}`;
}

/**
 * Spread marks that share one exact spot into a ring around it.
 *
 * A company that publishes only its city sits on the city's centroid, and
 * several do — so past the clustering zoom they would stack into what looks
 * like one pin, with no zoom level that separates them. The ring is a display
 * offset around the true point, never a coordinate: the detail column still
 * says "Spokane, WA" rather than inventing a street.
 */
function fan(marks: Cluster[]) {
  const spots = new Map<string, Cluster[]>();
  for (const m of marks) {
    const key = `${Math.round(m.at.x)}:${Math.round(m.at.y)}`;
    const list = spots.get(key);
    if (list) list.push(m);
    else spots.set(key, [m]);
  }
  for (const group of spots.values()) {
    if (group.length < 2) continue;
    const radius = 18 + group.length * 4;
    group.forEach((m, i) => {
      const angle = (i / group.length) * Math.PI * 2 - Math.PI / 2;
      m.at = {
        x: m.at.x + Math.cos(angle) * radius,
        y: m.at.y + Math.sin(angle) * radius,
      };
    });
  }
}

/* How far past the visible box the fallback basemap is drawn. A pan inside
   this margin is a CSS transform of a picture already painted; only a pan
   past it, or any change of zoom, redraws the streets. */
const OVERSCAN = 360;

const sameCamera = (a: Camera, b: Camera, eps = 1e-9) =>
  Math.abs(a.center.lng - b.center.lng) < eps &&
  Math.abs(a.center.lat - b.center.lat) < eps &&
  Math.abs(a.zoom - b.zoom) < eps * 1000;

/* The ease Mapbox uses for its own camera, so the fallback basemap moves with
   the same hand. */
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const FLY_MS = 420;

export function MapView({
  pins,
  camera,
  onCamera,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  padding,
  theme,
  /** Set when the viewport filter is armed, so the map can offer to re-run it. */
  onSearchArea,
  areaSearched,
  topInset = 0,
  compact = false,
  onSize,
  className,
}: {
  pins: Pin[];
  camera: Camera;
  onCamera: (camera: Camera) => void;
  selectedId: string | null;
  hoveredId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  padding: Padding;
  theme: "light" | "dark";
  onSearchArea?: (() => void) | undefined;
  areaSearched?: boolean;
  /**
   * Pixels already occupied at the top-centre of the map by something the app
   * floats there — the ecosystem strip. "Search this area" takes the same slot
   * and would otherwise land on top of it.
   */
  topInset?: number;
  /** A phone: pinch zooms, so no zoom buttons and no scale bar. */
  compact?: boolean;
  /** The map's measured box, so the app can fit a camera against the truth. */
  onSize?: (size: Size) => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [mapbox, setMapbox] = useState<MapboxMap | null>(null);
  /* Mapbox moves its canvas every frame of a pan, a zoom or an `easeTo`, and
     it does all of that outside React. The markers are DOM on top of that
     canvas, so they have to be re-projected on the same frames or they hang
     behind the basemap and snap into place at the end of the move. Within a
     move they are re-projected by direct DOM writes (see the Mapbox effect
     below); this counter is the re-cluster, bumped a few times per move at
     most, and it re-renders this component alone, never the app above it. */
  const [frame, setFrame] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [moved, setMoved] = useState(false);

  /* The gesture-speed camera for the fallback basemap. `liveRef` is the truth
     between renders (pointer events arrive faster than React paints);  the
     state is what the basemap and markers draw. While Mapbox is mounted both
     are idle — Mapbox owns the live camera and `frame` reads it. */
  const liveRef = useRef<Camera>(camera);
  const [live, setLive] = useState<Camera>(camera);
  /* The camera this component last sent up or received — the echo detector.
     A prop change that matches it is our own commit coming back and must not
     start a tween; one that differs is the app moving the map (a selection,
     Home) and is animated. */
  const committed = useRef<Camera>(camera);

  const setLiveCamera = useCallback((next: Camera) => {
    liveRef.current = next;
    setLive(next);
  }, []);

  /* ---- tween ------------------------------------------------------------
     The fallback basemap's answer to Mapbox's `easeTo`: app-driven camera
     changes glide rather than teleport. Interpolated in world coordinates so
     a pan during a zoom tracks straight. */
  const tween = useRef<number | null>(null);

  const stopTween = useCallback(() => {
    if (tween.current !== null) cancelAnimationFrame(tween.current);
    tween.current = null;
  }, []);

  const tweenTo = useCallback(
    (to: Camera) => {
      stopTween();
      const from = liveRef.current;
      if (sameCamera(from, to)) return;
      /* Reduced motion lands the camera in one frame instead of flying it. */
      if (reducedMotion()) {
        liveRef.current = to;
        setLive(to);
        return;
      }
      const a = toWorld(from.center);
      const b = toWorld(to.center);
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / FLY_MS);
        const k = easeOutCubic(t);
        const next: Camera = {
          center: fromWorld({
            x: a.x + (b.x - a.x) * k,
            y: a.y + (b.y - a.y) * k,
          }),
          zoom: from.zoom + (to.zoom - from.zoom) * k,
        };
        liveRef.current = next;
        setLive(next);
        tween.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      tween.current = requestAnimationFrame(step);
    },
    [stopTween],
  );

  /* An app-driven change arrives as a new `camera` prop. Our own commits come
     back the same way, so only a camera we did not just send starts a tween. */
  useEffect(() => {
    if (sameCamera(camera, committed.current)) return;
    committed.current = camera;
    if (mapbox) return; // Mapbox eases itself from the prop, in MapboxBasemap.
    tweenTo(camera);
  }, [camera, mapbox, tweenTo]);

  /* Commit: the gesture is over, tell the app where the map is. One render of
     the whole screen per gesture, here and nowhere else. */
  const commit = useCallback(() => {
    const now = liveRef.current;
    if (sameCamera(now, committed.current)) return;
    committed.current = now;
    onCamera(now);
  }, [onCamera]);

  /* Wheel and keyboard are gestures without an end event; they commit when
     the input goes quiet for a beat. */
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitSoon = useCallback(() => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(commit, 180);
  }, [commit]);
  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
    },
    [],
  );

  /* The app moving the camera on purpose: zoom buttons, Home, a cluster.
     Commit immediately — it is one event, not a stream — and glide there. */
  const flyTo = useCallback(
    (next: Camera) => {
      committed.current = next;
      onCamera(next);
      if (!mapbox) tweenTo(next);
    },
    [mapbox, onCamera, tweenTo],
  );

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const box = entry.contentRect;
      const next = { width: box.width, height: box.height };
      setSize(next);
      onSize?.(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
    /* `onSize` is a setter the app never re-creates; re-observing on every
       render would tear the observer down mid-resize. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* One projector, whichever basemap is under it. Mapbox's own is used the
     moment it is available, because its camera is authoritative once it has
     the wheel — matching it from the outside with our own Mercator would drift
     by a pixel or two at high zoom and the pins would sit slightly wrong. */
  /* While Mapbox moves, the marks follow it by direct DOM writes rather than
     by re-rendering: a React render per frame re-ran the clustering and
     reconciled every marker at 60Hz. `frame` — the re-cluster — is bumped
     only when the move ends, when the zoom crosses a whole level or moves a
     quarter of one, or when the map has drifted far enough that pins at the
     edge are due to appear. */
  const markEls = useRef(new Map<string, HTMLElement>());
  const placedRef = useRef<Placed[]>([]);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  useEffect(() => {
    if (!mapbox) return;
    let anchor = mapbox.getCenter();
    let zoomed = mapbox.getZoom();
    const recluster = () => {
      anchor = mapbox.getCenter();
      zoomed = mapbox.getZoom();
      setFrame((n) => n + 1);
    };
    const follow = () => {
      const z = mapbox.getZoom();
      const drift = mapbox.project([anchor.lng, anchor.lat]);
      const box = sizeRef.current;
      if (
        Math.floor(z) !== Math.floor(zoomed) ||
        Math.abs(z - zoomed) > 0.25 ||
        Math.hypot(drift.x - box.width / 2, drift.y - box.height / 2) >
          RECLUSTER_PX
      ) {
        recluster();
        return;
      }
      for (const mark of placedRef.current) {
        const el = markEls.current.get(mark.key);
        if (!el) continue;
        let x = 0;
        let y = 0;
        for (const pin of mark.pins) {
          const at = mapbox.project([pin.at.lng, pin.at.lat]);
          x += at.x;
          y += at.y;
        }
        const n = mark.pins.length;
        el.style.transform = markTransform(
          x / n + mark.offset.x,
          y / n + mark.offset.y,
        );
      }
    };
    mapbox.on("move", follow);
    mapbox.on("moveend", recluster);
    mapbox.on("resize", recluster);
    recluster();
    /* Mapbox has no `off` in the surface this app types, and the map is torn
       down with the component, so the listeners go with it. */
  }, [mapbox]);

  const project: Projector = useMemo(
    () => (mapbox ? mapboxProjector(mapbox) : projector(live, size)),
    /* `frame` is the dependency that matters while Mapbox owns the camera: it
       is what re-reads the live transform. `live` and `size` drive the
       fallback basemap's own projector. */
    // oxlint-disable-next-line react/memo-dependencies, react-hooks/exhaustive-deps
    [mapbox, live, size, frame],
  );

  const clusters = useMemo(
    () =>
      size.width
        ? clusterPins(
            pins,
            project,
            size,
            mapbox ? mapbox.getZoom() : live.zoom,
          )
        : [],
    [pins, project, size, live.zoom, mapbox],
  );

  /* Each mark's display offset from the mean of its members (the fan ring),
     so the live-move writes above can place it without re-clustering. */
  useLayoutEffect(() => {
    placedRef.current = clusters.map((c) => {
      let x = 0;
      let y = 0;
      for (const pin of c.pins) {
        const at = project.project(pin.at);
        x += at.x;
        y += at.y;
      }
      const n = c.pins.length;
      return {
        key: c.key,
        pins: c.pins,
        offset: { x: c.at.x - x / n, y: c.at.y - y / n },
      };
    });
  }, [clusters, project]);

  /* Stable handlers for the memoised marks. Hovering a row re-renders this
     component, but only the one or two marks whose `hovered` flipped. */
  const handlers = useRef({ onSelect, onHover });
  handlers.current = { onSelect, onHover };
  const select = useCallback((id: string) => handlers.current.onSelect(id), []);
  const hover = useCallback(
    (id: string | null) => handlers.current.onHover(id),
    [],
  );
  const register = useCallback((key: string, el: HTMLElement | null) => {
    if (el) markEls.current.set(key, el);
    else markEls.current.delete(key);
  }, []);

  /* ---- pointer ----------------------------------------------------------
     Deltas accumulate in a ref and land once per animation frame. Pointer
     events outrun the display — folding three of them into one pan keeps the
     drag glued to the cursor instead of three renders behind it. */

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pending = useRef({ dx: 0, dy: 0, raf: 0 });

  const flushPan = useCallback(() => {
    pending.current.raf = 0;
    const { dx, dy } = pending.current;
    if (!dx && !dy) return;
    pending.current.dx = 0;
    pending.current.dy = 0;
    setLiveCamera(panCamera(liveRef.current, dx, dy));
  }, [setLiveCamera]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (mapbox) return; // Mapbox handles its own input.
    if (e.button !== 0) return;
    stopTween();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    setMoved(true);
    d.x = e.clientX;
    d.y = e.clientY;
    pending.current.dx += dx;
    pending.current.dy += dy;
    if (!pending.current.raf)
      pending.current.raf = requestAnimationFrame(flushPan);
  };

  const endDrag = () => {
    if (!drag.current) return;
    const wasDrag = drag.current.moved;
    drag.current = null;
    setDragging(false);
    if (wasDrag) {
      flushPan();
      commit();
    }
  };

  /* The panes go solid while the map is dragged (theme.css `[data-moving]`),
     so frosting is not recomputed under them on every frame. */
  useEffect(() => {
    if (!dragging) return undefined;
    const root = host.current?.closest("[data-proto]");
    root?.setAttribute("data-moving", "");
    return () => root?.removeAttribute("data-moving");
  }, [dragging]);

  useEffect(() => {
    const el = host.current;
    if (!el || mapbox) return undefined;

    /* Registered natively rather than through React, because a passive wheel
       listener cannot preventDefault and the page would scroll under the map
       while it zoomed. Registered once — it reads the live camera from a ref,
       so it does not need re-attaching per move the way it would if it closed
       over state. */
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopTween();
      const box = el.getBoundingClientRect();
      const at = { x: e.clientX - box.left, y: e.clientY - box.top };
      /* Trackpads report pixels and mice report lines; normalising here keeps
         a two-finger swipe from crossing four zoom levels. */
      const step = (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * -0.0022;
      setMoved(true);
      setLiveCamera(
        zoomAbout(
          liveRef.current,
          Math.max(-0.6, Math.min(0.6, step)),
          at,
          { width: box.width, height: box.height },
          ZOOM_LIMITS,
        ),
      );
      commitSoon();
    };

    /* Double-click zooms about the cursor — the gesture every map teaches.
       Markers are buttons above this layer; a double-click on one is a click
       on a company, not a zoom. */
    const onDblClick = (e: MouseEvent) => {
      if ((e.target as Element).closest("button")) return;
      const box = el.getBoundingClientRect();
      const at = { x: e.clientX - box.left, y: e.clientY - box.top };
      setMoved(true);
      flyToRef.current(
        zoomAbout(
          liveRef.current,
          1,
          at,
          { width: box.width, height: box.height },
          ZOOM_LIMITS,
        ),
      );
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("dblclick", onDblClick);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("dblclick", onDblClick);
    };
  }, [mapbox, commitSoon, setLiveCamera, stopTween]);

  /* `flyTo` changes identity with `onCamera`; the listeners above live on a
     ref so they register once. */
  const flyToRef = useRef(flyTo);
  // Latest-callback ref, written during render on purpose.
  // oxlint-disable-next-line react/immutability
  flyToRef.current = flyTo;

  const nudgeZoom = (delta: number) => {
    const base = mapbox
      ? { center: mapbox.getCenter(), zoom: mapbox.getZoom() }
      : liveRef.current;
    setMoved(true);
    flyTo(
      zoomAbout(
        base,
        delta,
        { x: size.width / 2, y: size.height / 2 },
        size,
        ZOOM_LIMITS,
      ),
    );
  };

  const home = () => {
    setMoved(false);
    flyTo(HOME);
  };

  /* Keyboard: the map is focusable and pans with the arrows, which is the only
     way anybody not using a mouse gets to a pin that is currently off screen. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 240 : 80;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      setMoved(true);
      if (mapbox) {
        /* Mapbox commits through its own `moveend`, like any other move. */
        mapbox.panBy([dx, dy], { duration: 0 });
        return;
      }
      stopTween();
      setLiveCamera(panCamera(liveRef.current, -dx, -dy));
      commitSoon();
      return;
    }
    if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      nudgeZoom(0.6);
    }
    if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      nudgeZoom(-0.6);
    }
  };

  /* ---- basemap, drawn once per zoom ----------------------------------- */
  const anchorRef = useRef<Camera>(live);
  let shift = { x: 0, y: 0 };
  if (!mapbox) {
    const a = anchorRef.current;
    const scale = worldSize(live.zoom);
    const wa = toWorld(a.center);
    const wl = toWorld(live.center);
    shift = { x: (wa.x - wl.x) * scale, y: (wa.y - wl.y) * scale };
    if (
      a.zoom !== live.zoom ||
      Math.abs(shift.x) > OVERSCAN * 0.8 ||
      Math.abs(shift.y) > OVERSCAN * 0.8
    ) {
      anchorRef.current = live;
      shift = { x: 0, y: 0 };
    }
  }
  const anchor = anchorRef.current;
  const basemap = useMemo(
    () =>
      size.width > 0 ? (
        <Basemap
          camera={anchor}
          size={{
            width: size.width + OVERSCAN * 2,
            height: size.height + OVERSCAN * 2,
          }}
        />
      ) : null,
    [anchor, size],
  );

  const zoomNow = mapbox ? mapbox.getZoom() : live.zoom;
  const scale = useMemo(() => scaleBar(project.metersPerPixel()), [project]);

  /* A cluster zooms in on click. Read through a ref so the memoised cluster
     marks keep one stable handler. */
  const zoomInto = useRef((_c: Cluster) => {});
  zoomInto.current = (c: Cluster) =>
    flyTo(
      zoomAbout(
        mapbox
          ? { center: mapbox.getCenter(), zoom: mapbox.getZoom() }
          : liveRef.current,
        1.4,
        c.at,
        size,
        ZOOM_LIMITS,
      ),
    );
  const zoomCluster = useCallback((c: Cluster) => zoomInto.current(c), []);

  /* Roving tabindex: the marks are one Tab stop, and arrow keys move between
     them. The stop is the last mark focused, else the selected one, else the
     northernmost. Without this a keyboard user crossed every pin in turn. */
  const [roving, setRoving] = useState<string | null>(null);
  const tabKey =
    (roving && clusters.some((c) => c.key === roving) ? roving : null) ??
    clusters.find((c) => c.pins.some((pin) => pin.id === selectedId))?.key ??
    clusters[0]?.key;

  const onMarkKeys = (e: React.KeyboardEvent) => {
    const dirs: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const dir = dirs[e.key];
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-mark]");
    if (!dir || !from) return;
    /* Arrows on a mark move between marks; they do not pan the map. */
    e.preventDefault();
    e.stopPropagation();
    const centre = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const here = centre(from);
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of markEls.current.values()) {
      if (el === from) continue;
      const at = centre(el);
      const dx = at.x - here.x;
      const dy = at.y - here.y;
      const along = dx * dir[0] + dy * dir[1];
      if (along <= 0) continue;
      /* Nearest in the arrow's direction, with sideways distance costing
         double so Down picks the pin below rather than one off to the side. */
      const score = along + 2 * Math.abs(dx * dir[1] - dy * dir[0]);
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    best?.focus();
  };

  /* What the marks on this tab encode, for the key. Only what is on screen
     gets a line: "Not hiring" means nothing on People, where no mark claims
     to be hiring. */
  const legend = useMemo(() => legendOf(pins), [pins]);

  const helpId = useId();

  return (
    <div
      ref={host}
      className={cn(
        /* `isolate` is load-bearing. The markers carry z-indexes so a southern
           pin overlaps a northern one; without a stacking context here those
           indexes escape into the root and the pins paint over the browse
           panel, which is a later sibling at z-auto. */
        "relative isolate overflow-hidden bg-map outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset",
        /* The fallback map runs its own drag; without this the browser's
           touch pan cancels it. Mapbox sets its own touch-action. */
        !mapbox && "touch-none",
        !mapbox && (dragging ? "cursor-grabbing" : "cursor-grab"),
        className,
      )}
      tabIndex={0}
      role="application"
      aria-label={`Map of Spokane, ${pins.length} ${
        pins.length === 1 ? "result" : "results"
      }`}
      aria-describedby={helpId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
    >
      {hasMapbox ? (
        <MapboxBasemap
          camera={camera}
          size={size}
          theme={theme}
          /* A move the reader makes arms "Search this area" the moment it
             starts; the camera itself is committed once, when the move ends.
             An app-driven ease commits the same way, so the camera prop stays
             honest without a single mid-flight render above the map. */
          onUserMove={() => setMoved(true)}
          onMoveEnd={(next) => {
            /* An ease this app asked for lands where it was sent, give or
               take Mapbox's rounding. That is not a move to report back. */
            if (sameCamera(next, committed.current, 1e-6)) return;
            committed.current = next;
            onCamera(next);
          }}
          onReady={setMapbox}
        />
      ) : (
        <div
          className="absolute will-change-transform"
          style={{
            left: -OVERSCAN,
            top: -OVERSCAN,
            width: size.width + OVERSCAN * 2,
            height: size.height + OVERSCAN * 2,
            transform: `translate3d(${shift.x}px, ${shift.y}px, 0)`,
          }}
        >
          {basemap}
        </div>
      )}

      {/* Markers. Pointer events are on the buttons only, so a drag that
          starts on the empty map still pans. */}
      <div
        className="pointer-events-none absolute inset-0"
        onKeyDown={onMarkKeys}
      >
        {clusters.map((c) =>
          c.pins.length === 1 ? (
            <Marker
              key={c.key}
              markKey={c.key}
              pin={c.pins[0]}
              at={c.at}
              selected={c.pins[0].id === selectedId}
              hovered={c.pins[0].id === hoveredId}
              tabbable={c.key === tabKey}
              onSelect={select}
              onHover={hover}
              onRove={setRoving}
              register={register}
            />
          ) : (
            <ClusterMarker
              key={c.key}
              cluster={c}
              active={c.pins.some(
                (pin) => pin.id === selectedId || pin.id === hoveredId,
              )}
              tabbable={c.key === tabKey}
              onZoom={zoomCluster}
              onRove={setRoving}
              register={register}
            />
          ),
        )}
      </div>

      {/* Controls sit inside the map's own padding, so they never end up under
          the browse panel or the detail column. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          paddingTop: padding.top,
          paddingRight: padding.right,
          paddingBottom: padding.bottom,
          paddingLeft: padding.left,
        }}
      >
        <div className="relative h-full w-full">
          {onSearchArea && moved && !areaSearched && (
            <button
              type="button"
              onClick={() => {
                setMoved(false);
                onSearchArea();
              }}
              style={{ top: 16 + topInset }}
              className="touch-target glass pointer-events-auto absolute left-1/2 -translate-x-1/2 rounded-full border px-4 py-2 text-secondary font-medium text-ink transition-colors hover:bg-surface-2"
            >
              Search this area
            </button>
          )}

          <div
            className={cn(
              "pointer-events-auto absolute right-4 bottom-4 flex flex-col gap-2",
              /* On a phone the sheets own the bottom of the screen and two
                 fingers own the zoom. */
              compact && "hidden",
            )}
          >
            {!compact && (
              <div className="glass flex flex-col overflow-hidden rounded-field border">
                <MapButton
                  label="Zoom in"
                  onClick={() => nudgeZoom(0.8)}
                  disabled={zoomNow >= ZOOM_LIMITS[1] - 0.01}
                >
                  <Plus />
                </MapButton>
                <div className="h-px bg-line" />
                <MapButton
                  label="Zoom out"
                  onClick={() => nudgeZoom(-0.8)}
                  disabled={zoomNow <= ZOOM_LIMITS[0] + 0.01}
                >
                  <Minus />
                </MapButton>
              </div>
            )}
            <div className="glass overflow-hidden rounded-field border">
              <MapButton label="Back to Spokane" onClick={home}>
                <Crosshair />
              </MapButton>
            </div>
          </div>

          {/* Scale bar, key and provenance, on one plate. A map that does
              not say what it is measuring, what its marks mean, or where it
              came from, is a picture. Mapbox credits itself in its own
              control, so the line here is for the fallback basemap only. */}
          <div
            className={cn(
              "glass absolute bottom-4 left-4 flex flex-wrap items-end gap-x-3 gap-y-1.5 rounded-chip border px-2 py-1.5 text-label text-ink-2",
              compact && "hidden",
            )}
          >
            <div>
              <div
                className="mb-1 h-1.5 border-x border-b border-ink-3"
                style={{ width: scale.px }}
              />
              <span className="num">{scale.label}</span>
            </div>
            <MapKey legend={legend} />
            {!hasMapbox && (
              <p className="flex items-center gap-1">
                <Layers className="size-3" aria-hidden="true" />
                Spokane basemap
              </p>
            )}
          </div>
        </div>
      </div>

      <p id={helpId} className="sr-only">
        Arrow keys pan the map, plus and minus zoom. Tab moves to the pins, and
        arrow keys then move between them.
      </p>
    </div>
  );
}

export type MapLegend = ReturnType<typeof legendOf>;

/** What the marks on the current map mean, derived from the pins on it. */
export function legendOf(pins: Pin[]) {
  const hiring = pins.some((p) => p.hiring);
  return {
    hiring,
    hiringUnit: pins.find((p) => p.hiring && p.count)?.unit,
    quiet: hiring && pins.some((p) => !p.hiring && !p.ghost),
    ghost: pins.some((p) => p.ghost),
    places: [
      ...new Set(pins.flatMap((p) => (p.place ? [p.place] : []))),
    ] as PlaceKind[],
  };
}

/** The key list. The map plate shows it on desktop; on a phone the sheets own
    the bottom of the screen, so the filter sheet carries it instead. */
export function MapKey({
  legend,
  className,
}: {
  legend: MapLegend;
  className?: string;
}) {
  if (!legend.hiring && !legend.ghost && legend.places.length === 0)
    return null;
  return (
    <ul
      aria-label="Map key"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", className)}
    >
      {legend.hiring && (
        <li className="flex items-center gap-1.5">
          <span className="relative block size-3 rounded-full border-2 border-hiring bg-solid">
            {legend.hiringUnit && (
              <span className="absolute -top-1 -right-1 size-1.5 rounded-full bg-hiring" />
            )}
          </span>
          {legend.hiringUnit
            ? `Hiring (n ${plural(legend.hiringUnit, 2)})`
            : "Hiring"}
        </li>
      )}
      {legend.quiet && (
        <li className="flex items-center gap-1.5">
          <span className="block size-3 rounded-full border-2 border-solid border-line-2 bg-solid" />
          Not hiring
        </li>
      )}
      {legend.ghost && (
        <li className="flex items-center gap-1.5">
          <span className="block size-3 rounded-full border-2 border-dashed border-ink-3 bg-solid" />
          Closed
        </li>
      )}
      {legend.places.map((kind) => {
        const Icon = PLACE_ICON[kind];
        return (
          <li key={kind} className="flex items-center gap-1">
            <Icon className="size-3" aria-hidden="true" />
            {placeKindLabel(kind)}
          </li>
        );
      })}
    </ul>
  );
}

function MapButton({
  label,
  children,
  ...props
}: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid size-9 place-items-center text-ink-2 transition-colors hover:bg-surface-2 disabled:text-ink-faint disabled:hover:bg-transparent [&_svg]:size-4"
      {...props}
    >
      {children}
    </button>
  );
}

/**
 * One company on the map: its logo, in a circle.
 *
 * The comps drew a generic red teardrop carrying no information at all, and
 * the first build replaced it with the number of open roles. The mark is the
 * company itself now — you recognise Avista or Itron on the map the way you
 * recognise them on a building — and the number it was carrying moves to a
 * badge on the corner, where it still says which companies are hiring without
 * being the only thing a pin can say.
 *
 * A company with no logo gets its monogram at the same size, so a directory
 * that is mostly small companies does not read as a map of broken images.
 *
 * Positioned with a transform rather than `left`/`top`: a transform moves on
 * the compositor, while `left` re-runs layout — and this element moves every
 * frame of every pan. The hover scale lives on an inner element so its
 * transition never fights the positional transform above it.
 */
const Marker = memo(function Marker({
  markKey,
  pin,
  at,
  selected,
  hovered,
  tabbable,
  onSelect,
  onHover,
  onRove,
  register,
}: {
  markKey: string;
  pin: Pin;
  at: Point;
  selected: boolean;
  hovered: boolean;
  tabbable: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onRove: (key: string) => void;
  register: (key: string, el: HTMLElement | null) => void;
}) {
  const active = selected || hovered;
  const Place = pin.place ? PLACE_ICON[pin.place] : null;

  return (
    <button
      type="button"
      ref={(el) => register(markKey, el)}
      data-mark={markKey}
      tabIndex={tabbable ? 0 : -1}
      /* No `will-change`: a dense view held a hundred GPU layers for good.
         The translate3d composites while it moves. */
      className="touch-target pointer-events-auto absolute top-0 left-0 rounded-full"
      style={{
        transform: markTransform(at.x, at.y),
        zIndex: active ? 20 : pin.hiring ? 10 : 5,
      }}
      onClick={() => onSelect(pin.id)}
      onMouseEnter={() => onHover(pin.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => {
        onRove(markKey);
        onHover(pin.id);
      }}
      onBlur={() => onHover(null)}
      aria-label={
        pin.count
          ? `${pin.label}, ${pin.count} ${plural(pin.unit, pin.count)}`
          : pin.label
      }
    >
      <span
        className={cn(
          "relative block rounded-full transition-transform duration-pop",
          active && "scale-110",
        )}
      >
        <span
          className={cn(
            /* The ring is the marker's edge against the map, and it is what
               changes when a pin is the selected one — not the logo, which is
               the company's and not ours to recolour. */
            "block rounded-full border-2 shadow-[var(--shadow-marker)] transition-colors",
            selected
              ? "border-ink"
              : pin.hiring
                ? "border-hiring"
                : pin.ghost
                  ? "border-dashed border-ink-4"
                  : "border-solid",
          )}
        >
          <Monogram
            name={pin.label}
            hue={pin.hue}
            logo={pin.logo}
            round
            className={cn(
              "size-8 bg-solid",
              !pin.hiring && !active && "opacity-90",
              pin.ghost && !active && "grayscale",
            )}
          />
        </span>

        {/* How many roles are open, on the corner. Only where there are any:
            a badge reading 0 is a label nobody needs and forty of them is
            noise over the city. */}
        {pin.hiring && pin.count ? (
          <span
            className={cn(
              "num absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full border-2 px-1 text-label font-semibold tabular-nums",
              selected
                ? "border-solid bg-ink text-ground"
                : "border-solid bg-hiring text-hiring-ink",
            )}
          >
            {pin.count}
          </span>
        ) : null}

        {/* What kind of place, on the opposite corner. Kept when the mark is
            the place's own logo, which would otherwise hide the kind. */}
        {Place ? (
          <span className="absolute -bottom-1 -left-1 grid size-4.5 place-items-center rounded-full border border-line-2 bg-solid text-ink-2 shadow-[var(--shadow-marker)]">
            <Place className="size-2.5" strokeWidth={2.25} aria-hidden="true" />
          </span>
        ) : null}

        {/* The name arrives on hover and on focus, not permanently: forty
            labels at once is a map with no map left in it. Solid, not
            translucent, so road labels do not show through the name. */}
        <span
          className={cn(
            "pointer-events-none absolute top-full left-1/2 mt-1.5 -translate-x-1/2 rounded-chip border border-line-2 bg-solid px-1.5 py-0.5 text-meta font-medium whitespace-nowrap text-ink shadow-[var(--shadow-pop)] transition-opacity duration-tap",
            active ? "opacity-100" : "opacity-0",
          )}
        >
          {pin.label}
        </span>
      </span>
    </button>
  );
});

const ClusterMarker = memo(function ClusterMarker({
  cluster,
  active,
  tabbable,
  onZoom,
  onRove,
  register,
}: {
  cluster: Cluster;
  active: boolean;
  tabbable: boolean;
  onZoom: (cluster: Cluster) => void;
  onRove: (key: string) => void;
  register: (key: string, el: HTMLElement | null) => void;
}) {
  const total = cluster.pins.reduce((n, p) => n + (p.count ?? 0), 0);
  /* Coloured by what the pins are, not by what they add up to. On the People
     tab every member is a quiet mark and the cluster has to be one too — the
     sum being non-zero there means people, not roles. */
  const hiring = cluster.pins.some((p) => p.hiring);
  const unit = cluster.pins[0]?.unit ?? "result";
  /* What the members are, which is not always companies: on Community they
     are organisations. */
  const kind = cluster.pins[0] ? kindOf(cluster.pins[0]) : "result";
  const n = cluster.pins.length;
  /* Hiring members first, so a stack leads with the companies that have
     something to offer. */
  const ranked = [...cluster.pins].sort(
    (a, b) => Number(b.hiring) - Number(a.hiring),
  );
  const shown = ranked.slice(0, 3);
  const more = n - shown.length;
  const label = `${n} ${plural(kind, n)} here${
    total ? `, ${total} ${plural(unit, total)}` : ""
  }. Zoom in.`;

  return (
    <button
      type="button"
      ref={(el) => register(cluster.key, el)}
      data-mark={cluster.key}
      tabIndex={tabbable ? 0 : -1}
      className="touch-target pointer-events-auto absolute top-0 left-0 rounded-full"
      style={{
        transform: markTransform(cluster.at.x, cluster.at.y),
        zIndex: 15,
      }}
      onClick={() => onZoom(cluster)}
      onFocus={() => onRove(cluster.key)}
      aria-label={label}
      title={label}
    >
      {/* A stack of who is here rather than a bare number: the first three
          members' logos overlapping, then how many more. A number says how
          busy a spot is; faces say whose it is. */}
      <span
        className={cn(
          "flex items-center transition-transform duration-pop hover:scale-105",
          active && "scale-105",
        )}
      >
        {shown.map((pin, i) => (
          <span
            key={pin.id}
            className={cn(
              "block rounded-full border-2 shadow-[var(--shadow-marker)]",
              i > 0 && "-ml-3.5",
              pin.hiring ? "border-hiring" : "border-solid",
              active && "border-ink",
            )}
            style={{ zIndex: shown.length - i }}
          >
            <Monogram
              name={pin.label}
              hue={pin.hue}
              logo={pin.logo}
              round
              className="size-8 bg-solid"
            />
          </span>
        ))}
        {more > 0 && (
          <span
            className={cn(
              "num -ml-2 grid h-6 min-w-6 place-items-center rounded-full border-2 border-surface px-1.5 text-label font-semibold shadow-[var(--shadow-marker)]",
              hiring ? "bg-hiring text-hiring-ink" : "bg-ink text-ground",
            )}
          >
            +{more}
          </span>
        )}
      </span>
    </button>
  );
});

/**
 * A scale bar that lands on a round number, in feet and miles.
 *
 * Fixing the pixel width and printing whatever distance it works out to gives
 * "0.87 mi", which nobody can use. Fixing the distance to 1/2/5 × 10ⁿ and
 * letting the bar be whatever width that is gives a ruler. Imperial, because
 * Spokane measures in miles and blocks: feet below a quarter mile, miles above.
 */
const FEET_PER_METER = 3.28084;
const FEET_PER_MILE = 5280;

function scaleBar(metersPerPixel: number) {
  const target = 96; // px, roughly
  const feetPerPixel = metersPerPixel * FEET_PER_METER;
  const raw = feetPerPixel * target;
  const round = (value: number) => {
    const pow = Math.pow(10, Math.floor(Math.log10(value)));
    return ([1, 2, 5, 10].find((m) => m * pow >= value / 1.6) ?? 10) * pow;
  };
  if (raw < FEET_PER_MILE / 4) {
    const feet = round(raw);
    return {
      px: Math.round(feet / feetPerPixel),
      label: `${feet.toLocaleString("en-US")} ft`,
    };
  }
  /* Rounded to strip float noise: 0.1 × 2 prints 0.2, not 0.20000000000000001. */
  const miles = Number(round(raw / FEET_PER_MILE).toPrecision(3));
  return {
    px: Math.round((miles * FEET_PER_MILE) / feetPerPixel),
    label: `${miles.toLocaleString("en-US")} mi`,
  };
}
