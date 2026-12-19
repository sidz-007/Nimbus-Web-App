import Link from "next/link";
import { ArrowRight, Boxes, Cloud, Cpu, Database, Server } from "lucide-react";

export default function Home() {
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark"><Boxes size={19} /></span>
          <span>NimbusLab<small>Cloud resource console</small></span>
        </Link>
        <div className="topbar-right">
          <span className="live-pill"><i className="dot" /> Simulation online</span>
          <Link className="button small" href="/login">Sign in <ArrowRight size={13} /></Link>
        </div>
      </header>
      <main className="page-wrap">
        <section className="hero">
          <div>
            <span className="eyebrow">Problem 01 · Mini IaaS console</span>
            <h1>Cloud resources,<br /><span>under control.</span></h1>
            <p className="hero-copy">
              Request virtual machines, place them on a shared host pool, and see exactly what
              is running, where it lives, and what it costs. NimbusLab simulates the control
              plane of a small cloud provider.
            </p>
            <div className="button-row" style={{ marginTop: 22 }}>
              <Link className="button primary" href="/login">Open the console <ArrowRight size={14} /></Link>
              <a className="button ghost" href="/health" target="_blank" rel="noreferrer">Check API health</a>
            </div>
            <div className="footer">Virtual machines are simulated data. No real compute is created or billed.</div>
          </div>
          <div className="hero-visual" aria-label="Illustration of a four-host resource pool">
            <div className="visual-top">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><Cloud size={14} /> ABES RESOURCE POOL</span>
              <span>4 hosts · 96 vCPU capacity</span>
            </div>
            <div className="visual-hosts">
              {["H-01", "H-02", "H-03", "H-04"].map((host, index) => (
                <div className="visual-host" key={host}>
                  <strong><Server size={13} style={{ display: "inline", marginRight: 6 }} />{host}</strong>
                  <div className="visual-blocks" aria-hidden="true">
                    {Array.from({ length: 5 }).map((_, block) => (
                      <span key={block} style={{ opacity: block > index + 1 ? 0.25 : 1 }} />
                    ))}
                  </div>
                  <span className="small-text" style={{ display: "block", marginTop: 8 }}>
                    <Cpu size={10} style={{ display: "inline", marginRight: 4 }} />16 cores · 32 GB RAM
                  </span>
                </div>
              ))}
            </div>
            <div className="row-between small-text" style={{ marginTop: 16, padding: "0 3px" }}>
              <span><Database size={11} style={{ display: "inline", marginRight: 5 }} />Persistent event log</span>
              <span>Best-Fit placement active</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
