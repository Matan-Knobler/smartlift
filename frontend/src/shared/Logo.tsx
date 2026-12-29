import mark from '../assets/smartlift-mark.png'

// The SmartLift logo: the S with the barbell, then the name. Every screen uses this component
function Logo() {
  return (
    // Read as one picture named SmartLift, not as an image and a word
    <span className="logo" dir="ltr" role="img" aria-label="SmartLift">
      <img className="logo-mark" src={mark} alt="" aria-hidden="true" />
      <span aria-hidden="true">SmartLift</span>
    </span>
  )
}

export default Logo
