// The SmartLift logo: the name in sporty italic, with the last T drawn as a loaded barbell.
// Every screen uses this component, so changing the logo later means changing only this file
function Logo() {
  return (
    // Read as one picture named SmartLift, not as letters and shapes
    <span className="logo" dir="ltr" role="img" aria-label="SmartLift">
      SMART<span className="logo-accent">LIF</span>
      <svg className="logo-t" viewBox="0 0 70 62" aria-hidden="true">
        {/* Slanted like the italic letters next to it */}
        <g transform="skewX(-10)">
          <rect x="4" y="4" width="8" height="22" rx="2" />
          <rect x="12" y="8" width="5" height="14" rx="2" />
          <rect x="17" y="12" width="40" height="6" rx="2" />
          <rect x="57" y="8" width="5" height="14" rx="2" />
          <rect x="62" y="4" width="8" height="22" rx="2" />
          <rect x="31" y="18" width="12" height="44" rx="2" />
        </g>
      </svg>
    </span>
  )
}

export default Logo
