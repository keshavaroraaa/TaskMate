import { useLayoutEffect, useRef, useState } from "react";

/**
 * Renders children at a fixed design size and scales the whole thing down to fit the container's width.
 * It reserves the scaled height up front, so nothing below it shifts as the preview measures itself.
 */
export default function FitBox({ width, height, children, className = "" }) {
  const ref = useRef(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    const fit = () => setScale(Math.min(1, el.clientWidth / width));
    fit();
    if (typeof ResizeObserver === "undefined") return undefined; // very old browsers / jsdom: keep the first measurement
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div ref={ref} className={className} style={{ height: height * scale }}>
      <div style={{ width, height, transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}
