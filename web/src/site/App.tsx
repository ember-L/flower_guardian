import { Nav } from "./sections/Nav";
import { Hero } from "./sections/Hero";
import { Products } from "./sections/Products";
import { Download } from "./sections/Download";
import { Intro } from "./sections/Intro";
import { CareCard } from "./sections/CareCard";
import { Finder } from "./sections/Finder";
import { How } from "./sections/How";
import { Features } from "./sections/Features";
import { Spec } from "./sections/Spec";
import { Faq } from "./sections/Faq";
import { Cta } from "./sections/Cta";
import { Footer } from "./sections/Footer";
import { useReveal } from "./hooks/useReveal";

export function SiteApp(): JSX.Element {
  useReveal();

  return (
    <>
      <a className="skip" href="#main">
        跳到正文
      </a>

      <Nav />

      <main id="main">
        <Hero />
        <Products />
        <Intro />
        <CareCard />
        <Finder />
        <How />
        <Features />
        <Spec />
        <Download />
        <Faq />
        <Cta />
      </main>

      <Footer />
    </>
  );
}