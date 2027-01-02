export default function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <div className="brand-mark" style={{ width: size, height: size }} aria-hidden>
      <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 20 20" fill="none">
        <g fill="currentColor">
          <rect x="2" y="8" width="2.4" height="6" rx="1.2" />
          <rect x="6.2" y="4.5" width="2.4" height="11" rx="1.2" />
          <rect x="10.4" y="7" width="2.4" height="8" rx="1.2" />
          <rect x="14.6" y="3" width="2.4" height="14" rx="1.2" />
        </g>
      </svg>
    </div>
  );
}
