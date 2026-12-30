import { whenSplashOpen } from "@/app/splash";
import { gsap, ScrollTrigger } from "@/lib/motion";

import { flight } from "./flight";

// How the welcome page moves. Every function returns what undoes it.

/** The opening: the eagle comes out of the dark velvet, then the words are written in. */
export function opening(): () => void {
  flight.open = 1;
  let timeline: gsap.core.Timeline | null = null;
  const context = gsap.context(() => {
    timeline = gsap
      .timeline({ paused: true })
      .from(".hero-lead", { y: 18, autoAlpha: 0, duration: 0.9, ease: "expo.out" }, 0.9)
      .from(
        ".ask > *, .ask-out",
        { y: 18, autoAlpha: 0, duration: 0.9, stagger: 0.09, ease: "expo.out" },
        1.15,
      )
      .from(".ask-line .dots", { scaleX: 0, duration: 1.3, ease: "power3.inOut" }, 1.15)
      .from(".hero-rail > *", { y: 18, autoAlpha: 0, duration: 0.9, stagger: 0.12, ease: "expo.out" }, 1.6);
  });
  const say = () => timeline?.play();
  addEventListener("title", say, { once: true });
  let late: ReturnType<typeof setTimeout> | undefined;
  const cancel = whenSplashOpen(() => {
    late = setTimeout(say, 5000); // even if the gold never comes
  });
  return () => {
    cancel();
    clearTimeout(late);
    removeEventListener("title", say);
    context.revert();
  };
}

/** Everything tied to the scroll; it starts once the page's content is there to be measured. */
export function choreography(): () => void {
  const context = gsap.context(() => {
    // Leaving the opening: the words go first, dusk rises over the velvet, the next section comes out of it.
    const leave = { start: 0, end: () => innerHeight * 0.9, scrub: true };
    gsap.to(".hero-copy, .hero-rail", {
      y: () => -innerHeight * 0.2,
      autoAlpha: 0,
      ease: "none",
      immediateRender: false,
      scrollTrigger: { ...leave, end: () => innerHeight * 0.6 },
    });
    gsap.to(".dust", { y: () => -innerHeight * 0.7, ease: "none", scrollTrigger: leave });
    gsap.fromTo(
      ".dusk",
      { opacity: 0, backgroundPosition: "0 0" },
      { opacity: 1, backgroundPosition: "0 100%", ease: "none", scrollTrigger: leave },
    );
    gsap.to(".nightfall", {
      opacity: 1,
      ease: "none",
      scrollTrigger: { ...leave, end: () => innerHeight * 0.06 },
    });
    gsap.fromTo(
      ".nightfall",
      { scaleY: 0.3 },
      { scaleY: 1, ease: "none", scrollTrigger: { ...leave, end: () => innerHeight * 0.45 } },
    );

    const enter = (what: string, trigger: string, from: gsap.TweenVars, start = "top 78%") => {
      if (!document.querySelector(what)) return;
      gsap.from(what, {
        autoAlpha: 0,
        duration: 1.05,
        ease: "expo.out",
        ...from,
        scrollTrigger: { trigger, start },
      });
    };
    const drift = (what: string, trigger: string, by: number) =>
      gsap.fromTo(
        what,
        { yPercent: -by },
        {
          yPercent: by,
          ease: "none",
          scrollTrigger: { trigger, start: "top bottom", end: "bottom top", scrub: true },
        },
      );

    enter(".intro-copy > *", ".intro-copy", { y: 34, stagger: 0.1 });
    drift(".mist-in", ".intro", 7);
    enter(".ledger-head, .ledger li", ".ledger", { y: 26, stagger: 0.07 });
    if (document.querySelector(".ledger .lead"))
      gsap.from(".ledger .lead", {
        scaleX: 0,
        duration: 1.2,
        stagger: 0.07,
        ease: "power3.inOut",
        scrollTrigger: { trigger: ".ledger", start: "top 78%" },
      });
    enter(".dep-head > *", ".dep-head", { y: 32, stagger: 0.1 });

    // Each door swings into its room as the arcade comes up, one after the other, and the light goes on behind it.
    gsap.utils.toArray<HTMLElement>(".bay:not(.shut)").forEach((bay, i) => {
      const wide = innerWidth >= 900;
      gsap
        .timeline({
          defaults: { ease: "power1.inOut" },
          scrollTrigger: {
            trigger: bay,
            start: wide ? `top ${76 - i * 9}%` : "top 66%",
            end: "+=400",
            scrub: 0.8,
          },
        })
        .fromTo(bay.querySelector(".leaf-r"), { rotationY: 0 }, { rotationY: 82, duration: 1 }, 0)
        .fromTo(bay.querySelector(".leaf-l"), { rotationY: 0 }, { rotationY: -82, duration: 1 }, 0)
        .fromTo(bay.querySelector(".room"), { "--glow": 0 }, { "--glow": 1, duration: 0.8 }, 0.2)
        .fromTo(
          bay.querySelectorAll(".inside > *"),
          { autoAlpha: 0, y: 14 },
          { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.08 },
          0.45,
        );
    });

    enter(".life-head > *", ".life-head", { y: 32, stagger: 0.1 });
    drift(".life-photo > div", ".life-events", 5);
    enter(".state li", ".state ol", { y: 22, duration: 0.7, stagger: 0.04 }, "top 84%");
    gsap.from(".arc .run", {
      strokeDashoffset: 1,
      duration: 1.6,
      ease: "power2.inOut",
      scrollTrigger: { trigger: ".arc", start: "top 82%" },
    });
    enter(".track > *", ".track", { y: 26, duration: 0.9, stagger: 0.08 }, "top 88%");
    enter(".faq details", ".faq", { y: 34, duration: 0.7, stagger: 0.07, ease: "power3.out" }, "top 74%");
  });
  void document.fonts?.ready.then(() => ScrollTrigger.refresh());
  return () => context.revert();
}
