import QRCode from "qrcode";

export type QrCard = { link: string; amountText: string; payee: string; upiId: string; reference: string };

/** A shareable PNG of the payment QR for one exact amount: studio name, QR, amount, UPI id and booking reference. */
export async function makeQrPng(c: QrCard): Promise<Blob> {
  const W = 720, H = 920, qr = 560;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, H);
  g.textAlign = "center"; g.fillStyle = "#111111";
  g.font = "600 34px system-ui, -apple-system, Segoe UI, sans-serif";
  g.fillText(c.payee, W / 2, 70);
  const data = await QRCode.toDataURL(c.link, { errorCorrectionLevel: "M", margin: 1, width: qr * 2, color: { dark: "#111111", light: "#ffffff" } });
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = data; });
  g.drawImage(img, (W - qr) / 2, 100, qr, qr);
  g.font = "700 56px system-ui, -apple-system, Segoe UI, sans-serif";
  g.fillText(c.amountText, W / 2, 760);
  g.font = "400 28px system-ui, -apple-system, Segoe UI, sans-serif";
  g.fillStyle = "#444444";
  g.fillText("Scan with any UPI app", W / 2, 806);
  g.fillText(c.upiId, W / 2, 848);
  g.fillText("Ref " + c.reference, W / 2, 886);
  return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
}

export const qrFileName = (reference: string, amount: number) => `BCP-pay-${reference}-${Math.round(amount)}.png`;
