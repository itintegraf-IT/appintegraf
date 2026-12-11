const HERO_SRC = "/public/brand/integraf/hero-solar.jpg";
const LOGO_SRC = "/public/brand/integraf/IG_logo_color-WW.png";

export function AuthHero({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-12">
      {/* eslint-disable-next-line @next/next/no-img-element -- static public asset; next/image failed behind auth proxy */}
      <img
        src={HERO_SRC}
        alt=""
        className="absolute inset-0 h-full w-full object-cover object-center"
      />
      <div
        className="absolute inset-0"
        style={{ backgroundColor: "rgba(165, 0, 0, 0.4)" }}
        aria-hidden
      />

      {/* Logo vlevo nahoře — PNG s průhledným pozadím */}
      <div className="absolute left-4 top-4 z-20 sm:left-6 sm:top-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={LOGO_SRC}
          alt="Integraf"
          width={200}
          height={54}
          className="h-10 w-auto drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)] sm:h-12"
        />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-white/90 drop-shadow-sm">
            IML zákaznický portál
          </p>
          <h1 className="mt-2 text-2xl font-extrabold text-white drop-shadow-sm">
            {title}
          </h1>
        </div>
        <div className="rounded-xl bg-white p-6 shadow-xl">{children}</div>
      </div>
    </div>
  );
}
