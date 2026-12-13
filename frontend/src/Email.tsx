// An email with its first part strong, because that's the part that tells people apart.
// The rest gives way first when there's no room, and lists on a phone hide it
function Email({ address }: { address: string }) {
  const at = address.lastIndexOf("@")
  return (
    <bdi className="email" dir="ltr" title={address}>
      <b>{address.slice(0, at)}</b>
      <span>{address.slice(at)}</span>
    </bdi>
  )
}

export default Email
