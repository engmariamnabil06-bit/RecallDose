/**
 * The RecallDose mark: an R whose leg ends in a loop. Chosen at real tab size
 * (16px) because it is the only candidate that still reads as a letter there.
 * The loader is a separate piece: the endless infinity in LoopLoader.
 */
const P_STEM_BOWL = "M7 19.4 V4.6 H11.2 A4.4 4.4 0 0 1 11.2 13.4 H7";
const P_LEG_LOOP = "M11.2 13.4 L15 18.6 C17.8 18.6 19.2 15.8 17 14.6 C15 13.6 13.4 15.4 14.4 17.6";

type Props = {
  size?: number;
  className?: string;
  /** Pull the frame to the artwork so the glyph fills a small box (16-24px). */
  tight?: boolean;
};

const RdMark = ({ size = 22, className, tight = true }: Props) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox={tight ? "4 3 17.4 17.4" : "1 1 22 22"}
    fill="none"
    stroke="currentColor"
    strokeWidth={tight ? 2.7 : 2.3}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={P_STEM_BOWL} />
    <path d={P_LEG_LOOP} />
  </svg>
);

export default RdMark;
