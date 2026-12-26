/** The logo of an employer, on the white it is made for. The name stands beside it as text. */
export default function Logo({ src }: { src: string }) {
  return <img className="mv-logo" src={src} alt="" width={132} height={33} />;
}
