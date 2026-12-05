// The SmartLift logo: a rounded tile with the S, then the name. The same mark as on the landing page,
// so the site and the app look like one product. Every screen uses this component
function Logo() {
  return (
    // Read as one picture named SmartLift, not as a letter and a word
    <span className="logo" dir="ltr" role="img" aria-label="SmartLift">
      <span className="logo-mark" aria-hidden="true">S</span>
      <span aria-hidden="true">SmartLift</span>
    </span>
  )
}

export default Logo
