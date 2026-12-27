"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export default function BusinessBoard({ slug }: { slug: string }) {
  const [businessName, setBusinessName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    setUrl(`${window.location.origin}/b/${slug}`);
    fetch(`/api/business?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setBusinessName(d.business.name); })
      .catch((e) => setError(e.message ?? "Business not found."));
  }, [slug]);
  return <main className="page"><div className="wrap stack">
    <header><div className="brand">MyWylo</div><div className="tagline">Customer loyalty sign</div></header>
    <section className="card center stack" style={{alignItems:"center"}}>
      <span className="pill">Scan to join rewards</span>
      <h1 className="title">{businessName || "MyWylo Rewards"}</h1>
      <p className="sub">Scan this code to create your digital loyalty card. On future visits, scan the same code to open your card and collect your next stamp.</p>
      {url && <div className="qrbox"><QRCodeSVG value={url} size={270} level="H" includeMargin/></div>}
      <p className="small" style={{wordBreak:"break-all"}}>{url}</p>
      {error && <p className="error">{error}</p>}
      <button className="btn" onClick={() => window.print()}>Print café QR board</button>
      <p className="small">Keep this QR at the counter. It is the permanent customer-entry QR, not the temporary stamp QR.</p>
    </section>
  </div></main>;
}
