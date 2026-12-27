/**
 * The endless loop: one stroke drawing round a figure-eight with no start and
 * no finish. It is the only loading mark on the site - the A/loop glyph stays
 * in the favicon and the nav tile, never here.
 */
type Props = {
  size?: number;
  label?: string;
  className?: string;
};

const PATH = "M4 12 C4 6 10 6 12 12 C14 18 20 18 20 12 C20 6 14 6 12 12 C10 18 4 18 4 12 Z";

const LoopLoader = ({ size = 44, label, className = "" }: Props) => {
  const height = Math.round(size * 0.74);
  return (
    <span className={`rd-loop ${className}`.trim()} role="status" aria-label={label || "RecallDose"}>
      <svg viewBox="4 6 16 12" width={size} height={height} aria-hidden="true">
        <path className="rd-loop-base" pathLength={100} d={PATH} />
        <path className="rd-loop-run" pathLength={100} d={PATH} />
      </svg>
      {label ? <span className="rd-loop-label">{label}</span> : null}
    </span>
  );
};

export default LoopLoader;
