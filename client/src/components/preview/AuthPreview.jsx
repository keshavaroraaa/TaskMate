import FitBox from "./FitBox";
import { BoardScreen, PreviewWindow } from "./screens";

/** Quiet, static, tilted product view beside the sign-in forms (lazy-loaded; hidden below lg). */
export default function AuthPreview() {
  return (
    <div aria-hidden inert className="stage-3d select-none">
      <FitBox width={820} height={540}>
        <div className="h-full w-full" style={{ transform: "rotateY(-14deg) rotateX(6deg) rotateZ(1deg)", transformOrigin: "center", transformStyle: "preserve-3d" }}>
          <PreviewWindow active="Board"><BoardScreen /></PreviewWindow>
        </div>
      </FitBox>
    </div>
  );
}
