declare module "jsqr" {
  type QRCodeResult = { data: string; binaryData: Uint8Array; version: number; location: unknown };
  export default function jsQR(data: Uint8ClampedArray, width: number, height: number): QRCodeResult | null;
}
