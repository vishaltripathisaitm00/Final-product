export function Aurora() {
  return (
    <>
      <div className="aether-aurora" aria-hidden />
      <div className="aether-grain" aria-hidden />
      {/* Floating orbs — deeper, more vibrant */}
      <div aria-hidden className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <div className="absolute w-[360px] h-[360px] rounded-full animate-float" style={{ top: "8%", left: "4%", background: "radial-gradient(circle, rgba(77,196,255,.08), transparent 65%)", animationDelay: "0s", animationDuration: "7s" }} />
        <div className="absolute w-[440px] h-[440px] rounded-full animate-float" style={{ top: "55%", right: "8%", background: "radial-gradient(circle, rgba(140,111,255,.07), transparent 65%)", animationDelay: "2s", animationDuration: "9s" }} />
        <div className="absolute w-[300px] h-[300px] rounded-full animate-float" style={{ bottom: "3%", left: "38%", background: "radial-gradient(circle, rgba(59,235,184,.05), transparent 65%)", animationDelay: "4s", animationDuration: "11s" }} />
        <div className="absolute w-[280px] h-[280px] rounded-full animate-float" style={{ top: "30%", left: "60%", background: "radial-gradient(circle, rgba(168,85,247,.04), transparent 65%)", animationDelay: "1s", animationDuration: "13s" }} />
      </div>
    </>
  );
}
