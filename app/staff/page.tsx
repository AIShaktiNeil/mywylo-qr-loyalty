"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { supabaseBrowser } from "@/lib/supabase-browser";

const QrScanner = dynamic(() => import("@/components/qr-scanner"), { ssr: false });

type StaffProfile = { employee: { id: string; name: string; role: string }; business: { id: string; name: string; slug: string; stamp_threshold: number } };
type ScanResult = { customer_name?: string; current_stamps?: number; total_stamps?: number; rewards_available?: number; stamp_threshold?: number; reward_unlocked?: boolean };

export default function StaffPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [lastResult, setLastResult] = useState<ScanResult | null>(null);
  const [scanEnabled, setScanEnabled] = useState(false);

  const loadProfile = useCallback(async () => {
    const client = supabaseBrowser();
    const { data } = await client.auth.getSession();
    const accessToken = data.session?.access_token;
    if (!accessToken) return false;
    const response = await fetch("/api/staff/me", { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Staff access denied.");
    setProfile(result as StaffProfile);
    return true;
  }, []);

  useEffect(() => {
    let active = true;
    const client = supabaseBrowser();
    client.auth.getSession().then(async ({ data }) => {
      if (!active || !data.session) return;
      try { await loadProfile(); } catch (e) { if (active) setError(e instanceof Error ? e.message : "Unable to load staff account."); }
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (session && active) void loadProfile().catch((e) => setError(e instanceof Error ? e.message : "Unable to load staff account."));
      if (!session && active) setProfile(null);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [loadProfile]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const client = supabaseBrowser();
      const { error: authError } = await client.auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      await loadProfile();
    } catch (e) { setError(e instanceof Error ? e.message : "Sign in failed."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    setProfile(null); setScanEnabled(false); setLastResult(null); setMessage("");
  }

  async function onScan(rawToken: string) {
    setScanEnabled(false); setBusy(true); setError(""); setMessage("Checking QR code…");
    try {
      const session = (await supabaseBrowser().auth.getSession()).data.session;
      if (!session?.access_token) throw new Error("Your staff session expired. Please sign in again.");
      const response = await fetch("/api/staff/redeem", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ token: rawToken }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "This stamp could not be approved.");
      setLastResult(result.result as ScanResult);
      setMessage("Stamp successfully added.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed."); setMessage("");
    } finally { setBusy(false); }
  }

  return <main className="page"><div className="wrap stack">
    <header><div className="brand">MyWylo <span style={{fontSize:12,fontWeight:600,color:"#68766e"}}>STAFF</span></div><div className="tagline">Secure stamp approval dashboard</div></header>
    {!profile ? <section className="card stack">
      <h1 className="title">Staff sign in</h1><p className="sub">For café owners, managers and authorised team members.</p>
      <form className="stack" onSubmit={signIn}>
        <label className="field">Email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required/></label>
        <label className="field">Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required/></label>
        <button className="btn" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      {error && <p className="error">{error}</p>}
      <p className="small">Staff accounts are created by the MyWylo business administrator. Customer sign-in is not required for normal stamp collection.</p>
    </section> : <>
      <section className="card stack">
        <div className="row"><span className="pill">{profile.employee.role}</span><button className="btn secondary" style={{padding:"8px 11px",fontSize:12}} onClick={signOut}>Sign out</button></div>
        <div><h1 className="title">{profile.business.name}</h1><p className="sub">Signed in as {profile.employee.name}</p></div>
        <div className="notice">Check that the customer has made an eligible purchase before scanning. A successful scan adds one stamp immediately.</div>
        {!scanEnabled ? <button className="btn" onClick={() => { setError(""); setMessage(""); setLastResult(null); setScanEnabled(true); }}>Scan customer's stamp QR</button> : <>
          <h2 style={{fontSize:18,margin:0}}>Scan customer QR</h2><QrScanner onScan={onScan}/>
          <button className="btn secondary" onClick={() => setScanEnabled(false)}>Cancel scanning</button>
        </>}
        {busy && <p className="sub">{message || "Working…"}</p>}
        {error && <div className="notice" style={{background:"#fff0f0",color:"#9d3030"}}>{error}</div>}
        {lastResult && <div className="card stack" style={{background:"#f0f7f2",boxShadow:"none"}}>
          <span className="pill">Stamp approved</span><h2 style={{fontSize:22,margin:0}}>{lastResult.customer_name ?? "Customer"}</h2>
          <div className="row"><div><div className="metric">{lastResult.current_stamps} / {lastResult.stamp_threshold}</div><div className="small">Current stamps</div></div><div><div className="metric">{lastResult.total_stamps}</div><div className="small">Total stamps</div></div></div>
          {lastResult.reward_unlocked && <p className="success">Reward unlocked! Let the customer know.</p>}
          <button className="btn" onClick={() => { setLastResult(null); setMessage(""); setScanEnabled(true); }}>Scan next customer</button>
        </div>}
        {message && !lastResult && !busy && <p className="success">{message}</p>}
      </section>
    </>}
    <p className="footer">Every accepted stamp is recorded against this staff account. Duplicate and expired QR codes are rejected.</p>
  </div></main>;
}
