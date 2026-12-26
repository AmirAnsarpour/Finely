import Image from "next/image";

export function BrandLogo() {
  return <span className="brand"><Image src="/finely-logo.png" alt="" width={30} height={30} priority /><span>Finely</span></span>;
}
