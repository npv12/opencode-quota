/** @jsxImportSource @opentui/solid */
/**
 * The Quota panel in the session sidebar: the fork's minimal lines from
 * `view/minimal-sidebar.ts`, each segment in its color. Clicking "Quota" forces a refresh.
 */

import type { BoxRenderable, CliRenderer } from "@opentui/core";
import type { JSX } from "@opentui/solid";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import {
  hoverPopupLines,
  MINIMAL_SIDEBAR_WIDTH,
  minimalSidebarLines,
} from "../view/minimal-sidebar.js";
import type { Surface } from "../view/select.js";
import type { Line, Segment } from "../view/text.js";
import type { QuotaClient } from "./client.js";
import type { DisplaySettings } from "./display.js";
import { roleColor, segmentColor, type Theme } from "./theme.js";

/** What the quota window's Settings tabs tell the surfaces while you edit them. */
export type SurfaceEditing = {
  /** The provider or row id selected on the tab that edits `surface`; that surface marks it. */
  marked(surface: Surface): string | undefined;
  /** The Sidebar tab shows the panel expanded. */
  panelOpen(): boolean | undefined;
  /** A sidebar panel is on screen until the returned function runs. */
  sidebarShown(): () => void;
  sidebarOnScreen(): boolean;
  /** The Settings tab of `surface` is open. */
  tabOpen(surface: Surface): boolean;
};

/** A row whose detail popup is open, with the anchor it was clicked at. */
export type HoveredLine = { groupId: string; x: number; y: number; sidebarWidth: number };

/** How the sidebar tells the app-level detail popup which row is open. */
export type SurfaceHover = {
  show(line: HoveredLine): void;
  hide(): void;
  line(): HoveredLine | undefined;
};

/** What every always-on surface reads. */
export type SurfaceHost = {
  theme: () => Theme;
  /**
   * The saved display settings, or the draft while the Settings tabs edit it. Surfaces take
   * their words from here, so unsaved words show while you edit them.
   */
  display: () => DisplaySettings;
  quota: QuotaClient;
  editing: SurfaceEditing;
  hover?: SurfaceHover;
};

/** The names of a marked line take the accent color; bars and numbers keep theirs. */
const MARKED_ROLES: ReadonlySet<Segment["role"]> = new Set(["provider", "label", "statusName"]);

/** One line of a surface, each segment in its color. A marked line has a soft background. */
export function LineText(props: { line: Line; host: SurfaceHost; marked?: boolean }): JSX.Element {
  const theme = () => props.host.theme();
  const color = (segment: Segment) =>
    props.marked && MARKED_ROLES.has(segment.role)
      ? theme().text.action.primary.selected
      : segmentColor(theme(), props.host.display(), segment);
  return (
    <text
      wrapMode="none"
      selectable={false}
      flexShrink={0}
      bg={props.marked ? theme().background.raised.high : undefined}
    >
      {props.line.segments.length === 0 ? " " : null}
      {props.line.segments.map((segment) => (
        <span
          style={{
            fg: color(segment),
            bold: segment.bold === true,
          }}
        >
          {segment.text}
        </span>
      ))}
    </text>
  );
}

/**
 * The detail popup lives in the app slot so the sidebar's scroll box cannot clip it. It reuses
 * the expanded sidebar layout for one provider, with full bars and every window visible.
 */
export function QuotaHover(props: { host: SurfaceHost; renderer: CliRenderer }): JSX.Element {
  const hover = () => props.host.hover?.line();
  const width = 46;
  const lines = createMemo(() => {
    const current = hover();
    const snapshot = props.host.quota.snapshot();
    if (!current || !snapshot) return [];
    return hoverPopupLines({
      snapshot,
      settings: props.host.display(),
      groupId: current.groupId,
      nowMs: Date.now(),
      width: width - 4,
    });
  });
  const height = () => lines().length + 4;
  const close = () => props.host.hover?.hide();
  const popupDisplay = (): DisplaySettings => {
    const current = props.host.display();
    return { ...current, colors: { ...current.colors, empty: "#6c7086" } };
  };
  const popupHost = { ...props.host, display: popupDisplay };
  const x = () => hover()?.x ?? 1;
  const y = () => hover()?.y ?? 1;
  const screenWidth = () => props.renderer.width || 80;
  const screenHeight = () => props.renderer.height || 24;
  const left = (): number | undefined => {
    const sidebar = hover()?.sidebarWidth ?? 0;
    if (sidebar > 0) {
      // The sidebar is right-aligned: sit immediately left of it, never under the pointer.
      const beside = screenWidth() - sidebar - width - 1;
      if (beside >= 1) return beside;
    }
    const cursor = x() - width - 1;
    if (cursor >= 1) return cursor;
    const right = x() + 2;
    // If neither side fits without covering the pointer, stay hidden instead of blinking.
    return right + width <= screenWidth() - 1 ? right : undefined;
  };
  return (
    <Show when={hover() && lines().length > 0 && left() !== undefined}>
      <box
        position="absolute"
        zIndex={999}
        left={0}
        top={0}
        width={screenWidth()}
        height={screenHeight()}
        onMouseUp={(event) => {
          if (event.button === 0) close();
        }}
      />
      <box
        position="absolute"
        zIndex={1_000}
        width={width}
        height={height()}
        left={left()!}
        top={Math.max(1, Math.min(y() - Math.floor(height() / 2), screenHeight() - height() - 1))}
        border
        borderStyle="rounded"
        borderColor={props.host.theme().text.muted}
        backgroundColor={props.host.theme().background.raised.high}
        paddingLeft={1}
        paddingRight={1}
        paddingTop={1}
        paddingBottom={1}
      >
        <For each={lines()}>{(line) => <LineText line={line} host={popupHost} />}</For>
      </box>
    </Show>
  );
}

export function SidebarPanel(props: { host: SurfaceHost; sessionID: string }): JSX.Element {
  const host = props.host;
  const stop = host.quota.watch(props.sessionID);
  onCleanup(stop);
  onCleanup(host.editing.sidebarShown());
  const [nowMs, setNowMs] = createSignal(Date.now());
  const [refreshing, setRefreshing] = createSignal(false);
  const [width, setWidth] = createSignal(MINIMAL_SIDEBAR_WIDTH);
  // Reset times count down between snapshots.
  const clock = setInterval(() => setNowMs(Date.now()), 60_000);
  onCleanup(() => {
    clearInterval(clock);
    host.hover?.hide();
  });

  const display = () => host.display();
  const snapshot = () => host.quota.snapshot(props.sessionID);
  const lines = createMemo(() =>
    minimalSidebarLines({
      snapshot: snapshot(),
      settings: display(),
      nowMs: nowMs(),
      activeProviderIds: snapshot()?.currentModelProviderIds,
      width: width(),
    }),
  );
  const marked = () => host.editing.marked("sidebar");
  const refresh = () => {
    if (refreshing()) return;
    setRefreshing(true);
    void host.quota.refresh("manual", props.sessionID).finally(() => setRefreshing(false));
  };
  const toggleDetail = (line: Line, x: number, y: number, sidebarWidth: number) => {
    if (line.id === "") return;
    if (host.hover?.line()?.groupId === line.id) {
      host.hover.hide();
      return;
    }
    host.hover?.show({ groupId: line.id, x, y, sidebarWidth });
  };

  return (
    <Show when={display().sidebar.show}>
      <box
        flexDirection="column"
        width="100%"
        onSizeChange={function (this: BoxRenderable) {
          const measured = this.width;
          if (measured > 0 && measured !== width()) setWidth(measured);
        }}
      >
        <box flexDirection="row">
          <text
            fg={roleColor(host.theme(), display(), "title")}
            onMouseUp={(event) => {
              if (event.button === 0) refresh();
            }}
            selectable={false}
          >
            <b>Quota</b>
          </text>
          <Show when={refreshing()}>
            <text fg={host.theme().text.feedback.info.base} selectable={false}>
              {"  ↻ refreshing"}
            </text>
          </Show>
        </box>
        <Show when={snapshot()} fallback={<text fg={host.theme().text.muted}>Loading quota…</text>}>
          {lines().map((line) => (
            <box
              width="100%"
              onMouseUp={(event) => {
                if (event.button !== 0) return;
                toggleDetail(line, event.x, event.y, event.currentTarget?.width ?? 0);
              }}
            >
              <LineText line={line} host={host} marked={line.id !== "" && line.id === marked()} />
            </box>
          ))}
        </Show>
      </box>
    </Show>
  );
}
