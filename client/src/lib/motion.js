// Shared motion vocabulary. One set of springs and easings so the whole app moves the same way.
// Springs (not durations) are used for anything the user directly manipulates; short eased tweens for fades.
export const spring = { type: "spring", stiffness: 420, damping: 34, mass: 0.7 };
export const springSoft = { type: "spring", stiffness: 240, damping: 30, mass: 0.9 };
export const ease = [0.22, 0.7, 0.2, 1];
export const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  show: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.5, delay: i * 0.06, ease } }),
};
