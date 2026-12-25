/**
 * The band between sections: her subject names, set in mono, drifting slowly
 * enough to read. It pauses when the pointer is on it and holds still for
 * anyone who asked for less motion.
 */
const MarqueeBand = ({ items, label }: { items: string[]; label: string }) => {
  const set = (
    <div className="craft-band-set" aria-hidden="true">
      {items.map((item) => (
        <span key={item}>{item}</span>
      ))}
    </div>
  );

  return (
    <div className="craft-band" role="marquee" aria-label={label}>
      <div className="craft-band-track">
        {set}
        {set}
      </div>
    </div>
  );
};

export default MarqueeBand;
