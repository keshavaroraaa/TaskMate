import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";

/** Counts from the previous value to the new one. Shows the final value immediately when motion is reduced. */
export default function AnimatedNumber({ value, suffix = "", duration = 0.7, className = "" }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);

  useEffect(() => {
    if (reduce) { from.current = value; setShown(value); return undefined; }
    const controls = animate(from.current, value, {
      duration,
      ease: [0.22, 0.7, 0.2, 1],
      onUpdate: (v) => { from.current = v; setShown(Math.round(v)); },
    });
    return () => controls.stop();
  }, [value, reduce, duration]);

  return <span className={`num ${className}`}>{shown}{suffix}</span>;
}
