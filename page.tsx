export default function Home() {
  return <main className="page"><div className="wrap stack">
    <header><div className="brand">MyWylo</div><div className="tagline">Scan. Collect stamps. Unlock rewards.</div></header>
    <section className="card stack">
      <span className="pill">QR-first loyalty MVP</span>
      <h1 className="title">Bring your customers back.</h1>
      <p className="sub">MyWylo gives each café a permanent customer QR code. Customers register once, then scan the same code on every visit to open their card and show a fresh stamp QR.</p>
      <a className="btn" href="/staff" style={{textAlign:"center"}}>Open staff scanner</a>
      <div className="notice">To test a customer journey, open your business link: <strong>/b/your-business-slug</strong>. A business must first be configured in Supabase.</div>
    </section>
    <p className="footer">MyWylo is a multi-business digital loyalty platform.</p>
  </div></main>;
}
