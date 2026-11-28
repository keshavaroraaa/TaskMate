import { LazyMotion, MotionConfig } from "motion/react";

// The animation engine is code-split: the first paint doesn't wait for it, and `reducedMotion="user"`
// makes every transform/layout animation honour the OS "reduce motion" setting automatically.
const loadFeatures = () => import("../lib/motionFeatures").then((m) => m.default);

export default function MotionRoot({ children }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures}>{children}</LazyMotion>
    </MotionConfig>
  );
}
