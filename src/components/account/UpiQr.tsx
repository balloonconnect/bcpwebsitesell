"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** Renders a UPI payment QR for the given `upi://pay?…` link. The amount is inside the link, so scanning opens the UPI app with it filled in. */
export default function UpiQr({ link, label }: { link: string; label: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(link, { errorCorrectionLevel: "M", margin: 1, width: 480, color: { dark: "#111111", light: "#ffffff" } })
      .then((u) => { if (live) setSrc(u); })
      .catch(() => { if (live) setSrc(""); });
    return () => { live = false; };
  }, [link]);
  if (!src) return <div className="aspect-square w-full animate-pulse bg-ink/[0.04]" aria-hidden />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={label} width={480} height={480} className="h-auto w-full" data-testid="acct-qr" data-upi={link} />;
}
