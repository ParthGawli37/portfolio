import { motion } from "framer-motion";
import SectionHeading from "./SectionHeading";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { staggerContainer, fadeUp, REVEAL_VIEWPORT } from "../lib/motion";

export default function Skills() {
  const { skills } = usePortfolioData();

  return (
    <section
      id="skills"
      className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28"
    >
      <SectionHeading index="05" dataKey="skills.categories[]" title="Skills" />

      <motion.div
        className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6"
        variants={staggerContainer(0.07)}
        initial="hidden"
        whileInView="visible"
        viewport={{ ...REVEAL_VIEWPORT, amount: 0.1 }}
      >
        {skills.categories.map((cat) => (
          <motion.div
            key={cat.id}
            data-cursor-hover
            variants={fadeUp(16, 0.45)}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-5 transition-colors duration-300 hover:border-[var(--color-pass)]/40"
          >
            <h3 className="font-mono text-xs uppercase tracking-wide text-[var(--color-pass)] mb-3">{cat.name}</h3>
            <motion.ul
              className="flex flex-wrap gap-2"
              variants={staggerContainer(0.04)}
              initial="hidden"
              whileInView="visible"
              viewport={{ ...REVEAL_VIEWPORT, amount: 0.4 }}
            >
              {cat.items.map((item) => (
                <motion.li
                  key={item}
                  variants={fadeUp(6, 0.3)}
                  whileHover={{ scale: 1.06, backgroundColor: "var(--color-border)" }}
                  className="rounded-md bg-[var(--color-surface-alt)] px-2.5 py-1 text-xs text-[var(--color-text)] transition-colors cursor-default"
                >
                  {item}
                </motion.li>
              ))}
            </motion.ul>
          </motion.div>
        ))}
      </motion.div>
    </section>
  );
}
