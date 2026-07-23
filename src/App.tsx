import Nav from "./components/Nav";
import Hero from "./components/Hero";
import About from "./components/About";
import ExperienceSection from "./components/ExperienceSection";
import Education from "./components/Education";
import Projects from "./components/Projects";
import Skills from "./components/Skills";
import Certifications from "./components/Certifications";
import GithubSection from "./components/GithubSection";
import Contact from "./components/Contact";
import Footer from "./components/Footer";
import CustomCursor from "./components/CustomCursor";
import Reveal from "./components/Reveal";
import { useSeo } from "./hooks/useSeo";
import { useBindCursorController } from "./hooks/useBindCursorController";

// Alternating solid section backgrounds (own palette only — no new colors).
// Hero manages its own background (animated dots fading to --color-bg), so
// the alternation starts right after it.
const BG_A = "bg-[var(--color-bg)]";
const BG_B = "bg-[var(--color-surface)]";

export default function App() {
  useSeo();
  useBindCursorController();

  return (
    <div className="min-h-screen">
      <CustomCursor />
      <Nav />
      <main>
        <Reveal amount={0.05} y={14} scale={1}>
          <Hero />
        </Reveal>
        <Reveal className={BG_B}>
          <About />
        </Reveal>
        <Reveal className={BG_A}>
          <ExperienceSection />
        </Reveal>
        <Reveal className={BG_B}>
          <Education />
        </Reveal>
        <Reveal className={BG_A}>
          <Projects />
        </Reveal>
        <Reveal className={BG_B}>
          <Skills />
        </Reveal>
        <Reveal className={BG_A}>
          <Certifications />
        </Reveal>
        <Reveal className={BG_B}>
          <GithubSection />
        </Reveal>
        <Reveal className={BG_A}>
          <Contact />
        </Reveal>
      </main>
      <Footer />
    </div>
  );
}
