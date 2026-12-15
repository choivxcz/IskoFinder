import Image from "next/image";
import Link from "next/link";

export function Logo({ href = "/", light = false }: { href?: string; light?: boolean }) {
  return (
    <Link href={href} className="pressable inline-flex items-center" aria-label="IskolarFinder AI home">
      <Image src={light ? "/logo-light.png" : "/logo.png"} alt="IskolarFinder AI" width={1769} height={347} priority className="h-8 w-auto" />
    </Link>
  );
}
