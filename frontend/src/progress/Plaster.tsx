// A plaster, the sign of an injury on the graph and under it
function Plaster() {
  return (
    <svg className="plaster" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <g transform="rotate(-45 8 8)">
        <rect x="0.75" y="4.75" width="14.5" height="6.5" rx="3.25" />
        <path d="M5.5 5v6M10.5 5v6M8 7v0M8 9v0" />
      </g>
    </svg>
  )
}

export default Plaster
