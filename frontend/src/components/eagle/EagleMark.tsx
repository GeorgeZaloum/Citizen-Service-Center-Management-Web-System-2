import { EmblemSvg } from "./EmblemSvg";
import { EMBLEM_VIEWBOX } from "./emblem-path";

// The emblem as a small static mark (logo, ornaments). Decorative: the text beside it names the center.

const RATIO = EMBLEM_VIEWBOX.width / (EMBLEM_VIEWBOX.height + 250);

export function EagleMark({ size = 40 }: { size?: number }) {
  return <EmblemSvg width={Math.round(size * RATIO)} height={size} />;
}
