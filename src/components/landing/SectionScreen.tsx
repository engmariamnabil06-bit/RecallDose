import { useLanguage } from "../../lib/i18n";

type SectionScreenProps = {
  src: string;
  alt: string;
};

/**
 * A real capture of the running app, in the same browser frame the product
 * showcase uses, so a section shows the screen it is describing instead of a
 * drawing of it. Narrower than the showcase frame: it sits inside a section
 * without turning into a full-bleed panel.
 */
const SectionScreen = ({ src, alt }: SectionScreenProps) => {
  const { t } = useLanguage();
  return (
    <figure className="rd-section-screen">
      <div className="craft-frame">
        <span className="craft-frame-bar" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <img src={src} alt={t(alt)} loading="lazy" decoding="async" />
      </div>
    </figure>
  );
};

export default SectionScreen;
