import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeMenu } from "./menuPlacement";

export interface ContextMenuItem {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  // A second, smaller line under the label: why a disabled item can't be picked.
  detail?: string;
  // A thin rule above this item, between groups of items.
  separatorBefore?: boolean;
}

interface ContextMenuProps {
  // Its top-left corner when it fits: the pointer, or under the button that opened it.
  x: number;
  y: number;
  // The edge it opens upward from near the window's bottom: that button's top. The
  // pointer's y by default.
  flipY?: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({ x, y, flipY, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  // Measured before it is painted, and placed so every item is inside the window
  // (placeMenu). Measured unplaced, hidden at the window's corner, where nothing
  // squeezes it; again when its items change (a tool's reason line comes in once
  // main answers) or it is opened somewhere else.
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const shape = items.map((item) => `${item.label}|${item.detail ?? ""}`).join("\n");
  useLayoutEffect(() => {
    setPlace(null);
  }, [x, y, flipY, shape]);
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (place !== null || !el) return;
    const { width, height } = el.getBoundingClientRect();
    setPlace(
      placeMenu(
        { x, y, flipY },
        { width, height },
        { width: window.innerWidth, height: window.innerHeight }
      )
    );
  }, [place, x, y, flipY]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={
        place
          ? { top: place.top, left: place.left }
          : { top: 0, left: 0, visibility: "hidden" }
      }
    >
      {items.map((item) => (
        <Fragment key={item.label}>
          {item.separatorBefore && <div className="context-menu-sep" />}
          <div
            className={`context-menu-item ${item.disabled ? "disabled" : ""}`}
            onClick={() => {
              if (!item.disabled) {
                item.onClick();
                onClose();
              }
            }}
          >
            {item.label}
            {item.detail && <div className="context-menu-detail">{item.detail}</div>}
          </div>
        </Fragment>
      ))}
    </div>
  );
}
