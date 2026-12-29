// An arrow pointing back. CSS flips it in English, where back is to the left
function BackArrow() {
  return (
    <svg aria-hidden="true" className="back-arrow" width="20" height="20" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

export default BackArrow
