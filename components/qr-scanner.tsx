"use client";

import { useEffect, useRef } from "react";

type Props = { onScan: (value: string) => void };

export default function QrScanner({ onScan }: Props) {
  const handled = useRef(false);
  const callback = useRef(onScan);
  callback.current = onScan;

  useEffect(() => {
    let scanner: import("html5-qrcode").Html5QrcodeScanner | null = null;
    let cancelled = false;
    handled.current = false;
    (async () => {
      const { Html5QrcodeScanner } = await import("html5-qrcode");
      if (cancelled) return;
      scanner = new Html5QrcodeScanner("mywylo-reader", { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 }, false);
      scanner.render((decodedText) => {
        if (handled.current) return;
        handled.current = true;
        callback.current(decodedText);
      }, () => {});
    })();
    return () => {
      cancelled = true;
      if (scanner) void scanner.clear().catch(() => {});
    };
  }, []);

  return <div id="mywylo-reader" className="scanner"/>;
}
