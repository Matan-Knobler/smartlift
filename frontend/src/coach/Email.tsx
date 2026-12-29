import { Fragment } from 'react'

// An email with its first part strong, because that's the part that tells people apart.
// The rest gives way first when there's no room, and lists on a phone hide it
function Email({ address }: { address: string }) {
  const at = address.lastIndexOf("@")
  return (
    <bdi className="email" dir="ltr" title={address}>
      {/* A long name breaks after a dot, a dash or an underscore rather than in the middle of a word */}
      <b>{address.slice(0, at).split(/([._-])/).map((part, i) => <Fragment key={i}>{part}{i % 2 === 1 && <wbr />}</Fragment>)}</b>
      <span>{address.slice(at)}</span>
    </bdi>
  )
}

export default Email
