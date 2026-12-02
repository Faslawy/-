const AMBIENT_PARTICLES = [
  { top: '14%', right: '16%', size: 4, delay: '0s' },
  { top: '24%', right: '72%', size: 3, delay: '1.1s' },
  { top: '38%', right: '34%', size: 5, delay: '2.3s' },
  { top: '46%', right: '82%', size: 3, delay: '0.7s' },
  { top: '62%', right: '20%', size: 4, delay: '1.8s' },
  { top: '71%', right: '64%', size: 3, delay: '2.9s' },
  { top: '82%', right: '42%', size: 4, delay: '1.4s' },
  { top: '19%', right: '49%', size: 3, delay: '3.2s' },
];

export function AmbientOceanBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden bg-[#020B1F] pointer-events-none"
    >
      {/* Deep Navy to Royal Blue Atmospheric Base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 65% at 50% 0%, rgba(10, 102, 255, 0.24), transparent 68%), linear-gradient(180deg, #020B1F 0%, #031230 52%, #020A1C 100%)',
        }}
      />

      {/* Aurora Blue & Cyan Glow Spheres (GPU composited) */}
      <div
        className="absolute -top-32 right-[-10%] w-[520px] h-[520px] rounded-full opacity-45 blur-[110px] animate-fl-drift-slow"
        style={{
          background:
            'radial-gradient(circle, rgba(10, 102, 255, 0.65) 0%, rgba(2, 64, 168, 0.22) 55%, transparent 75%)',
        }}
      />

      <div
        className="absolute top-[22%] left-[-12%] w-[460px] h-[460px] rounded-full opacity-35 blur-[110px] animate-fl-drift-reverse"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.52) 0%, rgba(14, 165, 233, 0.14) 55%, transparent 75%)',
        }}
      />

      <div
        className="hidden md:block absolute bottom-[-16%] right-[22%] w-[560px] h-[420px] rounded-full opacity-25 blur-[120px] animate-fl-drift-slow"
        style={{
          background:
            'radial-gradient(circle, rgba(2, 64, 168, 0.55) 0%, rgba(56, 189, 248, 0.14) 60%, transparent 80%)',
        }}
      />

      {/* Subtle Spatial Depth Plane */}
      <div
        className="absolute inset-x-0 top-0 h-[65vh] opacity-30"
        style={{
          background:
            'linear-gradient(125deg, rgba(186, 230, 253, 0.06) 0%, transparent 45%, rgba(56, 189, 248, 0.05) 100%)',
        }}
      />

      {/* Gentle Light Particles */}
      {AMBIENT_PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className="absolute rounded-full bg-sky-200/70 animate-fl-particle"
          style={{
            top: p.top,
            right: p.right,
            width: `${p.size}px`,
            height: `${p.size}px`,
            animationDelay: p.delay,
            boxShadow: '0 0 10px rgba(56, 189, 248, 0.55)',
          }}
        />
      ))}
    </div>
  );
}
