import Image from "next/image";

export function BrandLogo() {
  return <span className="brand-logo"><Image src="/finely-logo.png" alt="" width={28} height={28} priority /><span>finely</span></span>;
}
