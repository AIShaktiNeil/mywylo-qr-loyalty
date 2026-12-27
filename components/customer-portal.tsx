"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

type CustomerData = {
  business: { name: string; slug: string; stampThreshold: number };
  customer: { id: string; name: string; totalStamps: number; currentStamps: number; rewardsAvailable: number };
};

export default function CustomerPortal({ slug }: { slug: string }) {
  const [mode, setMode] = useState<"loading" | "register" | "card">("loading");
  const [data, setData] = useState<CustomerData | null>(null);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [birthday, setBirthday] = useState("");
  const [publicBusinessName, setPublicBusinessName] = useState("");
  const [authMode, setAuthMode] = useState<"register" | "login">("register");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [countdown, setCountdown] = useState(60);
  const [stampAdded, setStampAdded] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const baseTotalRef = useRef<number | null>(null);
  const issueInFlightRef = useRef(false);

  const loadCustomer = useCallback(async () => {
    const response = await fetch(`/api/customer/me?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
    if (!response.ok) return false;
    const result = await response.json() as CustomerData;
    setData(result);
    baseTotalRef.current = result.customer.totalStamps;
    setMode("card");
    return true;
  }, [slug]);

  const issueQr = useCallback(async () => {
    if (issueInFlightRef.current) return;
    issueInFlightRef.current = true;
    try {
    const response = await fetch("/api/stamp/issue", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Unable to create stamp QR.");
    setToken(result.token as string);
    setCountdown(60);
    setError("");
    } finally { issueInFlightRef.current = false; }
  }, [slug]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const businessResponse = await fetch(`/api/business?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
        const businessResult = await businessResponse.json();
        if (!businessResponse.ok) throw new Error(businessResult.error ?? "Business not found.");
        if (active) setPublicBusinessName(businessResult.business.name);
        const ok = await loadCustomer();
        if (active && !ok) setMode("register");
      } catch {
        if (active) { setError("Unable to connect. Please refresh the page."); setMode("register"); }
      }
    })();
    return () => { active = false; };
  }, [loadCustomer]);

  useEffect(() => {
    if (mode !== "card" || !data || stampAdded) return;
    let active = true;
    const startTotal = data.customer.totalStamps;
    baseTotalRef.current = startTotal;

    const refresh = async () => {
      try {
        if (!active) return;
        await issueQr();
        if (active) timerRef.current = setTimeout(refresh, 45_000);
      } catch (e) {
        if (active) {
          setError(e instanceof Error ? e.message : "Unable to create stamp QR.");
          timerRef.current = setTimeout(refresh, 5_000);
        }
      }
    };
    void refresh();

    pollRef.current = setInterval(async () => {
      try {
        const response = await fetch(`/api/customer/me?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
        if (!response.ok) return;
        const updated = await response.json() as CustomerData;
        if (!active) return;
        setData(updated);
        if (updated.customer.totalStamps > startTotal) {
          setStampAdded(true);
          setToken("");
          if (timerRef.current) clearTimeout(timerRef.current);
          if (pollRef.current) clearInterval(pollRef.current);
        }
      } catch { /* A later poll will retry. */ }
    }, 2_000);

    const countdownTimer = setInterval(() => setCountdown((n) => Math.max(0, n - 1)), 1_000);
    return () => {
      active = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
      clearInterval(countdownTimer);
    };
  }, [mode, data?.customer.id, data?.customer.totalStamps, issueQr, slug, stampAdded]);

  async function register(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/customer/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, name, mobile, birthday: birthday || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Registration failed.");
      const ok = await loadCustomer();
      if (!ok) throw new Error("Your card was created, but could not be opened. Please refresh.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Registration failed.");
    } finally { setBusy(false); }
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/customer/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, mobile }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Sign in failed.");
      const ok = await loadCustomer();
      if (!ok) throw new Error("Your card could not be opened. Please try again.");
    } catch (e) { setError(e instanceof Error ? e.message : "Sign in failed."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await fetch("/api/customer/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }) });
    setData(null); setToken(""); setStampAdded(false); setAuthMode("login"); setMode("register");
  }

  const threshold = data?.business.stampThreshold ?? 10;
  const current = data?.customer.currentStamps ?? 0;

  return <main className="page"><div className="wrap stack">
    <header><div className="brand">MyWylo</div><div className="tagline">Scan. Collect stamps. Unlock rewards.</div></header>
    {mode === "loading" && <section className="card center"><p className="sub">Opening your loyalty card…</p></section>}
    {mode === "register" && <section className="card stack">
      <span className="pill">Welcome to MyWylo</span>
      <h1 className="title">{authMode === "register" ? `Join ${publicBusinessName || slug.replace(/-/g, " ")} rewards` : "Open your loyalty card"}</h1>
      <p className="sub">{authMode === "register" ? "Register once to create your digital loyalty card. On future visits, scan this same café QR and your card will open automatically on this device." : "Enter the mobile number you used when you registered at this café."}</p>
      {authMode === "register" ? <form className="stack" onSubmit={register}>
        <label className="field">Your name<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name" required minLength={2} maxLength={80}/></label>
        <label className="field">Mobile number<input type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile number" required/></label>
        <label className="field">Birthday <span className="small">Optional</span><input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)}/></label>
        <div className="notice">Your mobile number prevents duplicate registrations at this café. No PIN, password or OTP is required for everyday visits.</div>
        <button className="btn" disabled={busy}>{busy ? "Creating your card…" : "Create my loyalty card"}</button>
      </form> : <form className="stack" onSubmit={signIn}>
        <label className="field">Registered mobile number<input type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile number" required/></label>
        <div className="notice">For convenience, this recovery option uses the mobile number without OTP. Anyone who knows that number could access the loyalty card, so use it only for a low-value loyalty account.</div>
        <button className="btn" disabled={busy}>{busy ? "Opening your card…" : "Sign in with mobile number"}</button>
      </form>}
      <button className="btn secondary" type="button" onClick={() => { setAuthMode(authMode === "register" ? "login" : "register"); setError(""); }}>
        {authMode === "register" ? "Already have a card? Sign in" : "New to this café? Register"}
      </button>
      {error && <p className="error">{error}</p>}
    </section>}
    {mode === "card" && data && <>
      <section className="card stack">
        <div className="row"><span className="pill">Digital loyalty card</span><button className="btn secondary" style={{padding:"8px 11px",fontSize:12}} onClick={signOut}>Sign out</button></div>
        <div><p className="small">Welcome back</p><h1 className="title">{data.customer.name}</h1><p className="sub">{data.business.name}</p></div>
        <div className="row"><div><div className="metric">{current} / {threshold}</div><div className="small">Stamps in this reward cycle</div></div><div className="center"><div className="metric">{data.customer.rewardsAvailable}</div><div className="small">Rewards ready</div></div></div>
        <div className="stamp-grid">{Array.from({ length: threshold }, (_, i) => <div key={i} className={`stamp ${i < current ? "filled" : ""}`}>{i < current ? "✓" : "☕"}</div>)}</div>
        {stampAdded ? <div className="center stack"><div className="pill">Stamp added successfully</div><h2 style={{margin:0,fontSize:22}}>You're one step closer to your reward!</h2><p className="sub">Your card is updated. Scan the café's permanent QR again on your next visit to collect another stamp.</p></div> : <div className="center stack">
          <h2 style={{margin:0,fontSize:20}}>Show this QR to the café team</h2>
          <p className="sub">Your stamp QR refreshes automatically. Ask the owner, manager or staff member to scan it after your purchase.</p>
          <div className="qrbox" style={{alignSelf:"center"}}>{token ? <QRCodeSVG value={token} size={230} level="H" includeMargin/> : <div style={{width:230,height:230,display:"grid",placeItems:"center"}} className="sub">Preparing secure QR…</div>}</div>
          <div className="small">{token ? `Refreshes in about ${countdown} seconds` : "Preparing your one-time QR code"}</div>
        </div>}
        {error && <p className="error">{error}</p>}
      </section>
      <p className="footer">Your card is private to this business. QR codes expire and can only be used once.</p>
    </>}
  </div></main>;
}
