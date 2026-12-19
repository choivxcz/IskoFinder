import Image from "next/image";
import Link from "next/link";

export function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="tap pressable inline-flex items-center" aria-label="IskoFinder home">
      <Image src={light ? "/logo-light.png" : "/logo.png"} alt="IskoFinder" width={1368} height={347} priority className="h-8 w-auto" />
    </Link>
  );
}
