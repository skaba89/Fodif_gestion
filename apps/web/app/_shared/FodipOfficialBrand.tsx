/* eslint-disable @next/next/no-img-element */
import styles from './FodipOfficialBrand.module.css';

// Exact copy of the logo published by the FODIP government-hosted application:
// https://hom-app.fodip.gov.gn/assets/img/fodip.jpg
// The application serves the copied asset locally so institutional branding remains available even
// when the public website is slow, unavailable or blocks cross-site image embedding.
export const FODIP_OFFICIAL_LOGO_URL = '/brand/fodip-official.jpg';

export default function FodipOfficialBrand({
  subtitle = 'Plateforme institutionnelle',
  compact = false,
}: {
  subtitle?: string;
  compact?: boolean;
}) {
  return (
    <span className={`${styles.brand} ${compact ? styles.compact : ''}`}>
      <span className={styles.logoFrame} aria-hidden="true">
        <img
          className={styles.logo}
          data-brand="fodip"
          src={FODIP_OFFICIAL_LOGO_URL}
          alt=""
          loading="eager"
          decoding="async"
          fetchPriority="high"
        />
        <img data-brand="dsig" className={`${styles.logo} ${styles.dsigLogo}`} src="/brand/dsig-mark.svg" alt="" width={52} height={52} />
      </span>
      <span className={styles.copy}>
        <strong><span data-brand="fodip">FODIP</span><span data-brand="dsig">DSIG</span></strong>
        {subtitle.startsWith('FODIP')
          ? <span><span data-brand="fodip">{subtitle}</span><span data-brand="dsig">Financement des PME</span></span>
          : <span>{subtitle}</span>}
      </span>
    </span>
  );
}
